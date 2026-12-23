import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import {
  CustomerModel,
  ProductModel,
  ServiceOrderNoteModel,
  getNextSequence,
  VehicleModel,
  SerialNumberModel,
  OSPausaMotivo,
  OSPausaRegistro,
  ClientAddressModel,
  OSMotivoAbertura,
  OSMovimentoSerieTipo,
  OSItemNumeroSerie,
  OSStatusConclusao,
  ServiceOrderModel,
  EmployeeModel,
} from '@/types/erp'
import { formatCurrency, formatDateTime } from '@/lib/formatters'
import { listClientAddresses, formatAddressDisplay } from '@/services/clientAddressService'
import { compareStringsPtBr, sortByNome } from '@/lib/sortUtils'
import { useAuth } from '@/contexts/AuthContext'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Clock,
  User,
  Check,
  Wrench,
  Package,
  MessageSquare,
  AlertCircle,
  Building2,
  FileSpreadsheet,
  Receipt,
  Boxes,
  Loader2,
  CheckCircle2,
  Camera,
  UploadCloud,
  PenTool,
  PauseCircle,
  PlayCircle,
  StopCircle,
  QrCode,
  Eye,
  AlertTriangle,
  History,
  FileText,
  Calendar,
  Layers,
  Info,
  MapPin,
  ChevronDown,
  Pencil,
} from 'lucide-react'
import ServiceOrderPreviewDialog from '@/components/documents/ServiceOrderPreviewDialog'
import { GenerateInvoiceFromOsModal } from '@/components/financial/GenerateInvoiceFromOsModal'
import SignatureCanvasModal from '@/components/service-orders/SignatureCanvasModal'
import { comprimirImagemParaDataUrl } from '@/lib/imagem'
import { captureCurrentCoordinates } from '@/services/timeClockService'
import { CatalogItemCombobox } from '@/components/service-orders/CatalogItemCombobox'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { SerialNumberInput } from '@/components/common/SerialNumberInput'
import { getTechnicianLocation, getCentralStockLocation } from '@/services/stockLocationService'
import { registerLaborCostFromCompletedServiceOrder } from '@/services/projectCostService'
import {
  compressImageToJpegFile,
  resolveServiceOrderFileUrl,
  recomprimirDataUrlGrande,
} from '@/services/serviceOrderFiles'
import {
  MobileStickyBottomBar,
  MOBILE_PAGE_CONTAINER_CLASS,
  MOBILE_INPUT_CLASS,
  MOBILE_TOUCH_TARGET,
  MobileQuantityStepper,
} from '@/components/mobile/MobileErgonomics'
import { DADOS_BANCARIOS_NOTA_RESUMIDO } from '@/lib/observacoesNota'

interface OSItem {
  id?: string
  produtoId: string
  tipo: 'produto' | 'servico'
  nome: string
  quantidade: number
  preco: number
  subtotal: number
}

const MOTIVOS_PAUSA: OSPausaMotivo[] = [
  'Refeição',
  'Buscar/Receber Material',
  'Fim de Expediente',
  'Atendimento Emergencial',
  'Interrupção',
]

const MOTIVOS_ABERTURA: OSMotivoAbertura[] = [
  'Manutenção Corretiva',
  'Manutenção Preventiva',
  'Instalação',
  'Vistoria',
  'Outro',
]

export default function ServiceOrderForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const {
    user,
    isAdmin,
    isGestor,
    isSupervisor,
    isCoordenador,
    isFuncionarioOnly,
    nivelAcesso,
    canGenerateInvoiceFromOS,
  } = useAuth()
  const { toast } = useToast()

  // Determinar se o usuário tem permissão para visualizar valores de materiais
  // Administrador, Gestor, Coordenador e Supervisor veem os valores normalmente.
  // Técnico / Funcionário / Operacional: valores ocultos
  const canSeePrices = Boolean(isAdmin || isGestor || isSupervisor || isCoordenador)

  // Pedido do usuário (item 1):
  // "O botão de concluir a ordem de serviço deve aparecer somente para o gestor."
  // Gestão da OS e ação de conclusão exclusiva de Admin, Gestor e Supervisor/Coordenador.
  const isGestorPerfil = Boolean(isAdmin || isGestor || isSupervisor || isCoordenador)

  // Pedido do usuário (item 2):
  // "Após concluída não será mais possível editar."
  // Se a OS já está gravada no banco como Concluída, o formulário fica em modo somente-leitura.
  const [originalStatus, setOriginalStatus] = useState<string>('')
  const isConcluidaBloqueada = Boolean(isEditing && originalStatus === 'Concluida')

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [usersList, setUsersList] = useState<{ id: string; name?: string; email: string }[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [serials, setSerials] = useState<SerialNumberModel[]>([])
  const [notes, setNotes] = useState<ServiceOrderNoteModel[]>([])
  const [loading, setLoading] = useState(false)
  const [newNoteText, setNewNoteText] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [invoicePromptOpen, setInvoicePromptOpen] = useState(false)
  // RAIZ NFS-048: geração de fatura da OS via GERADOR OFICIAL (modal com escopo
  // → createInvoiceFromOS), no lugar do gerador improvisado que nascia sem
  // dados fiscais (itens sem lc116/codigo_municipal, status_servico vazio,
  // valor_servicos 0) e ficava "nada a emitir" no espelho.
  const [generateFromOsModalOpen, setGenerateFromOsModalOpen] = useState(false)
  const [docPreviewOpen, setDocPreviewOpen] = useState(false)
  // Registro da OS carregado (edição) — usado pelo modal oficial de geração de fatura.
  const [loadedOrder, setLoadedOrder] = useState<ServiceOrderModel | null>(null)

  // 1. Identificação Geral da OS
  const [numero, setNumero] = useState('')
  const [cliente, setCliente] = useState('')
  const [clientAddresses, setClientAddresses] = useState<ClientAddressModel[]>([])
  const [enderecoExecucao, setEnderecoExecucao] = useState('')
  const [loadingAddresses, setLoadingAddresses] = useState(false)
  const [descricao, setDescricao] = useState('')
  const [responsavel, setResponsavel] = useState('')
  const [custoAtendimento, setCustoAtendimento] = useState<string>('')
  const [employeesList, setEmployeesList] = useState<EmployeeModel[]>([])
  const [prioridade, setPrioridade] = useState<'Baixa' | 'Media' | 'Alta' | 'Urgente'>('Media')
  const [status, setStatus] = useState<
    'Aberta' | 'Em Andamento' | 'Aguardando Pecas' | 'Pendente' | 'Concluida' | 'Cancelada'
  >('Aberta')

  // Formatação segura de data local YYYY-MM-DD (sem atraso/avanço de fuso UTC)
  const getLocalDateYMD = (d = new Date()) => {
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  // 1. Datas e horários previstos da OS
  const [dataAbertura, setDataAbertura] = useState(getLocalDateYMD())
  const [dataIncioPrevista, setDataInicioPrevista] = useState('')
  const [horarioInicioPrevisto, setHorarioInicioPrevisto] = useState('')
  const [dataConclusaoPrevista, setDataConclusaoPrevista] = useState('')
  const [horarioConclusaoPrevisto, setHorarioConclusaoPrevisto] = useState('')

  // 2. Execução com botões e registro automático de data e hora
  const [dataIncioReal, setDataInicioReal] = useState('')
  const [horaInicioReal, setHoraInicioReal] = useState('')
  const [dataFimReal, setDataFimReal] = useState('')
  const [horaFimReal, setHoraFimReal] = useState('')
  const [dataConclusao, setDataConclusao] = useState('')

  // 2. Pausas com registro e seleção de motivos
  const [pausas, setPausas] = useState<OSPausaRegistro[]>([])
  const [modalPausaOpen, setModalPausaOpen] = useState(false)
  const [motivoPausaSelecionado, setMotivoPausaSelecionado] = useState<OSPausaMotivo>('Refeição')
  const [pausaClienteCadastradoId, setPausaClienteCadastradoId] = useState('')
  const [pausaClienteNaoCadastrado, setPausaClienteNaoCadastrado] = useState('')
  const [pausaDescricaoInterrupcao, setPausaDescricaoInterrupcao] = useState('')

  // 3. Campos no corpo da OS
  // - Motivo da abertura + Outro + Observações
  const [motivoAbertura, setMotivoAbertura] = useState<OSMotivoAbertura>('Manutenção Corretiva')
  const [motivoAberturaOutro, setMotivoAberturaOutro] = useState('')
  const [observacoesMotivo, setObservacoesMotivo] = useState('')
  const [observacoes, setObservacoes] = useState('')
  // - Relatório da atividade
  const [relatorioAtividade, setRelatorioAtividade] = useState('')
  // - Observações da Nota (vai para o rodapé da Descr. Serviço na NFS-e ou Dados Adicionais na NF-e)
  const [observacoesNota, setObservacoesNota] = useState('')

  // 4. Retirada e instalação de itens com número de série (entradas/saídas)
  const [itensSerie, setItensSerie] = useState<OSItemNumeroSerie[]>([])
  const [novoItemSerieNome, setNovoItemSerieNome] = useState('')
  const [novoItemSerieTipo, setNovoItemSerieTipo] = useState<OSMovimentoSerieTipo>('saida')
  const [novoItemSerieNumero, setNovoItemSerieNumero] = useState('')

  // 5. Materiais e Serviços Aplicados
  const [items, setItems] = useState<OSItem[]>([])

  // 6. Conclusão da atividade (modal de conclusão)
  const [concluirModalOpen, setConcluirModalOpen] = useState(false)
  const [statusConclusao, setStatusConclusao] = useState<OSStatusConclusao>(
    'Concluído sem pendências',
  )
  const [pendenciasDescricao, setPendenciasDescricao] = useState('')
  const [resolvendoPendencia, setResolvendoPendencia] = useState(false)
  const [pendenciaFinalizadaModalOpen, setPendenciaFinalizadaModalOpen] = useState(false)
  const [notaFinalizacaoPendencia, setNotaFinalizacaoPendencia] = useState('')

  // Outros campos existentes (veículo mantido no estado para preservar dados históricos se houver)
  const [veiculoUtilizado, setVeiculoUtilizado] = useState('')
  const [fotoUrl, setFotoUrl] = useState('')
  const [fotoGpsTexto, setFotoGpsTexto] = useState('')
  const [fotoTimestamp, setFotoTimestamp] = useState('')

  // Requisito 2: Galeria de até 5 fotos (com legenda opcional por foto)
  interface OSFotoGaleriaItem {
    id: string
    url: string
    arquivo?: string
    timestamp?: string
    gps_texto?: string
    legenda?: string
    latitude?: number
    longitude?: number
    fileObj?: File
  }
  const [fotosGaleria, setFotosGaleria] = useState<OSFotoGaleriaItem[]>([])
  const [editLegendaIdx, setEditLegendaIdx] = useState<number | null>(null)
  const [editLegendaTexto, setEditLegendaTexto] = useState('')
  const LEGENDA_MAX_LEN = 200

  // Assinaturas na tela
  const [assinaturaTecnico, setAssinaturaTecnico] = useState('')
  const [assinaturaTecnicoData, setAssinaturaTecnicoData] = useState('')
  const [assinaturaCliente, setAssinaturaCliente] = useState('')
  const [assinaturaClienteNome, setAssinaturaClienteNome] = useState('')
  const [assinaturaClienteData, setAssinaturaClienteData] = useState('')

  // Modais de câmera, assinatura e visualizador de fotos em tela cheia
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const [signatureModalOpen, setSignatureModalOpen] = useState(false)
  const [activeSignerRole, setActiveSignerRole] = useState<'tecnico' | 'cliente'>('tecnico')
  const [activePhotoPreviewUrl, setActivePhotoPreviewUrl] = useState<string | null>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, usersRes, rolesRes, prodRes, vehRes, serRes, empRes] = await Promise.all([
          pb
            .collection('customers')
            .getFullList<CustomerModel>({ sort: 'nome_razao', requestKey: null }),
          pb.collection('users').getFullList({ requestKey: null }),
          pb.collection('user_roles').getFullList({ requestKey: null }),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome', requestKey: null }),
          pb.collection('vehicles').getFullList<VehicleModel>({ sort: 'placa', requestKey: null }),
          pb
            .collection('serial_numbers')
            .getFullList<SerialNumberModel>({ sort: 'numero_serie', requestKey: null }),
          pb
            .collection('employees')
            .getFullList<EmployeeModel>({ sort: 'nome', requestKey: null })
            .catch(() => [] as EmployeeModel[]),
        ])
        setCustomers(sortByNome(custRes, (c) => c.nome_razao))
        setEmployeesList(empRes)

        // Filtrar ou destacar usuários com perfil de Técnico
        const tecnicosOuAdmin = usersRes.filter((u: any) => {
          const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
          const roles = Array.isArray(r?.roles) ? r.roles : []
          const empMatch = empRes.find(
            (e: any) => e.user === u.id || (e.email && e.email === u.email),
          )
          return (
            u.email === 'rogeriodelfrate@gmail.com' ||
            r?.role === 'Admin' ||
            r?.nivel_acesso === 'Técnico' ||
            r?.nivel_acesso === 'Administrador' ||
            roles.includes('Técnico') ||
            roles.includes('Administrador') ||
            empMatch?.cargo?.toLowerCase().includes('técnico') ||
            empMatch?.cargo?.toLowerCase().includes('tecnico') ||
            empMatch?.tipo_contrato === 'Contratado'
          )
        })

        setUsersList((tecnicosOuAdmin.length > 0 ? tecnicosOuAdmin : usersRes) as any)
        setProducts(prodRes)
        setVehicles(vehRes)
        setSerials(serRes)

        if (id) {
          const rec = await pb.collection('service_orders').getOne(id)
          setLoadedOrder(rec as unknown as ServiceOrderModel)
          setNumero(rec.numero)
          setCliente(rec.cliente || '')
          setEnderecoExecucao(rec.endereco_execucao || '')
          setDescricao(rec.descricao || '')
          setResponsavel(rec.responsavel || '')
          setCustoAtendimento(
            rec.custo_atendimento != null && rec.custo_atendimento > 0
              ? String(rec.custo_atendimento)
              : '',
          )
          setPrioridade(rec.prioridade || 'Media')
          setStatus(rec.status || 'Aberta')
          setOriginalStatus(rec.status || 'Aberta')
          setDataAbertura(rec.data_abertura ? rec.data_abertura.slice(0, 10) : '')
          setDataConclusao(rec.data_conclusao ? rec.data_conclusao.slice(0, 10) : '')

          // 1. Datas e horários previstos
          setDataInicioPrevista(
            rec.data_inicio_prevista ? rec.data_inicio_prevista.slice(0, 10) : '',
          )
          setHorarioInicioPrevisto(rec.horario_inicio_previsto || '')
          setDataConclusaoPrevista(
            rec.data_conclusao_prevista ? rec.data_conclusao_prevista.slice(0, 10) : '',
          )
          setHorarioConclusaoPrevisto(rec.horario_conclusao_previsto || '')

          // 2. Datas e horas reais
          setDataInicioReal(rec.data_inicio_real || '')
          setHoraInicioReal(rec.hora_inicio_real || rec.hora_inicio || '')
          setDataFimReal(rec.data_fim_real || '')
          setHoraFimReal(rec.hora_fim_real || rec.hora_fim || '')

          // 3. Motivo, Observações e Relatório
          if (rec.motivo_abertura) {
            setMotivoAbertura(rec.motivo_abertura)
          }
          setMotivoAberturaOutro(rec.motivo_abertura_outro || '')
          setObservacoesMotivo(rec.observacoes_motivo || '')
          setObservacoes(rec.observacoes || '')
          setRelatorioAtividade(rec.relatorio_atividade || '')
          setObservacoesNota((rec as any).observacoes_nota || '')

          // 4. Pausas
          if (Array.isArray(rec.pausas_json)) {
            setPausas(rec.pausas_json)
          }

          // 5. Itens com número de série
          if (Array.isArray(rec.itens_serie_json)) {
            setItensSerie(rec.itens_serie_json)
          } else if (rec.numero_serie_instalado) {
            // Migrar item único legado se existir
            setItensSerie([
              {
                id: 'legado-1',
                item: 'Equipamento Instalado',
                tipo: 'saida',
                numero_serie: rec.numero_serie_instalado,
              },
            ])
          }

          // 6. Conclusão e pendências
          if (rec.status_conclusao) {
            setStatusConclusao(rec.status_conclusao)
          }
          setPendenciasDescricao(rec.pendencias_descricao || '')

          // Foto e veículo (suporta tanto campos legados de texto quanto arquivos novos via FileField)
          const resolvedFoto = resolveServiceOrderFileUrl(
            rec,
            rec.foto_arquivo || rec.foto_url || '',
          )
          setFotoUrl(resolvedFoto)
          setFotoGpsTexto(rec.foto_gps_texto || '')
          setFotoTimestamp(rec.foto_timestamp || '')
          setVeiculoUtilizado(rec.veiculo_utilizado || '')

          // Galeria de até 5 fotos (fotos_galeria_json) com fallback retrocompatível para foto única
          if (Array.isArray(rec.fotos_galeria_json) && rec.fotos_galeria_json.length > 0) {
            setFotosGaleria(
              rec.fotos_galeria_json.map((f: any, idx: number) => ({
                id: f.id || String(Date.now() + idx),
                url: f.url || '',
                arquivo: f.arquivo,
                timestamp: f.timestamp || '',
                gps_texto: f.gps_texto || '',
                legenda: f.legenda || '',
                latitude: f.latitude,
                longitude: f.longitude,
              })),
            )
          } else if (resolvedFoto) {
            // Retrocompatibilidade: se só havia foto única legada, popula na galeria
            setFotosGaleria([
              {
                id: 'legado-foto-1',
                url: resolvedFoto,
                timestamp: rec.foto_timestamp || '',
                gps_texto: rec.foto_gps_texto || '',
              },
            ])
          }

          // Assinaturas salvas (suporta campos legados base64 e arquivos novos via FileField)
          const resolvedAssinaturaTecnico = resolveServiceOrderFileUrl(
            rec,
            rec.assinatura_tecnico_arquivo || rec.assinatura_tecnico || '',
          )
          const resolvedAssinaturaCliente = resolveServiceOrderFileUrl(
            rec,
            rec.assinatura_cliente_arquivo || rec.assinatura_cliente || '',
          )
          setAssinaturaTecnico(resolvedAssinaturaTecnico)
          setAssinaturaTecnicoData(rec.assinatura_tecnico_data || '')
          setAssinaturaCliente(resolvedAssinaturaCliente)
          setAssinaturaClienteNome(rec.assinatura_cliente_nome || '')
          setAssinaturaClienteData(rec.assinatura_cliente_data || '')

          // Carregar Itens da OS (Materiais e Serviços)
          const osItems = await pb.collection('service_order_items').getFullList({
            filter: `os = "${id}"`,
            expand: 'produto',
          })
          setItems(
            osItems.map((i: any) => ({
              id: i.id,
              produtoId: i.produto || '',
              tipo: i.tipo_item || 'produto',
              nome: i.nome_item || '',
              quantidade: i.quantidade || 1,
              preco: i.preco_unitario || 0,
              subtotal: i.subtotal || 0,
            })),
          )

          // Carregar Notas / Apontamentos
          const osNotes = await pb
            .collection('service_order_notes')
            .getList<ServiceOrderNoteModel>(1, 20, {
              filter: `os = "${id}"`,
              sort: '-created',
              expand: 'criado_por',
            })
          setNotes(osNotes.items)
        } else {
          // Geração robusta do próximo número de OS para prevenir colisão com idx_so_numero
          let num = await getNextSequence('service_orders', 'OS')
          try {
            // Verificar se o número já existe no banco
            const existing = await pb.collection('service_orders').getList(1, 1, {
              filter: `numero = "${num}"`,
            })
            if (existing.totalItems > 0) {
              // Buscar todos com prefixo OS- para calcular o maior real
              const allOs = await pb.collection('service_orders').getFullList<{ numero?: string }>({
                fields: 'numero',
              })
              let maxSo = 0
              allOs.forEach((o) => {
                const m = o.numero?.match(/^OS-(\d+)/i)
                if (m && m[1]) {
                  const val = parseInt(m[1], 10)
                  if (!isNaN(val) && val > maxSo) maxSo = val
                }
              })
              num = `OS-${String(maxSo + 1).padStart(3, '0')}`
            }
          } catch {
            /* ignore verification failure */
          }
          setNumero(num)
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  // Carregar endereços e unidades vinculadas ao cliente selecionado
  useEffect(() => {
    if (!cliente) {
      setClientAddresses([])
      setEnderecoExecucao('')
      return
    }

    let isCancelled = false
    setLoadingAddresses(true)
    listClientAddresses(cliente)
      .then((addrs) => {
        if (isCancelled) return
        setClientAddresses(addrs)
        // Se já tinha selecionado e o endereço existe na lista, mantém
        // Senão pré-seleciona o principal (ou o primeiro da lista)
        if (enderecoExecucao && addrs.some((a) => a.id === enderecoExecucao)) {
          // mantém
        } else if (addrs.length > 0) {
          const principal = addrs.find((a) => a.e_principal) || addrs[0]
          setEnderecoExecucao(principal.id)
        } else {
          setEnderecoExecucao('')
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar endereços do cliente na OS:', err)
      })
      .finally(() => {
        if (!isCancelled) setLoadingAddresses(false)
      })

    return () => {
      isCancelled = true
    }
  }, [cliente])

  // Botão INÍCIO da atividade: registra data e hora automaticamente no momento do clique
  const handleRegistrarInicioAutomatico = () => {
    if (isConcluidaBloqueada) return
    const agora = new Date()
    const dataAtual = getLocalDateYMD(agora)
    const horaAtual = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    setDataInicioReal(dataAtual)
    setHoraInicioReal(horaAtual)
    setStatus('Em Andamento')

    toast({
      title: 'Início da atividade registrado!',
      description: `Data: ${agora.toLocaleDateString('pt-BR')} às ${horaAtual}. OS em andamento.`,
    })
  }

  // Botão FIM da atividade: registra data e hora automaticamente no momento do clique
  const handleRegistrarFimAutomatico = () => {
    if (isConcluidaBloqueada) return
    const agora = new Date()
    const dataAtual = getLocalDateYMD(agora)
    const horaAtual = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    setDataFimReal(dataAtual)
    setHoraFimReal(horaAtual)
    setDataConclusao(dataAtual)

    // Se houver alguma pausa em aberto, finaliza ela automaticamente também
    setPausas((prev) =>
      prev.map((p) => {
        if (!p.fim) {
          return { ...p, fim: `${dataAtual} ${horaAtual}` }
        }
        return p
      }),
    )

    toast({
      title: 'Fim da atividade registrado!',
      description: `Data: ${agora.toLocaleDateString('pt-BR')} às ${horaAtual}.`,
    })
  }

  // Verifica se existe alguma pausa aberta atualmente
  const pausaAtiva = pausas.find((p) => !p.fim)

  // Abrir modal para iniciar nova pausa
  const handleAbrirModalPausa = () => {
    if (isConcluidaBloqueada) return
    setMotivoPausaSelecionado('Refeição')
    setPausaClienteCadastradoId('')
    setPausaClienteNaoCadastrado('')
    setPausaDescricaoInterrupcao('')
    setModalPausaOpen(true)
  }

  // Confirmar início de nova pausa
  const handleConfirmarInicioPausa = () => {
    if (motivoPausaSelecionado === 'Atendimento Emergencial') {
      const temCliente = pausaClienteCadastradoId || pausaClienteNaoCadastrado.trim()
      if (!temCliente) {
        toast({
          title: 'Cliente obrigatório',
          description: 'Indique qual cliente será atendido (selecione na lista ou digite o nome).',
          variant: 'destructive',
        })
        return
      }
    }

    if (motivoPausaSelecionado === 'Interrupção') {
      if (!pausaDescricaoInterrupcao.trim()) {
        toast({
          title: 'Descrição obrigatória',
          description: 'Por favor, descreva o motivo da interrupção.',
          variant: 'destructive',
        })
        return
      }
    }

    const agora = new Date()
    const dataFormatada = agora.toLocaleDateString('pt-BR')
    const horaFormatada = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const inicioStr = `${dataFormatada} ${horaFormatada}`

    let clienteNome = ''
    if (pausaClienteCadastradoId) {
      const c = customers.find((cust) => cust.id === pausaClienteCadastradoId)
      clienteNome = c?.nome_razao || ''
    } else if (pausaClienteNaoCadastrado.trim()) {
      clienteNome = pausaClienteNaoCadastrado.trim()
    }

    const novaPausa: OSPausaRegistro = {
      id: String(Date.now()),
      motivo: motivoPausaSelecionado,
      inicio: inicioStr,
      cliente_id: pausaClienteCadastradoId || undefined,
      cliente_nome: clienteNome || undefined,
      descricao_interrupcao:
        motivoPausaSelecionado === 'Interrupção' ? pausaDescricaoInterrupcao.trim() : undefined,
    }

    setPausas((prev) => [...prev, novaPausa])
    setModalPausaOpen(false)

    toast({
      title: 'Pausa iniciada',
      description: `Motivo: ${motivoPausaSelecionado} às ${horaFormatada}.`,
    })
  }

  // Finalizar a pausa ativa
  const handleFinalizarPausaAtiva = (index: number) => {
    const agora = new Date()
    const dataFormatada = agora.toLocaleDateString('pt-BR')
    const horaFormatada = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const fimStr = `${dataFormatada} ${horaFormatada}`

    setPausas((prev) => prev.map((item, i) => (i === index ? { ...item, fim: fimStr } : item)))

    toast({
      title: 'Pausa finalizada',
      description: `Retorno registrado às ${horaFormatada}.`,
    })
  }

  const handleRemoverPausa = (index: number) => {
    setPausas((prev) => prev.filter((_, i) => i !== index))
  }

  // Adicionar item de série (Retirada e Instalação)
  const handleAdicionarItemSerie = () => {
    if (isConcluidaBloqueada) return
    if (!novoItemSerieNome.trim()) {
      toast({
        title: 'Nome do item obrigatório',
        description: 'Informe a descrição ou nome do equipamento/item.',
        variant: 'destructive',
      })
      return
    }
    if (!novoItemSerieNumero.trim()) {
      toast({
        title: 'Número de série obrigatório',
        description: 'Informe o número de série para registro de entrada/saída.',
        variant: 'destructive',
      })
      return
    }

    const novoItem: OSItemNumeroSerie = {
      id: String(Date.now()),
      item: novoItemSerieNome.trim(),
      tipo: novoItemSerieTipo,
      numero_serie: novoItemSerieNumero.trim(),
    }

    setItensSerie((prev) => [...prev, novoItem])
    setNovoItemSerieNome('')
    setNovoItemSerieNumero('')

    toast({
      title: 'Item com nº de série adicionado',
      description: `${novoItemSerieTipo === 'entrada' ? 'Entrada' : 'Saída'}: ${novoItem.item} (${novoItem.numero_serie})`,
    })
  }

  const handleRemoverItemSerie = (idItem: string) => {
    setItensSerie((prev) => prev.filter((it) => it.id !== idItem))
  }

  // Itens da OS (Materiais e Serviços)

  // Item cadastrado escolhido no seletor de MATERIAIS / PEÇAS
  const addMaterialFromCatalog = (prod: ProductModel) => {
    if (isConcluidaBloqueada) return
    setItems((prev) => [
      ...prev,
      {
        produtoId: prod.id,
        tipo: 'produto',
        nome: prod.nome,
        quantidade: 1,
        preco: prod.preco_venda || 0,
        subtotal: prod.preco_venda || 0,
      },
    ])
  }

  // Item cadastrado escolhido no seletor de SERVIÇOS
  const addServicoFromCatalog = (prod: ProductModel) => {
    if (isConcluidaBloqueada) return
    setItems((prev) => [
      ...prev,
      {
        produtoId: prod.id,
        tipo: 'servico',
        nome: prod.nome,
        quantidade: 1,
        preco: prod.preco_venda || 0,
        subtotal: prod.preco_venda || 0,
      },
    ])
  }

  // Item livre (digitação manual, sem vínculo de cadastro)
  const addItemManual = (tipo: 'produto' | 'servico', nome: string) => {
    if (isConcluidaBloqueada) return
    setItems((prev) => [
      ...prev,
      {
        produtoId: '',
        tipo,
        nome,
        quantidade: 1,
        preco: 0,
        subtotal: 0,
      },
    ])
  }

  // Produtos e serviços cadastrados (coleção `products`)
  const produtosCadastrados = useMemo(
    () => products.filter((p) => p.tipo !== 'Serviço'),
    [products],
  )
  const servicosCadastrados = useMemo(
    () => products.filter((p) => p.tipo === 'Serviço'),
    [products],
  )

  const updateItem = (index: number, fields: Partial<OSItem>) => {
    if (isConcluidaBloqueada) return
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it
        const updated = { ...it, ...fields }
        updated.subtotal = updated.quantidade * updated.preco
        return updated
      }),
    )
  }

  const removeItem = (index: number) => {
    if (isConcluidaBloqueada) return
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const totalOS = items.reduce((acc, it) => acc + it.subtotal, 0)

  // Separar itens de materiais e serviços para controle e exibição limpa
  const materiaisList = items.filter((it) => it.tipo === 'produto')
  const servicosList = items.filter((it) => it.tipo === 'servico')

  // Manipulação de fotos (Câmera NATIVA do aparelho OU Galeria) — Limite de até 10 fotos.
  // A câmera nativa (input capture="environment") substitui o modal getUserMedia
  // (LiveCameraCaptureModal), que derrubava o webview do PWA Android (v0.0.861).
  // Mesmo georreferenciamento da galeria (captureCurrentCoordinates) e compressão
  // via lib/imagem ANTES de virar preview/anexo.
  const handleCameraFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isConcluidaBloqueada) return
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const MAX_PHOTOS = 10
    if (fotosGaleria.length >= MAX_PHOTOS) {
      toast({
        title: 'Limite atingido',
        description: `Você pode incluir no máximo ${MAX_PHOTOS} fotos nesta Ordem de Serviço.`,
        variant: 'destructive',
      })
      return
    }

    let gpsTxt = ''
    let coordsObj: any = null
    try {
      coordsObj = await captureCurrentCoordinates().catch(() => null)
      if (coordsObj && !coordsObj.withoutGeo) {
        gpsTxt =
          coordsObj.addressText ||
          `${coordsObj.latitude?.toFixed(5)}, ${coordsObj.longitude?.toFixed(5)}`
      }
    } catch {
      /* ignore */
    }

    try {
      // Orçamento por foto: 10 fotos × ~85KB ≈ 850KB — bem abaixo do teto de
      // 1MB de JSON do PocketBase (fotos_galeria_json vai no corpo do registro)
      const dataUrl = await comprimirImagemParaDataUrl(file, {
        maxEdge: 1280,
        maxBytes: 85_000,
      })
      const novoItem: OSFotoGaleriaItem = {
        id: `foto_cam_${Date.now()}`,
        url: dataUrl,
        timestamp: new Date().toLocaleString('pt-BR'),
        gps_texto: gpsTxt,
        latitude: coordsObj?.latitude,
        longitude: coordsObj?.longitude,
      }

      setFotosGaleria((prev) => {
        const updated = [...prev, novoItem].slice(0, MAX_PHOTOS)
        // Preservar primeira foto nos campos legados para retrocompatibilidade
        if (updated[0]) {
          setFotoUrl(updated[0].url)
          setFotoTimestamp(updated[0].timestamp || '')
          setFotoGpsTexto(updated[0].gps_texto || '')
        }
        return updated
      })

      toast({
        title: 'Foto capturada pela câmera!',
        description: `Foto ${fotosGaleria.length + 1}/${MAX_PHOTOS} adicionada aos anexos.`,
      })
    } catch {
      toast({ title: 'Erro ao processar a foto', variant: 'destructive' })
    }
  }

  const handleOpenGalleryPicker = () => {
    if (isConcluidaBloqueada) return
    if (fotosGaleria.length >= 10) {
      toast({
        title: 'Limite atingido',
        description: 'Você já incluiu o limite máximo de 10 fotos nesta OS.',
        variant: 'destructive',
      })
      return
    }
    if (galleryInputRef.current) {
      galleryInputRef.current.click()
    }
  }

  const handleGalleryFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const MAX_PHOTOS = 10
    const vagasDisponiveis = MAX_PHOTOS - fotosGaleria.length

    if (vagasDisponiveis <= 0) {
      toast({
        title: 'Limite atingido',
        description: 'Você já atingiu o limite de 10 fotos nesta Ordem de Serviço.',
        variant: 'destructive',
      })
      e.target.value = ''
      return
    }

    let gpsTxt = ''
    let coordsObj: any = null
    try {
      coordsObj = await captureCurrentCoordinates().catch(() => null)
      if (coordsObj && !coordsObj.withoutGeo) {
        gpsTxt =
          coordsObj.addressText ||
          `${coordsObj.latitude?.toFixed(5)}, ${coordsObj.longitude?.toFixed(5)}`
      }
    } catch {
      /* ignore */
    }

    const filesToProcess = Array.from(files).slice(0, vagasDisponiveis)
    const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB

    const processSingleFile = async (file: File): Promise<OSFotoGaleriaItem | null> => {
      if (file.size > MAX_FILE_SIZE) {
        toast({
          title: 'Arquivo excede 20MB',
          description: `A foto "${file.name}" ultrapassa o limite de 20MB.`,
          variant: 'destructive',
        })
        return null
      }

      const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)
      if (!isImg) {
        toast({
          title: 'Formato não suportado',
          description: `"${file.name}" deve ser JPG, PNG ou WEBP.`,
          variant: 'destructive',
        })
        return null
      }

      // Mesmo caminho de compressão da foto de câmera: data URL JPEG pequeno
      // (teto por foto garante que fotos_galeria_json não estoure o 1MB de JSON)
      try {
        const dataUrl = await comprimirImagemParaDataUrl(file, {
          maxEdge: 1280,
          maxBytes: 85_000,
        })
        return {
          id: `foto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: dataUrl,
          timestamp: new Date().toLocaleString('pt-BR'),
          gps_texto: gpsTxt,
          latitude: coordsObj?.latitude,
          longitude: coordsObj?.longitude,
        }
      } catch {
        return null
      }
    }

    const novosItens = (await Promise.all(filesToProcess.map(processSingleFile))).filter(
      Boolean,
    ) as OSFotoGaleriaItem[]

    if (novosItens.length > 0) {
      setFotosGaleria((prev) => {
        const updated = [...prev, ...novosItens].slice(0, MAX_PHOTOS)
        if (updated[0]) {
          setFotoUrl(updated[0].url)
          setFotoTimestamp(updated[0].timestamp || '')
          setFotoGpsTexto(updated[0].gps_texto || '')
        }
        return updated
      })
      toast({
        title: `${novosItens.length} foto(s) adicionada(s)`,
        description: 'Anexos acumulados na OS (câmera e galeria podem ser combinados livremente).',
      })
    }

    e.target.value = ''
  }

  const handleRemoverFotoGaleria = (index: number) => {
    if (isConcluidaBloqueada) return
    setFotosGaleria((prev) => {
      const updated = prev.filter((_, idx) => idx !== index)
      if (updated.length > 0) {
        setFotoUrl(updated[0].url)
        setFotoTimestamp(updated[0].timestamp || '')
        setFotoGpsTexto(updated[0].gps_texto || '')
      } else {
        setFotoUrl('')
        setFotoTimestamp('')
        setFotoGpsTexto('')
      }
      return updated
    })
    toast({ title: 'Foto removida da galeria.' })
  }

  // Legenda da foto: abrir editor, salvar, remover (opcional; respeita bloqueio de OS concluída)
  const handleAbrirEditarLegenda = (index: number) => {
    if (isConcluidaBloqueada) return
    setEditLegendaIdx(index)
    setEditLegendaTexto(fotosGaleria[index]?.legenda || '')
  }

  const handleSalvarLegenda = () => {
    if (isConcluidaBloqueada || editLegendaIdx === null) return
    const texto = editLegendaTexto.trim().slice(0, LEGENDA_MAX_LEN)
    setFotosGaleria((prev) =>
      prev.map((f, i) => (i === editLegendaIdx ? { ...f, legenda: texto } : f)),
    )
    setEditLegendaIdx(null)
    setEditLegendaTexto('')
    toast({
      title: texto ? 'Legenda salva na foto.' : 'Legenda removida da foto.',
    })
  }

  const handleRemoverLegenda = () => {
    if (isConcluidaBloqueada || editLegendaIdx === null) return
    setEditLegendaTexto('')
    setFotosGaleria((prev) =>
      prev.map((f, i) => (i === editLegendaIdx ? { ...f, legenda: '' } : f)),
    )
    setEditLegendaIdx(null)
    setEditLegendaTexto('')
    toast({ title: 'Legenda removida da foto.' })
  }

  // Manipulação de Assinaturas (Técnico e Cliente)
  const handleOpenSignatureModal = (role: 'tecnico' | 'cliente') => {
    if (isConcluidaBloqueada) return
    setActiveSignerRole(role)
    setSignatureModalOpen(true)
  }

  const handleSaveSignature = (dataUrl: string, name?: string) => {
    const dataHora = new Date().toLocaleString('pt-BR')
    if (activeSignerRole === 'tecnico') {
      setAssinaturaTecnico(dataUrl)
      setAssinaturaTecnicoData(dataHora)
      toast({
        title: 'Assinatura do Técnico gravada',
        description: 'Assinatura na tela registrada para emissão do documento técnico.',
      })
    } else {
      setAssinaturaCliente(dataUrl)
      setAssinaturaClienteData(dataHora)
      if (name) {
        setAssinaturaClienteNome(name)
      }
      toast({
        title: 'Assinatura do Cliente gravada',
        description: 'Termo de aceite do cliente registrado com sucesso.',
      })
    }
  }

  const handleAddNote = async () => {
    if (!newNoteText.trim() || !id) return
    setAddingNote(true)
    try {
      const rec = await pb.collection('service_order_notes').create({
        os: id,
        texto: newNoteText,
        criado_por: user?.id || null,
      })
      const fullRec = await pb
        .collection('service_order_notes')
        .getOne<ServiceOrderNoteModel>(rec.id, {
          expand: 'criado_por',
        })
      setNotes((prev) => [fullRec, ...prev])
      setNewNoteText('')
      toast({ title: 'Apontamento registrado com sucesso.' })
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    } finally {
      setAddingNote(false)
    }
  }

  // Modal de Concluir Atividade (apenas Conclusão Normal sem pendências)
  const handleAbrirConcluirAtividade = () => {
    if (isConcluidaBloqueada) return
    if (!isGestorPerfil) {
      toast({
        title: 'Acesso Restrito',
        description: 'Apenas gestores ou administradores podem concluir a ordem de serviço.',
        variant: 'destructive',
      })
      return
    }
    setStatusConclusao('Concluído sem pendências')
    setConcluirModalOpen(true)
  }

  const handleConfirmarConclusaoAtividade = () => {
    // Regra operacional estrita: não é mais permitido concluir OS com pendências.
    // Conclusão sempre finaliza sem pendências.
    setStatusConclusao('Concluído sem pendências')
    setStatus('Concluida')
    const agora = new Date()
    const dataAtual = getLocalDateYMD(agora)
    const horaAtual = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    // O valor previamente informado ou digitado pelo técnico PREVALECE sempre.
    // NUNCA sobrescrever com a hora do clique; a hora do clique só é sugestão se vazio.
    if (horaFimReal) {
      setHoraFimReal(horaFimReal)
    } else {
      setHoraFimReal(horaAtual)
    }

    if (dataFimReal) {
      setDataFimReal(dataFimReal)
      setDataConclusao(dataFimReal)
    } else {
      setDataFimReal(dataAtual)
      setDataConclusao(dataAtual)
    }

    setConcluirModalOpen(false)
    toast({
      title: 'Atividade concluída!',
      description:
        'Ordem de serviço marcada como Concluída. Salve a OS para persistir todas as informações.',
    })
  }

  // Ação: Marcar pendência como finalizada (mantém a OS aberta, status não vira Concluída)
  const handleAbrirFinalizarPendencia = () => {
    if (isConcluidaBloqueada) return
    setNotaFinalizacaoPendencia('')
    setPendenciaFinalizadaModalOpen(true)
  }

  const handleConfirmarFinalizarPendencia = async () => {
    const pendenciaAnterior = (pendenciasDescricao || '').trim()
    const detalheResolucao = notaFinalizacaoPendencia.trim()
    const autorNome = user?.name || user?.email || 'Usuário'
    const carimboDataHora = new Date().toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    })

    const textoRegistro = [
      `[PENDÊNCIA FINALIZADA em ${carimboDataHora} por ${autorNome}]`,
      pendenciaAnterior ? `Pendência original: ${pendenciaAnterior}` : null,
      detalheResolucao ? `Resolução: ${detalheResolucao}` : null,
    ]
      .filter(Boolean)
      .join('\n')

    // 1. Atualizar estado local da tela imediatamente
    setPendenciasDescricao('')
    const novasObservacoes = observacoes ? `${observacoes}\n\n${textoRegistro}` : textoRegistro
    setObservacoes(novasObservacoes)

    // Se o status era "Pendente", passa para "Em Andamento" para a OS seguir seu fluxo normal aberta
    if (status === 'Pendente') {
      setStatus('Em Andamento')
    }

    // 2. Se a OS já existe no banco (modo edição), persistir no banco imediatamente
    // criando também um registro estruturado em service_order_notes para histórico auditável.
    if (isEditing && id) {
      setResolvendoPendencia(true)
      try {
        const updatePayload: Record<string, any> = {
          pendencias_descricao: null,
          observacoes: novasObservacoes,
        }
        if (status === 'Pendente') {
          updatePayload.status = 'Em Andamento'
        }
        await pb.collection('service_orders').update(id, updatePayload)

        try {
          const noteRec = await pb.collection('service_order_notes').create({
            os: id,
            texto: textoRegistro,
            criado_por: user?.id || null,
          })
          const fullNote = await pb
            .collection('service_order_notes')
            .getOne<ServiceOrderNoteModel>(noteRec.id, { expand: 'criado_por' })
          setNotes((prev) => [fullNote, ...prev])
        } catch (noteErr) {
          console.warn('[ServiceOrderForm] Não foi possível criar nota avulsa:', noteErr)
        }

        toast({
          title: 'Pendência finalizada com sucesso!',
          description:
            'A pendência foi resolvida e a OS permanece em aberto para continuidade do atendimento.',
        })
      } catch (err: any) {
        toast({
          title: 'Erro ao registrar finalização da pendência',
          description: err?.message || 'Falha ao salvar no servidor.',
          variant: 'destructive',
        })
      } finally {
        setResolvendoPendencia(false)
        setPendenciaFinalizadaModalOpen(false)
      }
    } else {
      // Nova OS ainda não salva
      setPendenciaFinalizadaModalOpen(false)
      toast({
        title: 'Pendência finalizada!',
        description: 'A pendência foi limpa no formulário. Salve a OS para gravar as informações.',
      })
    }
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isConcluidaBloqueada) {
      toast({
        title: 'Ordem de Serviço Concluída',
        description: 'Esta OS já foi finalizada e não pode mais ser editada.',
        variant: 'destructive',
      })
      return
    }
    if (!cliente) {
      toast({ title: 'Atenção', description: 'Selecione um cliente.', variant: 'destructive' })
      return
    }

    // Validação de colaborador Contratado: campo Custo do Atendimento é OBRIGATÓRIO
    const cleanRespVal = responsavel.startsWith('emp:')
      ? responsavel.replace('emp:', '')
      : responsavel
    const responsavelEmp = employeesList.find(
      (e) =>
        e.user === cleanRespVal ||
        e.id === cleanRespVal ||
        (cleanRespVal &&
          e.email &&
          e.email === usersList.find((u) => u.id === cleanRespVal)?.email),
    )
    const isTecnicoContratado = responsavelEmp?.tipo_contrato === 'Contratado'
    const custoNum = custoAtendimento ? parseFloat(custoAtendimento.replace(',', '.')) : 0

    if (isTecnicoContratado) {
      if (!custoAtendimento || isNaN(custoNum) || custoNum <= 0) {
        toast({
          title: 'Custo do Atendimento obrigatório',
          description:
            'Para técnicos com contrato "Contratado" (empreitada), informe o Custo do Atendimento (R$). Não gera diária CLT padrão.',
          variant: 'destructive',
        })
        return
      }
    }

    setLoading(true)
    try {
      // Sanitização estrita: campos relacionais, datas e textos opcionais
      // NUNCA enviar string vazia ("") pois o PocketBase rejeita com 400 Bad Request
      const rawDataConclusao =
        status === 'Concluida'
          ? dataConclusao?.slice(0, 10) || dataFimReal?.slice(0, 10) || getLocalDateYMD()
          : dataConclusao?.slice(0, 10) || null

      // 1. Preparar conversão de dataURL base64 para arquivos reais (File)
      // NUNCA mais gravar base64 em foto_url, assinatura_tecnico ou assinatura_cliente
      // pois os campos de texto têm teto de 5000 caracteres e causam erro 400 Bad Request
      let fotoArquivoFile: File | null = null
      let assinaturaTecnicoFile: File | null = null
      let assinaturaClienteFile: File | null = null

      // Se houver fotos na galeria, a primeira foto também pode ir para foto_arquivo legada
      const primeiraFoto = fotosGaleria[0]?.url || fotoUrl
      if (primeiraFoto && primeiraFoto.startsWith('data:')) {
        try {
          fotoArquivoFile = await compressImageToJpegFile(
            primeiraFoto,
            `foto_${numero.trim() || 'os'}_${Date.now()}.jpg`,
          )
        } catch (errFoto) {
          console.warn('[ServiceOrderForm] Falha ao comprimir foto para JPEG:', errFoto)
        }
      }

      if (assinaturaTecnico && assinaturaTecnico.startsWith('data:')) {
        // Causa raiz do estouro de 1MB: assinatura PNG full-res (dpr do celular)
        // convertida em arquivo sem compressão. Mesmo tratamento da foto:
        // compressão com fundo branco (mantém legibilidade sobre a linha).
        try {
          assinaturaTecnicoFile = await compressImageToJpegFile(
            assinaturaTecnico,
            `assinatura_tecnico_${numero.trim() || 'os'}_${Date.now()}.jpg`,
            900,
            0.85,
          )
        } catch (errSig) {
          console.warn('[ServiceOrderForm] Falha ao comprimir assinatura (técnico):', errSig)
        }
      }

      if (assinaturaCliente && assinaturaCliente.startsWith('data:')) {
        try {
          assinaturaClienteFile = await compressImageToJpegFile(
            assinaturaCliente,
            `assinatura_cliente_${numero.trim() || 'os'}_${Date.now()}.jpg`,
            900,
            0.85,
          )
        } catch (errSig) {
          console.warn('[ServiceOrderForm] Falha ao comprimir assinatura (cliente):', errSig)
        }
      }

      // Fotos legadas gravadas como data URL base64 grande (versões antigas do app)
      // são reenviadas no JSON a CADA salvamento e podem, sozinhas, estourar o
      // limite de 1MB — recomprime as que passarem do teto antes de montar o corpo.
      let fotosGaleriaParaPayload = fotosGaleria
      if (fotosGaleria.some((fg) => (fg.url || '').length > 120_000)) {
        fotosGaleriaParaPayload = await Promise.all(
          fotosGaleria.map(async (fg) =>
            (fg.url || '').length > 120_000
              ? { ...fg, url: await recomprimirDataUrlGrande(fg.url) }
              : fg,
          ),
        )
        setFotosGaleria(fotosGaleriaParaPayload)
        toast({
          title: 'Fotos antigas otimizadas',
          description:
            'Fotos grandes gravadas em versões anteriores foram recomprimidas para caber no registro.',
        })
      }

      // Se foto/assinaturas forem URLs externas (http/https) ou caminhos curtos, mantém no campo de texto legado (se < 5000 chars)
      const safeFotoUrl =
        fotoUrl && !fotoUrl.startsWith('data:') && fotoUrl.length < 5000
          ? sanitizeText(fotoUrl)
          : null
      const safeAssinaturaTecnico =
        assinaturaTecnico &&
        !assinaturaTecnico.startsWith('data:') &&
        assinaturaTecnico.length < 5000
          ? sanitizeText(assinaturaTecnico)
          : null
      const safeAssinaturaCliente =
        assinaturaCliente &&
        !assinaturaCliente.startsWith('data:') &&
        assinaturaCliente.length < 5000
          ? sanitizeText(assinaturaCliente)
          : null

      // 1. Normalização de responsavel: PocketBase exige relação estrita com `users`.
      // Colaboradores sem login em `users` (ou com prefixo "emp:") NUNCA devem ter o id de employee
      // enviado em `responsavel`. Se não houver id válido em users, envia null e preserva o nome.
      let safeResponsavelUserId: string | null = null
      let tecnicoNomeFallback: string | null = null

      if (responsavel) {
        const cleanRespId = responsavel.startsWith('emp:')
          ? responsavel.replace('emp:', '')
          : responsavel

        // Verificar se esse ID pertence diretamente à collection `users`
        const matchedUser = usersList.find((u) => u.id === cleanRespId)
        if (matchedUser) {
          safeResponsavelUserId = matchedUser.id
          tecnicoNomeFallback = matchedUser.name || matchedUser.email || null
        } else {
          // Pode ser id de `employees` que tenha conta vinculada via `e.user`
          const emp = employeesList.find((e) => e.id === cleanRespId || e.user === cleanRespId)
          if (emp) {
            tecnicoNomeFallback = emp.nome
            if (emp.user && usersList.some((u) => u.id === emp.user)) {
              safeResponsavelUserId = emp.user
            } else if (emp.email) {
              const uByEmail = usersList.find((u) => u.email === emp.email)
              if (uByEmail) safeResponsavelUserId = uByEmail.id
            }
          }
        }
      }

      // Se o técnico selecionado não possui usuário PocketBase, registrar nota no relatório/observações
      // para não perder o registro de quem executou a atividade
      let safeRelatorioAtividade = sanitizeText(relatorioAtividade)
      if (tecnicoNomeFallback && !safeResponsavelUserId) {
        const tagTecnico = `[Técnico Responsável: ${tecnicoNomeFallback}]`
        if (!safeRelatorioAtividade) {
          safeRelatorioAtividade = tagTecnico
        } else if (!safeRelatorioAtividade.includes(tecnicoNomeFallback)) {
          safeRelatorioAtividade = `${tagTecnico}\n${safeRelatorioAtividade}`
        }
      }

      // 2. Validação e saneamento de endereco_execucao:
      // Validar se o id selecionado pertence à lista atual de endereços do cliente
      let safeEnderecoExecucao: string | null = null
      if (enderecoExecucao && clientAddresses.some((a) => a.id === enderecoExecucao)) {
        safeEnderecoExecucao = enderecoExecucao
      } else if (clientAddresses.length > 0) {
        const principal = clientAddresses.find((a) => a.e_principal) || clientAddresses[0]
        safeEnderecoExecucao = principal?.id || null
      }

      const payload: Record<string, any> = {
        numero: numero.trim(),
        cliente: sanitizeRelation(cliente),
        endereco_execucao: sanitizeRelation(safeEnderecoExecucao),
        descricao: sanitizeText(descricao) || '',
        responsavel: sanitizeRelation(safeResponsavelUserId),
        custo_atendimento: custoNum > 0 ? custoNum : null,
        prioridade: prioridade || 'Media',
        status: status || 'Aberta',
        data_abertura: sanitizeDate(dataAbertura),
        data_conclusao:
          status === 'Concluida'
            ? sanitizeDate(dataConclusao || dataFimReal || getLocalDateYMD())
            : sanitizeDate(dataConclusao),
        total: totalOS,
        // Compatibilidade legada com hora_inicio e hora_fim (prevalece indicação real do técnico)
        hora_inicio: sanitizeText(horaInicioReal || horarioInicioPrevisto),
        hora_fim: sanitizeText(horaFimReal || horarioConclusaoPrevisto),
        foto_url: safeFotoUrl,
        foto_gps_texto: sanitizeText(fotoGpsTexto),
        foto_timestamp: sanitizeText(fotoTimestamp),
        assinatura_tecnico: safeAssinaturaTecnico,
        assinatura_tecnico_data: sanitizeText(assinaturaTecnicoData),
        assinatura_cliente: safeAssinaturaCliente,
        assinatura_cliente_nome: sanitizeText(assinaturaClienteNome),
        assinatura_cliente_data: sanitizeText(assinaturaClienteData),
        veiculo_utilizado: sanitizeText(veiculoUtilizado),
        numero_serie_instalado:
          itensSerie.length > 0
            ? itensSerie.map((s) => `${s.item}: ${s.numero_serie}`).join(' | ')
            : null,

        // 1. Datas e horários previstos
        data_inicio_prevista: sanitizeDate(dataIncioPrevista),
        horario_inicio_previsto: sanitizeText(horarioInicioPrevisto),
        data_conclusao_prevista: sanitizeDate(dataConclusaoPrevista),
        horario_conclusao_previsto: sanitizeText(horarioConclusaoPrevisto),

        // 2. Execução com botões e registro automático
        data_inicio_real: sanitizeText(dataIncioReal),
        hora_inicio_real: sanitizeText(horaInicioReal),
        data_fim_real: sanitizeText(dataFimReal),
        hora_fim_real: sanitizeText(horaFimReal),

        // 2. Pausas
        pausas_json: pausas,

        // 3. Motivo da abertura, outro e observações
        motivo_abertura: motivoAbertura || null,
        motivo_abertura_outro:
          motivoAbertura === 'Outro' ? sanitizeText(motivoAberturaOutro) : null,
        observacoes_motivo: sanitizeText(observacoesMotivo),
        observacoes: sanitizeText(observacoes),
        relatorio_atividade: safeRelatorioAtividade,
        observacoes_nota: sanitizeText(observacoesNota),

        // 4. Retirada e instalação de itens com número de série
        itens_serie_json: itensSerie,

        // 5. Materiais utilizados (cache estruturado)
        materiais_utilizados_json: materiaisList.map((m) => ({
          produtoId: sanitizeRelation(m.produtoId),
          nome: m.nome,
          quantidade: m.quantidade,
          preco: m.preco,
          subtotal: m.subtotal,
        })),

        // 6. Conclusão e pendências
        status_conclusao:
          status === 'Concluida' ? 'Concluído sem pendências' : statusConclusao || null,
        pendencias_descricao: sanitizeText(pendenciasDescricao),

        // Requisito 2: Galeria de até 5 fotos em fotos_galeria_json
        fotos_galeria_json: fotosGaleriaParaPayload.map((fg) => ({
          url: fg.url,
          arquivo: fg.arquivo,
          timestamp: fg.timestamp,
          gps_texto: fg.gps_texto,
          legenda: (fg.legenda || '').trim(),
          latitude: fg.latitude,
          longitude: fg.longitude,
        })),
      }

      // Função auxiliar para construir FormData quando há arquivos para upload
      const buildFormDataOrObject = (dataObj: Record<string, any>) => {
        const hasFiles = Boolean(fotoArquivoFile || assinaturaTecnicoFile || assinaturaClienteFile)
        if (!hasFiles) {
          return dataObj
        }
        const fd = new FormData()
        Object.entries(dataObj).forEach(([key, val]) => {
          if (val === null || val === undefined) {
            return
          }
          if (typeof val === 'object') {
            fd.append(key, JSON.stringify(val))
          } else {
            fd.append(key, String(val))
          }
        })
        if (fotoArquivoFile) {
          fd.append('foto_arquivo', fotoArquivoFile)
        }
        if (assinaturaTecnicoFile) {
          fd.append('assinatura_tecnico_arquivo', assinaturaTecnicoFile)
        }
        if (assinaturaClienteFile) {
          fd.append('assinatura_cliente_arquivo', assinaturaClienteFile)
        }
        return fd
      }

      let osId = id

      // Função de execução do salvamento com auto-retry caso haja erro relacional residual:
      // se falhar por "Failed to find all relation records", zera endereco_execucao e garante responsavel null
      // e tenta novamente sem abortar a conclusão da OS.
      const executeSaveWithFallback = async (): Promise<any> => {
        const isRelationError = (e: any) => {
          const m = (e?.message || '') + JSON.stringify(e?.data || {})
          return m.toLowerCase().includes('failed to find all relation records')
        }

        const isUniqueNumeroError = (e: any) => {
          const m = (e?.message || '') + JSON.stringify(e?.data || {})
          return m.includes('numero') || m.includes('idx_so_numero')
        }

        if (isEditing && id) {
          try {
            const updateData = buildFormDataOrObject(payload)
            return await pb.collection('service_orders').update(id, updateData)
          } catch (updateErr: any) {
            if (isRelationError(updateErr)) {
              console.warn(
                '[ServiceOrderForm] Erro relacional detectado. Aplicando fallback automático sem endereço/responsável relacional:',
                updateErr,
              )
              payload.endereco_execucao = null
              payload.responsavel = null
              const retryData = buildFormDataOrObject(payload)
              const rec = await pb.collection('service_orders').update(id, retryData)
              toast({
                title: 'Aviso de Vínculo',
                description:
                  'A OS foi salva, mas o vínculo de unidade/responsável anterior não existe mais no banco e foi desmarcado.',
                variant: 'default',
              })
              return rec
            }
            throw updateErr
          }
        } else {
          try {
            const createData = buildFormDataOrObject(payload)
            return await pb.collection('service_orders').create(createData)
          } catch (createErr: any) {
            if (isRelationError(createErr)) {
              console.warn(
                '[ServiceOrderForm] Erro relacional detectado no create. Aplicando fallback automático:',
                createErr,
              )
              payload.endereco_execucao = null
              payload.responsavel = null
              const retryData = buildFormDataOrObject(payload)
              const rec = await pb.collection('service_orders').create(retryData)
              toast({
                title: 'Aviso de Vínculo',
                description:
                  'A OS foi salva, mas a unidade de endereço ou responsável selecionado não estava mais disponível.',
                variant: 'default',
              })
              return rec
            }

            if (isUniqueNumeroError(createErr) || createErr?.status === 400) {
              // Tentar recalcular sequencial único
              const allOs = await pb
                .collection('service_orders')
                .getFullList<{ numero?: string }>({
                  fields: 'numero',
                })
                .catch(() => [])
              let maxSo = 0
              allOs.forEach((o) => {
                const m = o.numero?.match(/^OS-(\d+)/i)
                if (m && m[1]) {
                  const val = parseInt(m[1], 10)
                  if (!isNaN(val) && val > maxSo) maxSo = val
                }
              })
              const nextSafeNum = `OS-${String(maxSo + 1).padStart(3, '0')}`
              payload.numero = nextSafeNum
              setNumero(nextSafeNum)
              try {
                const retryData = buildFormDataOrObject(payload)
                return await pb.collection('service_orders').create(retryData)
              } catch (numRetryErr: any) {
                if (isRelationError(numRetryErr)) {
                  payload.endereco_execucao = null
                  payload.responsavel = null
                  const relRetryData = buildFormDataOrObject(payload)
                  return await pb.collection('service_orders').create(relRetryData)
                }
                throw numRetryErr
              }
            } else {
              throw createErr
            }
          }
        }
      }

      const savedRec = await executeSaveWithFallback()
      if (savedRec?.id) {
        osId = savedRec.id
        if (savedRec.foto_arquivo) {
          setFotoUrl(resolveServiceOrderFileUrl(savedRec, savedRec.foto_arquivo))
        }
        if (savedRec.assinatura_tecnico_arquivo) {
          setAssinaturaTecnico(
            resolveServiceOrderFileUrl(savedRec, savedRec.assinatura_tecnico_arquivo),
          )
        }
        if (savedRec.assinatura_cliente_arquivo) {
          setAssinaturaCliente(
            resolveServiceOrderFileUrl(savedRec, savedRec.assinatura_cliente_arquivo),
          )
        }
      }

      // Se for edição, limpar itens antigos e regravá-los
      if (isEditing && id) {
        const old = await pb
          .collection('service_order_items')
          .getFullList({ filter: `os = "${id}"` })
        for (const o of old) await pb.collection('service_order_items').delete(o.id)
      }

      // Regra 2 & Requisito Técnico:
      // "Quando o técnico fizer a baixa do material ou de equipamentos isso contabiliza no estoque gerando um alerta de estoque mínimo,
      // pois os técnicos deverão ter sempre alguns materiais em seu poder.
      // Baixa de materiais pela OS do técnico deduz do estoque do carro do técnico (não do Central), salvo se o carro não tiver saldo — nesse caso avisar e permitir baixa do Central com registro."

      // 1. Identificar localização do técnico responsável
      let tecnicoLoc = responsavel ? await getTechnicianLocation(responsavel) : null
      if (!tecnicoLoc && user?.id) {
        tecnicoLoc = await getTechnicianLocation(user.id)
      }
      const centralLoc = await getCentralStockLocation()

      // Buscar todos os movimentos existentes para apurar saldo real no carro do técnico
      let tecMovements: any[] = []
      if (tecnicoLoc) {
        tecMovements = await pb.collection('stock_movements').getFullList({
          filter: `localizacao_origem = "${tecnicoLoc.id}" || localizacao_destino = "${tecnicoLoc.id}"`,
        })
      }

      // Gravar itens da OS e processar baixa com multi-localização
      for (const it of items) {
        try {
          await pb.collection('service_order_items').create({
            os: osId,
            produto: sanitizeRelation(it.produtoId),
            tipo_item: it.tipo === 'servico' ? 'servico' : 'produto',
            nome_item: it.nome || 'Item da OS',
            quantidade: it.quantidade || 1,
            preco_unitario: it.preco || 0,
            subtotal: it.subtotal || 0,
          })
        } catch (itemErr) {
          console.error('Erro ao gravar item da OS (não-bloqueante):', itemErr)
        }

        // Dar baixa no estoque se for item do tipo produto com id válido
        const cleanProdId = sanitizeRelation(it.produtoId)
        if (it.tipo === 'produto' && cleanProdId) {
          try {
            // Calcular saldo desse produto no carro do técnico
            let saldoNoCarro = 0
            if (tecnicoLoc) {
              tecMovements.forEach((m) => {
                if (m.produto === cleanProdId) {
                  if (m.localizacao_destino === tecnicoLoc!.id)
                    saldoNoCarro += Number(m.quantidade) || 0
                  if (m.localizacao_origem === tecnicoLoc!.id)
                    saldoNoCarro -= Number(m.quantidade) || 0
                }
              })
            }

            let locOrigemBaixa = sanitizeRelation(tecnicoLoc?.id || centralLoc?.id)
            let obsBaixa = `Baixa de material OS ${numero}`

            if (tecnicoLoc && saldoNoCarro >= it.quantidade) {
              // Deduz do estoque atribuído ao técnico
              locOrigemBaixa = tecnicoLoc.id
              obsBaixa = `Baixa de material OS ${numero} (Estoque: ${tecnicoLoc.nome})`
            } else if (tecnicoLoc && saldoNoCarro < it.quantidade) {
              // Estoque do técnico sem saldo suficiente: baixa de fallback no Estoque Central com registro explícito
              locOrigemBaixa = centralLoc?.id || tecnicoLoc.id
              obsBaixa = `Baixa OS ${numero} (Fallback Estoque Central — Saldo em ${tecnicoLoc.nome}: ${saldoNoCarro} un)`
              toast({
                title: 'Alerta de Baixa no Estoque Central',
                description: `O estoque atribuído (${tecnicoLoc.nome}) possuía apenas ${saldoNoCarro} un de "${it.nome}". A baixa de ${it.quantidade} un foi direcionada ao Estoque Central.`,
              })
            } else if (!tecnicoLoc && centralLoc) {
              // Técnico sem estoque atribuído manualmente: deduz do Estoque Central com registro
              locOrigemBaixa = centralLoc.id
              obsBaixa = `Baixa de material OS ${numero} (Estoque Central — Técnico sem estoque atribuído)`
            }

            // Não criar movimentação se a localização de origem for nula ou o produto estiver ausente
            if (locOrigemBaixa && cleanProdId && it.quantidade > 0) {
              await pb.collection('stock_movements').create({
                produto: cleanProdId,
                tipo: 'saida',
                quantidade: it.quantidade,
                motivo: 'os',
                data: `${new Date().toISOString().slice(0, 10)} 00:00:00.000Z`,
                localizacao_origem: locOrigemBaixa,
                observacoes: obsBaixa,
                usuario: sanitizeRelation(user?.id),
              })
            }
          } catch (stkErr) {
            console.error('Falha ao movimentar estoque (não-bloqueante da OS):', stkErr)
          }
        }
      }

      // Se concluída com datas reais de início e fim, apontar custo real de mão de obra no projeto (NÃO-BLOQUEANTE)
      if (status === 'Concluida' && dataIncioReal && dataFimReal) {
        try {
          const laborResult = await registerLaborCostFromCompletedServiceOrder(
            {
              id: osId,
              numero,
              status: 'Concluida',
              data_inicio_real: dataIncioReal,
              data_fim_real: dataFimReal,
              proposta_origem: (payload as any).proposta_origem || undefined,
              responsavel: responsavel || undefined,
              custo_atendimento: custoNum > 0 ? custoNum : undefined,
            },
            user?.id,
          )
          if (laborResult.recorded) {
            toast({
              title: 'Mão de Obra Apontada no Projeto!',
              description: laborResult.message,
            })
          } else if (laborResult.message) {
            // Toast informativo (não erro) caso não haja projeto ou já tenha sido gravado
            toast({
              title: 'Aviso sobre Custo do Projeto',
              description: laborResult.message,
              variant: 'default',
            })
          }
        } catch (laborErr: any) {
          console.warn('Erro ao apontar mão de obra no projeto via OS (não-bloqueante):', laborErr)
          toast({
            title: 'Mão de obra não vinculada a projeto',
            description:
              'A OS foi salva como Concluída, mas o custo de mão de obra não pôde ser lançado em projeto.',
            variant: 'default',
          })
        }
      }

      toast({ title: 'Ordem de Serviço salva com sucesso!' })

      // Se concluída, oferecer gerar fatura (somente para quem tem perfil de gestão/permissão explícita)
      // RAIZ NFS-048: a geração agora usa o GERADOR OFICIAL (modal com escopo →
      // createInvoiceFromOS), que grava lado fiscal Pendente (status_servico/
      // status_produto), valor_servicos/valor_produtos e itens com dados fiscais
      // (lc116/codigo_municipal/cnae do cadastro do produto) — a fatura nasce
      // APTA a emitir NFS-e/NF-e pelo espelho. O gerador improvisado que criava
      // fatura "crua" (sem dados fiscais, "nada a emitir" no espelho) foi removido.
      if (status === 'Concluida' && canGenerateInvoiceFromOS) {
        setInvoicePromptOpen(true)
      } else {
        navigate('/ordens-servico')
      }
    } catch (err: any) {
      const msg = getErrorMessage(err)
      toast({ title: 'Erro ao salvar', description: msg, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={MOBILE_PAGE_CONTAINER_CLASS}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/ordens-servico">
            <Button variant="ghost" size="icon" className="h-9 w-9">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {isEditing ? `Ordem de Serviço ${numero}` : 'Nova Ordem de Serviço'}
              </h2>
              {isEditing && (
                <Badge
                  variant="outline"
                  className={
                    status === 'Concluida'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : status === 'Em Andamento'
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-slate-50 text-slate-700 border-slate-300'
                  }
                >
                  {status}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Gestão completa de cronograma, execução em campo, motivo de abertura, itens com número
              de série e materiais.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={() => setDocPreviewOpen(true)}
            variant="outline"
            size="sm"
            className="text-xs border-blue-900/30 text-blue-950 bg-blue-50/60 hover:bg-blue-100 min-h-[44px] sm:min-h-9"
          >
            <Eye className="mr-1.5 h-4 w-4 text-blue-900" /> Ver Documento / PDF
          </Button>
          {!isConcluidaBloqueada && (
            <Button
              type="button"
              onClick={() => handleSubmit()}
              disabled={loading}
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold hidden lg:inline-flex"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Save className="mr-1.5 h-3.5 w-3.5" /> Salvar OS
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Banner informativo de bloqueio quando a OS está concluída */}
      {isConcluidaBloqueada && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-lg flex items-center justify-between gap-3 text-xs text-emerald-950 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
            <div>
              <strong className="font-bold text-emerald-900 block">
                Ordem de Serviço Concluída — Modo Somente Leitura
              </strong>
              <span className="text-[11px] text-emerald-800">
                Esta ordem de serviço já foi finalizada e está protegida contra alterações de
                campos, itens ou status.
              </span>
            </div>
          </div>
          <Badge className="bg-emerald-700 text-white shrink-0 text-[10px] font-bold">
            Bloqueada para Edição
          </Badge>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ======================================================== */}
        {/* SEÇÃO: DADOS GERAIS DO CLIENTE & ATRIBUIÇÃO              */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados Gerais da Ordem de Serviço
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da OS</Label>
              <Input
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className={`${MOBILE_INPUT_CLASS} font-mono font-bold`}
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <CustomerCombobox
                customers={customers}
                value={cliente}
                onChange={(val) => {
                  setCliente(val)
                  // Ao trocar de cliente, limpa imediatamente o endereço de execução anterior
                  // para evitar que um id órfão permaneça no estado e quebre o salvamento
                  setEnderecoExecucao('')
                }}
                placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                required
              />
            </div>

            {/* Seletor de Unidade / Local de Execução da OS (visível apenas quando há mais de 1 endereço cadastrado) */}
            {cliente && clientAddresses.length > 1 && (
              <div className="md:col-span-3 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-teal-700" />
                    Unidade / Local de Execução da Atividade
                    <Badge className="bg-teal-100 text-teal-800 text-[10px] font-semibold border-teal-200">
                      {clientAddresses.length} Unidades cadastradas
                    </Badge>
                  </Label>
                  <span className="text-[11px] text-slate-500">
                    O documento impresso da OS e o cruzamento de ponto do técnico usam esta unidade.
                  </span>
                </div>

                {loadingAddresses ? (
                  <div className="text-xs text-slate-500 py-1">
                    Carregando unidades do cliente...
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Select
                      value={enderecoExecucao}
                      onValueChange={(val) => setEnderecoExecucao(val)}
                    >
                      <SelectTrigger
                        className={`${MOBILE_INPUT_CLASS} bg-white font-medium border-teal-300 focus:border-teal-500`}
                      >
                        <SelectValue placeholder="Selecione a unidade / obra onde o serviço acontece..." />
                      </SelectTrigger>
                      <SelectContent>
                        {clientAddresses.map((addr) => (
                          <SelectItem key={addr.id} value={addr.id}>
                            <span className="font-semibold text-slate-900">
                              {addr.nome_unidade}
                            </span>
                            {addr.e_principal && (
                              <span className="ml-1.5 text-[10px] bg-teal-100 text-teal-800 font-bold px-1.5 py-0.2 rounded">
                                Sede / Principal
                              </span>
                            )}
                            {addr.cidade && (
                              <span className="text-slate-500 ml-1.5">
                                — {addr.cidade}
                                {addr.uf ? `/${addr.uf}` : ''} (
                                {addr.bairro || addr.logradouro || 'Endereço'})
                              </span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Exibe detalhe do endereço selecionado */}
                    {(() => {
                      const selAddr = clientAddresses.find((a) => a.id === enderecoExecucao)
                      if (!selAddr) return null
                      const formatted = formatAddressDisplay(selAddr)
                      return (
                        <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded border border-slate-200 flex flex-wrap items-center justify-between gap-1">
                          <div>
                            <span className="font-semibold text-slate-800">
                              {selAddr.nome_unidade}:{' '}
                            </span>
                            <span>{formatted || 'Sem logradouro detalhado'}</span>
                          </div>
                          {selAddr.latitude != null && selAddr.longitude != null && (
                            <span className="text-teal-700 font-mono text-[10px] bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                              GPS: {selAddr.latitude.toFixed(5)}, {selAddr.longitude.toFixed(5)}
                            </span>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                )}
              </div>
            )}

            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Serviço / Demanda *
              </Label>
              <Input
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Instalação e teste de painel de controle e câmeras na sede do cliente"
                required
                className={MOBILE_INPUT_CLASS}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">Técnico Responsável</Label>
                <div className="flex items-center gap-1">
                  {responsavel &&
                    employeesList.find((e) => {
                      const cleanResp = responsavel.startsWith('emp:')
                        ? responsavel.replace('emp:', '')
                        : responsavel
                      return (
                        e.user === cleanResp ||
                        e.id === cleanResp ||
                        (cleanResp &&
                          e.email &&
                          e.email === usersList.find((u) => u.id === cleanResp)?.email)
                      )
                    })?.tipo_contrato === 'Contratado' && (
                      <span className="text-[10px] text-purple-700 font-bold bg-purple-50 px-1.5 py-0.2 rounded border border-purple-200">
                        Contratado (Empreitada)
                      </span>
                    )}
                  {responsavel && (
                    <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-1.5 py-0.2 rounded border border-teal-200">
                      Atribuída
                    </span>
                  )}
                </div>
              </div>
              <div className="flex gap-1.5">
                {(() => {
                  // Montar lista unificada e inclusiva: Usuários do sistema + Employees ativos
                  // Chave de valor: SEMPRE o id do usuário do sistema se vinculado, ou o id do employee prefixado por "emp:"
                  // se não tiver usuário cadastrado no PocketBase. Na submissão, convertemos com segurança para users válidos.
                  type RespOption = {
                    value: string
                    label: string
                    isContratado: boolean
                    cargo?: string
                    hasUserAccount: boolean
                  }
                  const optionsMap = new Map<string, RespOption>()

                  // 1. Inserir usuários filtrados (sempre IDs válidos de `users`)
                  usersList.forEach((u) => {
                    const empMatch = employeesList.find(
                      (e) => e.user === u.id || (e.email && e.email === u.email),
                    )
                    const isContr = empMatch?.tipo_contrato === 'Contratado'
                    const label = `${u.name || empMatch?.nome || u.email}${isContr ? ' [Contratado / Empreitada]' : ''}${u.email === 'rogeriodelfrate@gmail.com' ? ' (Admin/Técnico)' : ''}`
                    optionsMap.set(u.id, {
                      value: u.id,
                      label,
                      isContratado: !!isContr,
                      cargo: empMatch?.cargo,
                      hasUserAccount: true,
                    })
                  })

                  // 2. Inserir todos os employees ativos
                  employeesList
                    .filter((e) => !e.status || e.status === 'Ativo')
                    .forEach((e) => {
                      const isContr = e.tipo_contrato === 'Contratado'
                      const userAccount = usersList.find(
                        (u) => u.id === e.user || (e.email && u.email === e.email),
                      )

                      if (userAccount) {
                        // Colaborador já tem conta de usuário vinculada em users
                        const existing = optionsMap.get(userAccount.id)
                        if (existing) {
                          if (isContr && !existing.label.includes('[Contratado / Empreitada]')) {
                            existing.label = `${e.nome} [Contratado / Empreitada]`
                            existing.isContratado = true
                          }
                        } else {
                          optionsMap.set(userAccount.id, {
                            value: userAccount.id,
                            label: `${e.nome}${e.cargo ? ` (${e.cargo})` : ''}${isContr ? ' [Contratado / Empreitada]' : ''}`,
                            isContratado: isContr,
                            cargo: e.cargo,
                            hasUserAccount: true,
                          })
                        }
                      } else {
                        // Colaborador SEM usuário no PocketBase: prefixar com "emp:" para diferenciar
                        const empVal = `emp:${e.id}`
                        if (!optionsMap.has(empVal)) {
                          optionsMap.set(empVal, {
                            value: empVal,
                            label: `${e.nome}${e.cargo ? ` (${e.cargo})` : ''} [Sem login]${isContr ? ' [Contratado]' : ''}`,
                            isContratado: isContr,
                            cargo: e.cargo,
                            hasUserAccount: false,
                          })
                        }
                      }
                    })

                  const optionsList = Array.from(optionsMap.values()).sort((a, b) =>
                    compareStringsPtBr(a.label, b.label),
                  )

                  // Valor selecionado exibido: se o estado `responsavel` for um id de employee puro sem login,
                  // mapeia para a opção "emp:<id>" correspondente
                  let selectValue = responsavel || 'none'
                  if (responsavel && !optionsMap.has(responsavel)) {
                    if (optionsMap.has(`emp:${responsavel}`)) {
                      selectValue = `emp:${responsavel}`
                    }
                  }

                  return (
                    <Select
                      value={selectValue}
                      onValueChange={(val) => {
                        if (val === 'none') {
                          setResponsavel('')
                        } else {
                          setResponsavel(val)
                        }
                      }}
                    >
                      <SelectTrigger className={`${MOBILE_INPUT_CLASS} flex-1`}>
                        <SelectValue placeholder="Selecione o técnico responsável..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não atribuída (Pendente)</SelectItem>
                        {optionsList.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )
                })()}
                {user && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[44px] sm:min-h-9 h-auto text-[11px] border-slate-300 shrink-0 font-medium"
                    onClick={() => setResponsavel(user.id)}
                    title="Atribuir esta OS a mim mesmo"
                  >
                    Atribuir a mim
                  </Button>
                )}
              </div>
            </div>

            {/* CAMPO CONDICIONAL E OBRIGATÓRIO PARA TÉCNICO CONTRATADO */}
            {responsavel &&
              employeesList.find((e) => {
                const cleanResp = responsavel.startsWith('emp:')
                  ? responsavel.replace('emp:', '')
                  : responsavel
                return (
                  e.user === cleanResp ||
                  e.id === cleanResp ||
                  (cleanResp &&
                    e.email &&
                    e.email === usersList.find((u) => u.id === cleanResp)?.email)
                )
              })?.tipo_contrato === 'Contratado' && (
                <div className="md:col-span-3 p-3.5 bg-purple-50/60 border border-purple-200 rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge className="bg-purple-700 text-white text-[10px] font-bold">
                      Técnico Contratado (Empreitada / Terceirizado)
                    </Badge>
                    <span className="text-[11px] font-medium text-purple-900">
                      Atenção: este colaborador NÃO gera a diária CLT padrão de R$ 206,67.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-purple-950 flex items-center gap-1">
                        Custo do Atendimento (R$) *
                        <span className="text-[10px] text-rose-600 font-semibold">
                          (Obrigatório)
                        </span>
                      </Label>
                      <div className="relative">
                        <span className="absolute left-3 top-3 text-xs font-bold text-slate-500">
                          R$
                        </span>
                        <Input
                          type="text"
                          value={custoAtendimento}
                          onChange={(e) => setCustoAtendimento(e.target.value)}
                          placeholder="0,00"
                          required
                          className={`pl-9 ${MOBILE_INPUT_CLASS} font-mono font-bold bg-white border-purple-300 focus:border-purple-500`}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-purple-700 leading-relaxed pt-3 sm:pt-0">
                      Este valor será o custo real de atendimento lançado diretamente no
                      projeto/obra ao concluir a OS, sem incidência de encargos ou custos CLT
                      adicionais.
                    </p>
                  </div>
                </div>
              )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Prioridade</Label>
              <Select value={prioridade} onValueChange={(val: any) => setPrioridade(val)}>
                <SelectTrigger className={MOBILE_INPUT_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Baixa">Baixa</SelectItem>
                  <SelectItem value="Media">Média</SelectItem>
                  <SelectItem value="Alta">Alta</SelectItem>
                  <SelectItem value="Urgente">Urgente</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status da OS</Label>
              <Select
                value={status}
                disabled={isConcluidaBloqueada}
                onValueChange={(val: any) => {
                  if (val === 'Concluida' && !isGestorPerfil) {
                    toast({
                      title: 'Acesso Restrito',
                      description:
                        'Apenas gestores ou administradores podem definir o status como Concluída.',
                      variant: 'destructive',
                    })
                    return
                  }
                  setStatus(val)
                }}
              >
                <SelectTrigger className={`${MOBILE_INPUT_CLASS} font-semibold`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Aberta">Aberta</SelectItem>
                  <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                  <SelectItem value="Aguardando Pecas">Aguardando Peças</SelectItem>
                  <SelectItem value="Pendente">Pendente</SelectItem>
                  {/* Opção Concluída visível no seletor apenas para gestores ou se já for Concluída */}
                  {(isGestorPerfil || status === 'Concluida') && (
                    <SelectItem value="Concluida">Concluída</SelectItem>
                  )}
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* REQUISITO 1: DATAS E HORÁRIOS PREVISTOS DA OS             */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-blue-900" />
              1. Datas e Horários Previstos da OS
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
            {/* Campo de DATA DE ABERTURA */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Abertura</Label>
              <Input
                type="date"
                value={dataAbertura}
                onChange={(e) => setDataAbertura(e.target.value)}
                className={MOBILE_INPUT_CLASS}
              />
            </div>

            {/* Campos de DATA DE INÍCIO e HORÁRIO PREVISTOS */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Data de Início Prevista
              </Label>
              <Input
                type="date"
                value={dataIncioPrevista}
                onChange={(e) => setDataInicioPrevista(e.target.value)}
                className={MOBILE_INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Horário Previsto (Início)
              </Label>
              <Input
                type="time"
                value={horarioInicioPrevisto}
                onChange={(e) => setHorarioInicioPrevisto(e.target.value)}
                className={`${MOBILE_INPUT_CLASS} font-mono`}
              />
            </div>

            {/* Campos de DATA DE CONCLUSÃO e HORÁRIO PREVISTOS */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Data de Conclusão Prevista
              </Label>
              <Input
                type="date"
                value={dataConclusaoPrevista}
                onChange={(e) => setDataConclusaoPrevista(e.target.value)}
                className={MOBILE_INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Horário Previsto (Conclusão)
              </Label>
              <Input
                type="time"
                value={horarioConclusaoPrevisto}
                onChange={(e) => setHorarioConclusaoPrevisto(e.target.value)}
                className={`${MOBILE_INPUT_CLASS} font-mono`}
              />
            </div>
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* REQUISITO 2: BOTÕES DE EXECUÇÃO COM REGISTRO AUTOMÁTICO  */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-teal-700" />
                2. Execução da Atividade com Registro Automático de Horário
              </span>
              {pausaAtiva && (
                <Badge className="bg-amber-100 text-amber-800 border-amber-300 animate-pulse">
                  Pausa Ativa: {pausaAtiva.motivo}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {/* Botões de Ação com Data/Hora Automática (ocultos se a OS já estiver concluída e bloqueada) */}
            {!isConcluidaBloqueada ? (
              <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                {/* Botão de INÍCIO da atividade */}
                <Button
                  type="button"
                  onClick={handleRegistrarInicioAutomatico}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold min-h-[44px] sm:min-h-9 h-auto shadow-xs flex-1 sm:flex-initial"
                >
                  <PlayCircle className="mr-1.5 h-4 w-4" /> Início da Atividade
                </Button>

                {/* Botão de PAUSA */}
                {!pausaAtiva ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAbrirModalPausa}
                    className="border-amber-400 text-amber-900 bg-amber-50 hover:bg-amber-100 text-xs font-semibold min-h-[44px] sm:min-h-9 h-auto flex-1 sm:flex-initial"
                  >
                    <PauseCircle className="mr-1.5 h-4 w-4 text-amber-600" /> Registrar Pausa
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => handleFinalizarPausaAtiva(pausas.length - 1)}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold min-h-[44px] sm:min-h-9 h-auto shadow-xs animate-pulse flex-1 sm:flex-initial"
                  >
                    <PlayCircle className="mr-1.5 h-4 w-4" /> Retomar (Finalizar Pausa)
                  </Button>
                )}

                {/* Botão de FIM da atividade */}
                <Button
                  type="button"
                  onClick={handleRegistrarFimAutomatico}
                  className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold min-h-[44px] sm:min-h-9 h-auto shadow-xs flex-1 sm:flex-initial"
                >
                  <StopCircle className="mr-1.5 h-4 w-4" /> Fim da Atividade
                </Button>

                <div className="w-full sm:w-auto sm:ml-auto text-[11px] text-slate-500 flex items-center gap-2 pt-1 sm:pt-0">
                  <Info className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>Os cliques registram a data e hora do dispositivo automaticamente.</span>
                </div>
              </div>
            ) : null}

            {/* Visualização e Ajuste Editável dos registros de data/hora reais gravados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-md space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">
                    Início Real Gravado
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-emerald-950">
                    {dataIncioReal
                      ? `${dataIncioReal} às ${horaInicioReal || '--:--'}`
                      : 'Não iniciado'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-100">
                  <div>
                    <Label className="text-[10px] text-emerald-900 font-medium">Data Início</Label>
                    <Input
                      type="date"
                      disabled={isConcluidaBloqueada}
                      value={dataIncioReal}
                      onChange={(e) => setDataInicioReal(e.target.value)}
                      className="h-10 sm:h-7 text-xs bg-white border-emerald-200 font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-emerald-900 font-medium">Hora Início</Label>
                    <Input
                      type="time"
                      disabled={isConcluidaBloqueada}
                      value={horaInicioReal}
                      onChange={(e) => setHoraInicioReal(e.target.value)}
                      className="h-10 sm:h-7 text-xs bg-white border-emerald-200 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-md space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-blue-800 uppercase block">
                    Término Real Gravado
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-blue-950">
                    {dataFimReal ? `${dataFimReal} às ${horaFimReal || '--:--'}` : 'Não finalizado'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100">
                  <div>
                    <Label className="text-[10px] text-blue-900 font-medium">Data Término</Label>
                    <Input
                      type="date"
                      disabled={isConcluidaBloqueada}
                      value={dataFimReal}
                      onChange={(e) => {
                        setDataFimReal(e.target.value)
                        if (!dataConclusao) setDataConclusao(e.target.value)
                      }}
                      className="h-10 sm:h-7 text-xs bg-white border-blue-200 font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-blue-900 font-medium">Hora Término</Label>
                    <Input
                      type="time"
                      disabled={isConcluidaBloqueada}
                      value={horaFimReal}
                      onChange={(e) => setHoraFimReal(e.target.value)}
                      className="h-10 sm:h-7 text-xs bg-white border-blue-200 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* SEÇÃO DE REGISTRO FOTOGRÁFICO: Câmera ao vivo E/OU Galeria de fotos (acumulativo) */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Camera className="h-4 w-4 text-teal-700" />
                    Registro Fotográfico da OS (Câmera e/ou Galeria)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Use a câmera do aparelho e/ou escolha arquivos da galeria livremente, sem
                    exclusividade. Até 10 fotos (JPG, PNG, WEBP até 20 MB).
                  </p>
                </div>

                {!isConcluidaBloqueada && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => cameraInputRef.current?.click()}
                      className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold min-h-[44px] sm:min-h-8 h-auto flex-1 sm:flex-initial"
                    >
                      <Camera className="mr-1.5 h-4 w-4" /> Tirar Foto (Câmera)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleOpenGalleryPicker}
                      className="border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold min-h-[44px] sm:min-h-8 h-auto bg-white flex-1 sm:flex-initial"
                    >
                      <UploadCloud className="mr-1.5 h-4 w-4 text-blue-800" /> Adicionar da Galeria
                    </Button>
                    {/* Input invisível para galeria múltipla (SEM capture para abrir seletor/arquivos) */}
                    <input
                      ref={galleryInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleGalleryFileSelect}
                      className="hidden"
                    />
                    {/* Câmera NATIVA do dispositivo — substitui o modal getUserMedia
                        (LiveCameraCaptureModal), que crashava o PWA Android */}
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleCameraFileSelect}
                      className="hidden"
                    />
                  </div>
                )}
              </div>

              {/* Contador de fotos (X/10) */}
              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-slate-600 font-medium">
                  Fotos acumuladas:{' '}
                  <strong className="text-teal-900">{fotosGaleria.length} de 10</strong>
                  <span className="text-slate-400 font-normal ml-2 text-[11px]">
                    (câmera e galeria acumulam juntas)
                  </span>
                </span>
                {fotosGaleria.length >= 10 && (
                  <Badge
                    variant="outline"
                    className="bg-amber-50 text-amber-800 border-amber-300 text-[10px]"
                  >
                    Limite atingido (10 fotos)
                  </Badge>
                )}
              </div>

              {/* Grid de miniaturas da galeria (até 10 fotos) com coordenadas, tela cheia e exclusão individual */}
              {fotosGaleria.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {fotosGaleria.map((foto, idx) => (
                    <div
                      key={foto.id || idx}
                      className="flex flex-col bg-white border border-slate-200 rounded-md overflow-hidden p-2 gap-2 shadow-xs group"
                    >
                      <div
                        onClick={() => setActivePhotoPreviewUrl(foto.url)}
                        className="relative h-32 w-full rounded bg-slate-900 overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-95 transition-opacity"
                        title="Clique para ver em tela cheia"
                      >
                        <img
                          src={foto.url}
                          alt={`Foto ${idx + 1} da OS`}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-1.5 left-1.5 bg-black/70 text-white font-mono text-[10px] px-1.5 py-0.5 rounded">
                          #{idx + 1}
                        </span>
                        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <span className="bg-black/60 text-white text-[10px] px-2 py-1 rounded">
                            Ver tela cheia
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={(ev) => {
                            ev.stopPropagation()
                            handleRemoverFotoGaleria(idx)
                          }}
                          className="absolute top-1 right-1 h-7 w-7 rounded-full bg-rose-600/90 text-white hover:bg-rose-700 z-10"
                          title="Remover esta foto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      <div className="space-y-1 text-[11px] text-slate-600">
                        {foto.timestamp ? (
                          <div className="flex items-center gap-1 font-mono text-slate-500">
                            <span>{foto.timestamp}</span>
                          </div>
                        ) : null}
                        {foto.gps_texto ? (
                          <div className="text-teal-800 flex items-center gap-1 font-mono">
                            <MapPin className="h-3 w-3 text-teal-600 shrink-0" />
                            <span className="truncate">{foto.gps_texto}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[10px]">Sem GPS</span>
                        )}
                        {/* Legenda da foto: exibição + edição inline (opcional) */}
                        {editLegendaIdx === idx ? (
                          <div className="pt-1 space-y-1.5">
                            <Input
                              autoFocus
                              value={editLegendaTexto}
                              maxLength={LEGENDA_MAX_LEN}
                              placeholder="Ex.: Quadro de energia antes da troca"
                              onChange={(e) => setEditLegendaTexto(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  handleSalvarLegenda()
                                }
                              }}
                              className="h-11 sm:h-9 text-xs bg-white border-teal-400 focus-visible:ring-teal-500"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-slate-400">
                                {editLegendaTexto.length}/{LEGENDA_MAX_LEN} caracteres
                              </span>
                              <div className="flex items-center gap-1.5">
                                {foto.legenda ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleRemoverLegenda}
                                    className="h-9 px-2 text-[11px] border-rose-200 text-rose-700 hover:bg-rose-50"
                                  >
                                    Remover
                                  </Button>
                                ) : null}
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={handleSalvarLegenda}
                                  className="h-9 px-3 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                                >
                                  Salvar
                                </Button>
                              </div>
                            </div>
                          </div>
                        ) : foto.legenda ? (
                          <div className="pt-1 flex items-start gap-1.5 text-slate-800">
                            <span className="font-medium break-words min-w-0">{foto.legenda}</span>
                          </div>
                        ) : null}
                        {!isConcluidaBloqueada && editLegendaIdx !== idx && (
                          <button
                            type="button"
                            onClick={() => handleAbrirEditarLegenda(idx)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded px-2 py-1.5 min-h-[32px] transition-colors"
                          >
                            <Pencil className="h-3 w-3" />
                            {foto.legenda ? 'Editar legenda' : 'Adicionar legenda'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-slate-400 bg-white border border-dashed rounded-md">
                  Nenhuma foto anexada ainda. Utilize "Tirar Foto (Câmera)" ou "Adicionar da
                  Galeria" (podem ser combinados livremente, até 10 fotos).
                </div>
              )}
            </div>

            {/* Histórico detalhado de pausas registradas */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-amber-600" />
                  Histórico de Pausas da OS ({pausas.length})
                </span>
              </div>

              {pausas.length > 0 ? (
                <div className="border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-100 bg-white">
                  {pausas.map((p, idx) => (
                    <div
                      key={p.id || idx}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className="bg-amber-50 text-amber-900 border-amber-200 font-bold"
                          >
                            {p.motivo}
                          </Badge>
                          <span className="text-slate-600 font-mono">
                            Início: <strong>{p.inicio}</strong>
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="text-slate-600 font-mono">
                            Término:{' '}
                            {p.fim ? (
                              <strong className="text-emerald-700">{p.fim}</strong>
                            ) : (
                              <span className="text-amber-600 font-bold italic">
                                Em andamento...
                              </span>
                            )}
                          </span>
                        </div>

                        {p.motivo === 'Atendimento Emergencial' && (
                          <div className="text-[11px] text-slate-600 pl-1">
                            Cliente atendido:{' '}
                            <strong>{p.cliente_nome || 'Não especificado'}</strong>
                          </div>
                        )}

                        {p.motivo === 'Interrupção' && p.descricao_interrupcao && (
                          <div className="text-[11px] text-slate-600 pl-1 italic">
                            Motivo da interrupção: {p.descricao_interrupcao}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!p.fim && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleFinalizarPausaAtiva(idx)}
                            className="h-7 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white"
                          >
                            Finalizar Pausa
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoverPausa(idx)}
                          className="h-7 w-7 text-slate-400 hover:text-rose-600"
                          title="Remover pausa do histórico"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-slate-400 bg-slate-50 border border-dashed rounded-md">
                  Nenhuma pausa registrada para esta Ordem de Serviço.
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* REQUISITO 3: CAMPOS NO CORPO DA OS                       */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-900" />
              3. Motivo da Abertura, Observações & Relatório da Atividade
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {/* Campo de MOTIVO DA ABERTURA */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Motivo da Abertura da OS *
              </Label>
              <Select
                value={motivoAbertura}
                disabled={isConcluidaBloqueada}
                onValueChange={(val: OSMotivoAbertura) => setMotivoAbertura(val)}
              >
                <SelectTrigger className={MOBILE_INPUT_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MOTIVOS_ABERTURA.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Ao escolher "Outro", abrir campo para digitação livre */}
            {motivoAbertura === 'Outro' && (
              <div className="space-y-1.5 pl-2 border-l-2 border-amber-400">
                <Label className="text-xs font-semibold text-amber-900">
                  Especifique o Motivo da Abertura *
                </Label>
                <Input
                  value={motivoAberturaOutro}
                  disabled={isConcluidaBloqueada}
                  onChange={(e) => setMotivoAberturaOutro(e.target.value)}
                  placeholder="Descreva o motivo da abertura..."
                  className={`${MOBILE_INPUT_CLASS} bg-amber-50/30`}
                />
              </div>
            )}

            {/* Abaixo do motivo: campo para digitação de OBSERVAÇÕES relativas ao motivo da abertura */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Observações Relativas ao Motivo da Abertura
              </Label>
              <Textarea
                value={observacoesMotivo}
                disabled={isConcluidaBloqueada}
                onChange={(e) => setObservacoesMotivo(e.target.value)}
                placeholder="Insira detalhes adicionais sobre o motivo da abertura, ocorrência relatada pelo cliente ou histórico do chamado..."
                className="text-xs min-h-[70px]"
              />
            </div>

            {/* Abaixo: campo de digitação para o RELATÓRIO DA ATIVIDADE */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-teal-700" />
                Relatório da Atividade
              </Label>
              <Textarea
                value={relatorioAtividade}
                disabled={isConcluidaBloqueada}
                onChange={(e) => setRelatorioAtividade(e.target.value)}
                placeholder="Descreva os serviços realizados, testes de funcionamento executados, configurações aplicadas e diagnóstico final..."
                className="text-xs min-h-[100px]"
              />
            </div>

            {/* Campo de Observação Geral da OS */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-blue-900" />
                Observação
              </Label>
              <Textarea
                value={observacoes}
                disabled={isConcluidaBloqueada}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Observações gerais da ordem de serviço (instruções ao cliente, recomendações de uso, alertas ou notas da equipe)..."
                className="text-xs min-h-[80px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* RETIRADA E INSTALAÇÃO DE ITENS COM NÚMERO DE SÉRIE       */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <QrCode className="h-4 w-4 text-blue-900" />
                Retirada e Instalação de Itens com Número de Série
              </CardTitle>
              <span className="text-[11px] text-slate-500">
                Múltiplas entradas (retiradas) e saídas (instalações) com identificação por número
                de série.
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {/* Formulário para adicionar item com serial (oculto se concluída) */}
            {!isConcluidaBloqueada && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div className="sm:col-span-3 space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">Movimento</Label>
                  <Select
                    value={novoItemSerieTipo}
                    onValueChange={(val: OSMovimentoSerieTipo) => setNovoItemSerieTipo(val)}
                  >
                    <SelectTrigger className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white font-medium`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="saida">Instalação (Saída)</SelectItem>
                      <SelectItem value="entrada">Retirada (Entrada)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">
                    Item / Equipamento
                  </Label>
                  <Input
                    value={novoItemSerieNome}
                    onChange={(e) => setNovoItemSerieNome(e.target.value)}
                    placeholder="Ex: Câmera Bullet IP 4MP / DVR 16Ch"
                    className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white`}
                  />
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">
                    Número de Série
                  </Label>
                  <SerialNumberInput
                    value={novoItemSerieNumero}
                    onChange={(val) => setNovoItemSerieNumero(val)}
                    placeholder="Ex: SN-CAM-9842"
                    title="Número de Série"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    onClick={handleAdicionarItemSerie}
                    className="w-full min-h-[44px] sm:min-h-8 sm:h-8 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold shadow-xs"
                  >
                    <Plus className="mr-1.5 h-4 w-4 sm:h-3.5 sm:w-3.5" /> Adicionar
                  </Button>
                </div>
              </div>
            )}

            {/* Lista dinâmica de entradas / saídas com número de série */}
            {itensSerie.length > 0 ? (
              <div className="border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-100 bg-white">
                {itensSerie.map((it) => (
                  <div
                    key={it.id}
                    className="p-2.5 flex items-center justify-between text-xs hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Badge
                        variant="outline"
                        className={
                          it.tipo === 'saida'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }
                      >
                        {it.tipo === 'saida' ? 'Instalação (Saída)' : 'Retirada (Entrada)'}
                      </Badge>
                      <span className="font-semibold text-slate-900">{it.item}</span>
                      <span className="font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                        S/N: {it.numero_serie}
                      </span>
                    </div>

                    {!isConcluidaBloqueada && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoverItemSerie(it.id)}
                        className="h-7 w-7 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 border border-dashed rounded-md">
                Nenhum item com número de série registrado nesta OS. Adicione acima as entradas e
                saídas.
              </div>
            )}
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* REQUISITO: MATERIAIS UTILIZADOS                          */}
        {/* ATENÇÃO: VALOR DOS MATERIAIS NÃO DEVE APARECER PARA      */}
        {/* O TÉCNICO (PERFIL FUNCIONÁRIO / NÍVEL DE ACESSO TÉCNICO).*/}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Boxes className="h-4 w-4 text-blue-900" />
                Materiais Utilizados & Peças Aplicadas
              </CardTitle>
              <span className="text-[11px] text-slate-500">
                {canSeePrices
                  ? 'Materiais alocados com controle de quantidade, valores e baixa automática no estoque.'
                  : 'Materiais alocados nesta ordem de serviço com baixa automática no estoque.'}
              </span>
            </div>
            {!isConcluidaBloqueada && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <CatalogItemCombobox
                  options={produtosCadastrados}
                  listLabel="Materiais / Peças cadastrados"
                  emptyLabel="Nenhum material ou peça cadastrado encontrado."
                  onSelectItem={addMaterialFromCatalog}
                  manualActionLabel="Inserir material manual (digitação livre)"
                  onManualAction={() => addItemManual('produto', 'Material / Peça Diversa')}
                  placeholder="+ Adicionar Material / Peça..."
                  className="w-full sm:w-72"
                />
              </div>
            )}
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            {/* Lista de Materiais */}
            {materiaisList.map((it, idx) => {
              // Índice real no array items geral
              const realIndex = items.findIndex((orig) => orig === it)
              return (
                <div
                  key={realIndex}
                  className="bg-slate-50 p-3 rounded-lg border border-slate-200/80 space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center text-xs"
                >
                  <div className={canSeePrices ? 'sm:col-span-6' : 'sm:col-span-8'}>
                    <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                      Material / Peça
                    </Label>
                    <Input
                      value={it.nome}
                      onChange={(e) => updateItem(realIndex, { nome: e.target.value })}
                      placeholder="Descrição do material ou peça..."
                      className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white font-medium`}
                    />
                  </div>

                  {/* Mobile: Stepper ergonômico | Desktop: Input tradicional */}
                  <div className="sm:col-span-2">
                    <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                      Quantidade
                    </Label>
                    <div className="sm:hidden">
                      <MobileQuantityStepper
                        value={it.quantidade}
                        onChange={(val) => updateItem(realIndex, { quantidade: val })}
                        min={0.1}
                        step={1}
                      />
                    </div>
                    <div className="hidden sm:flex items-center gap-1">
                      <span className="text-[10px] text-slate-400">Qtd:</span>
                      <Input
                        type="number"
                        min="0.1"
                        step="any"
                        value={it.quantidade}
                        onChange={(e) =>
                          updateItem(realIndex, {
                            quantidade: parseFloat(e.target.value) || 0,
                          })
                        }
                        placeholder="Qtd"
                        className="h-8 text-xs bg-white text-center font-mono font-semibold"
                      />
                    </div>
                  </div>

                  {/* Se o usuário tiver permissão de gestão (Admin, Gestor, Coordenador, Supervisor), exibe valores */}
                  {canSeePrices ? (
                    <>
                      <div className="sm:col-span-2">
                        <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                          Preço Unitário (R$)
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={it.preco}
                          onChange={(e) =>
                            updateItem(realIndex, {
                              preco: parseFloat(e.target.value) || 0,
                            })
                          }
                          placeholder="Preço R$"
                          className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white text-left sm:text-right font-mono`}
                        />
                      </div>
                      <div className="sm:col-span-1 flex sm:block items-center justify-between sm:text-right font-bold text-slate-900 font-mono pt-1 sm:pt-0 border-t sm:border-0 border-slate-200">
                        <span className="text-[10px] text-slate-400 sm:hidden">Subtotal:</span>
                        <span className="text-sm sm:text-xs font-extrabold text-teal-900">
                          {formatCurrency(it.subtotal)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-1 hidden sm:block text-slate-400 text-[11px] italic">
                      {/* Técnico não vê valores */}
                    </div>
                  )}

                  <div className="sm:col-span-1 flex justify-end pt-1 sm:pt-0">
                    {!isConcluidaBloqueada && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeItem(realIndex)}
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Remover material"
                      >
                        <Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}

            {materiaisList.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed rounded-lg">
                Nenhum material adicionado a esta Ordem de Serviço.
              </div>
            )}

            {/* Totalizador de Materiais e OS visível apenas para gestão */}
            {canSeePrices && materiaisList.length > 0 && (
              <div className="flex justify-end pt-3 border-t border-slate-100">
                <div className="text-right">
                  <span className="text-xs text-slate-500 mr-2">Subtotal de Materiais:</span>
                  <span className="text-sm font-bold text-slate-800 font-mono">
                    {formatCurrency(materiaisList.reduce((acc, it) => acc + it.subtotal, 0))}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* SERVIÇOS TÉCNICOS APLICADOS (MÃO DE OBRA)                */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900">
                Mão de Obra e Serviços Técnicos Aplicados
              </CardTitle>
              <span className="text-[11px] text-slate-500">
                Discriminação dos serviços executados para documentação e cobrança.
              </span>
            </div>
            {!isConcluidaBloqueada && (
              <div className="w-full sm:w-auto">
                <CatalogItemCombobox
                  options={servicosCadastrados}
                  listLabel="Serviços cadastrados"
                  emptyLabel="Nenhum serviço cadastrado encontrado."
                  onSelectItem={addServicoFromCatalog}
                  manualActionLabel="Inserir serviço manual (digitação livre)"
                  onManualAction={() => addItemManual('servico', 'Serviço Diverso')}
                  placeholder="+ Adicionar Serviço..."
                  className="w-full sm:w-72"
                />
              </div>
            )}
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            {servicosList.map((it, idx) => {
              const realIndex = items.findIndex((orig) => orig === it)
              return (
                <div
                  key={realIndex}
                  className="bg-slate-50 p-3 rounded-lg border border-slate-200/80 space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center text-xs"
                >
                  <div className={canSeePrices ? 'sm:col-span-6' : 'sm:col-span-8'}>
                    <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                      Descrição do Serviço
                    </Label>
                    <Input
                      value={it.nome}
                      onChange={(e) => updateItem(realIndex, { nome: e.target.value })}
                      placeholder="Descrição do serviço..."
                      className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white font-medium`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                      Quantidade
                    </Label>
                    <div className="sm:hidden">
                      <MobileQuantityStepper
                        value={it.quantidade}
                        onChange={(val) => updateItem(realIndex, { quantidade: val })}
                        min={0.1}
                        step={1}
                      />
                    </div>
                    <div className="hidden sm:block">
                      <Input
                        type="number"
                        min="0.1"
                        step="any"
                        value={it.quantidade}
                        onChange={(e) =>
                          updateItem(realIndex, {
                            quantidade: parseFloat(e.target.value) || 0,
                          })
                        }
                        placeholder="Qtd"
                        className="h-8 text-xs bg-white text-center font-mono"
                      />
                    </div>
                  </div>

                  {canSeePrices ? (
                    <>
                      <div className="sm:col-span-2">
                        <Label className="text-[10px] font-bold text-slate-400 uppercase sm:hidden block mb-1">
                          Preço Unitário (R$)
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={it.preco}
                          onChange={(e) =>
                            updateItem(realIndex, {
                              preco: parseFloat(e.target.value) || 0,
                            })
                          }
                          placeholder="Preço R$"
                          className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white text-left sm:text-right font-mono`}
                        />
                      </div>
                      <div className="sm:col-span-1 flex sm:block items-center justify-between sm:text-right font-bold text-slate-900 font-mono pt-1 sm:pt-0 border-t sm:border-0 border-slate-200">
                        <span className="text-[10px] text-slate-400 sm:hidden">Subtotal:</span>
                        <span className="text-sm sm:text-xs font-extrabold text-teal-900">
                          {formatCurrency(it.subtotal)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-1 hidden sm:block text-slate-400 text-[11px] italic" />
                  )}

                  <div className="sm:col-span-1 flex justify-end pt-1 sm:pt-0">
                    {!isConcluidaBloqueada && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeItem(realIndex)}
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Remover serviço"
                      >
                        <Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}

            {servicosList.length === 0 && (
              <div className="py-4 text-center text-xs text-slate-400 border border-dashed rounded-lg">
                Nenhum serviço técnico discriminado separadamente.
              </div>
            )}

            {canSeePrices && (
              <div className="flex justify-end pt-3 border-t border-slate-100">
                <div className="text-right">
                  <span className="text-xs text-slate-500 mr-2">Valor Total da OS:</span>
                  <span className="text-base font-bold text-teal-800 font-mono">
                    {formatCurrency(totalOS)}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ======================================================== */}
        {/* REQUISITO: AÇÕES DE PENDÊNCIA E CONCLUSÃO DA ATIVIDADE   */}
        {/* Regra operacional: não é mais permitido concluir com     */}
        {/* pendência. Em vez disso: "Marcar pendência como          */}
        {/* finalizada", mantendo a OS aberta.                       */}
        {/* ======================================================== */}
        {!isConcluidaBloqueada && (
          <Card className="border-teal-200 bg-teal-50/30 shadow-sm">
            <CardContent className="p-4 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-teal-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Finalização da Atividade & Resolução de Pendências
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  {pendenciasDescricao ? (
                    <>
                      Esta OS possui pendência registrada. Você pode{' '}
                      <strong>Marcar pendência como finalizada</strong> (a OS segue aberta para
                      continuidade) ou sanar a pendência antes de concluir.
                    </>
                  ) : (
                    <>
                      A conclusão da OS exige ausência de pendências e encerra o ciclo de
                      atendimento técnico.
                    </>
                  )}
                </p>

                {pendenciasDescricao ? (
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-amber-900 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Pendência registrada:
                    </span>
                    <span className="p-1.5 px-2.5 rounded bg-amber-100 text-amber-900 font-medium border border-amber-300">
                      {pendenciasDescricao}
                    </span>
                  </div>
                ) : (
                  statusConclusao && (
                    <div className="pt-1 flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-700">Status de Conclusão:</span>
                      <Badge
                        variant="outline"
                        className="bg-emerald-100 text-emerald-800 border-emerald-300"
                      >
                        {statusConclusao}
                      </Badge>
                    </div>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                {/* Botão de Marcar Pendência como Finalizada (mantém a OS aberta) */}
                {Boolean(pendenciasDescricao) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAbrirFinalizarPendencia}
                    className="border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs px-4 h-10 shadow-sm"
                  >
                    <Check className="mr-1.5 h-4 w-4 text-amber-700" /> Marcar pendência como
                    finalizada
                  </Button>
                )}

                {/* Botão Concluir Atividade (exclusivo de gestores) */}
                {isGestorPerfil && (
                  <BotaoAcao
                    estado={isConcluidaBloqueada ? 'executada' : 'disponivel'}
                    labelDisponivel="Concluir Atividade"
                    labelExecutada="OS Concluída ✓"
                    iconDisponivel={<CheckCircle2 className="mr-2 h-4 w-4" />}
                    variantDisponivel="default"
                    className="bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs px-5 h-10 shadow-sm"
                    onClick={handleAbrirConcluirAtividade}
                    disabled={isConcluidaBloqueada}
                  />
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Apontamentos / Notas Técnicas (Apenas em Edição) */}
        {isEditing && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-teal-700" />
                Apontamentos & Histórico Técnico
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {!isConcluidaBloqueada && (
                <div className="flex gap-2">
                  <Textarea
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="Escreva um apontamento técnico (ex: Realizado teste de carga com sucesso, pendente disjuntor reserva)..."
                    className="text-xs min-h-[60px]"
                  />
                  <Button
                    type="button"
                    onClick={handleAddNote}
                    disabled={addingNote || !newNoteText.trim()}
                    className="h-auto bg-teal-700 hover:bg-teal-800 text-white text-xs px-4"
                  >
                    Registrar
                  </Button>
                </div>
              )}

              <div className="space-y-2 pt-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 bg-slate-50 rounded-md border border-slate-100 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {n.expand?.criado_por?.name || n.expand?.criado_por?.email || 'Técnico'}
                      </span>
                      <span>{formatDateTime(n.created)}</span>
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap">{n.texto}</p>
                  </div>
                ))}
                {notes.length === 0 && (
                  <div className="text-center py-4 text-xs text-slate-400">
                    Nenhum apontamento adicionado até o momento.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Observações da Nota (Abaixo do Apontamentos & Histórico Técnico) */}
        {isEditing && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-teal-700" />
                Observações da Nota
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              <Textarea
                value={observacoesNota}
                onChange={(e) => setObservacoesNota(e.target.value)}
                disabled={isConcluidaBloqueada}
                placeholder="Ex: Informações exigidas pelo cliente no processo interno de recebimento..."
                className="text-xs min-h-[70px] leading-relaxed"
              />
              <p className="text-[10px] text-slate-500 leading-snug">
                Enviado junto do texto fixo:{' '}
                <span className="font-mono">{DADOS_BANCARIOS_NOTA_RESUMIDO}</span>
              </p>
            </CardContent>
          </Card>
        )}

        {/* ======================================================== */}
        {/* SEÇÃO DE ASSINATURA NA TELA (TÉCNICO E CLIENTE)         */}
        {/* ======================================================== */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <PenTool className="h-4 w-4 text-blue-900" />
              Assinaturas Digitais na Tela (Técnico e Cliente)
            </CardTitle>
            <span className="text-[11px] text-slate-500">
              Coleta de assinaturas na tela do dispositivo touch/celular para o encerramento da OS e
              documento impresso.
            </span>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* LADO TÉCNICO */}
            <div className="p-3 border rounded-lg bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">
                    Assinatura do Técnico Responsável
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {assinaturaTecnicoData
                      ? `Assinado em ${assinaturaTecnicoData}`
                      : 'Pendente de assinatura'}
                  </p>
                </div>
                {!isConcluidaBloqueada && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenSignatureModal('tecnico')}
                    className="h-8 text-xs bg-white text-blue-900 border-blue-200 hover:bg-blue-50"
                  >
                    <PenTool className="h-3.5 w-3.5 mr-1" />
                    {assinaturaTecnico ? 'Reassinar na Tela' : 'Assinar na Tela'}
                  </Button>
                )}
              </div>

              {assinaturaTecnico ? (
                <div className="bg-white border rounded-md p-2 flex flex-col items-center justify-center relative">
                  <img
                    src={assinaturaTecnico}
                    alt="Assinatura do Técnico"
                    className="max-h-24 object-contain"
                  />
                  <div className="w-full flex justify-end mt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAssinaturaTecnico('')
                        setAssinaturaTecnicoData('')
                      }}
                      className="text-[11px] text-rose-600 hover:text-rose-700 h-6 px-2"
                    >
                      <Trash2 className="h-3 w-3 mr-1" /> Limpar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="h-24 bg-white border border-dashed rounded-md flex items-center justify-center text-xs text-slate-400">
                  Nenhuma assinatura registrada
                </div>
              )}
            </div>

            {/* LADO CLIENTE / CONCLUSÃO DA ATIVIDADE */}
            <div className="p-3 border rounded-lg bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">
                    Assinatura - Conclusão da Atividade
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {assinaturaClienteData
                      ? `${assinaturaClienteNome || 'Recebido no local'} em ${assinaturaClienteData}`
                      : 'Pendente de assinatura'}
                  </p>
                </div>
                {!isConcluidaBloqueada && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenSignatureModal('cliente')}
                    className="h-8 text-xs bg-white text-teal-800 border-teal-200 hover:bg-teal-50"
                  >
                    <PenTool className="h-3.5 w-3.5 mr-1" />
                    {assinaturaCliente ? 'Reassinar na Tela' : 'Coletar Assinatura'}
                  </Button>
                )}
              </div>

              {/* Campo para conferência/edição direta do nome da pessoa que assinou */}
              <div className="space-y-1 bg-white p-2.5 rounded-md border border-slate-200">
                <label className="text-[11px] font-semibold text-slate-700 block">
                  Pessoa que Assina / Conclui a Atividade:
                </label>
                <Input
                  value={assinaturaClienteNome}
                  disabled={isConcluidaBloqueada}
                  onChange={(e) => setAssinaturaClienteNome(e.target.value)}
                  placeholder="Nome de quem vai assinar / concluiu a atividade..."
                  className={`${MOBILE_INPUT_CLASS} text-xs bg-white`}
                />
                <p className="text-[10px] text-slate-500">
                  Nome registrado no documento impresso como a pessoa que concluiu/recebeu a
                  atividade no local.
                </p>
              </div>

              {assinaturaCliente ? (
                <div className="bg-white border rounded-md p-2 flex flex-col items-center justify-center relative">
                  <img
                    src={assinaturaCliente}
                    alt="Assinatura de Conclusão da Atividade"
                    className="max-h-24 object-contain"
                  />
                  {assinaturaClienteNome && (
                    <span className="text-xs font-semibold text-slate-700 mt-1">
                      Assinado por: {assinaturaClienteNome}
                    </span>
                  )}
                  <div className="w-full flex justify-end mt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAssinaturaCliente('')
                        setAssinaturaClienteNome('')
                        setAssinaturaClienteData('')
                      }}
                      className="text-[11px] text-rose-600 hover:text-rose-700 h-6 px-2"
                    >
                      <Trash2 className="h-3 w-3 mr-1" /> Limpar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="h-24 bg-white border border-dashed rounded-md flex items-center justify-center text-xs text-slate-400">
                  Nenhuma assinatura registrada
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Barra Inferior de Ações (Desktop: ≥1024px) */}
        <div className="hidden lg:flex items-center justify-end gap-3 pt-2">
          <Link to="/ordens-servico">
            <Button type="button" variant="outline" className="text-xs">
              Cancelar
            </Button>
          </Link>
          <Button
            type="button"
            onClick={() => setDocPreviewOpen(true)}
            variant="outline"
            className="text-xs border-blue-900/40 text-blue-950 bg-blue-50/60 hover:bg-blue-100"
          >
            <Eye className="mr-1.5 h-3.5 w-3.5 text-blue-900" /> Ver Documento / PDF
          </Button>
          {!isConcluidaBloqueada && (
            <Button
              type="submit"
              disabled={loading}
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold px-6"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" /> Salvar Ordem de Serviço
                </>
              )}
            </Button>
          )}
        </div>
      </form>

      {/* ========================================================================= */}
      {/* BOTÃO PRINCIPAL FIXO NO RODAPÉ MOBILE (Padrão mobile-first aprovado)       */}
      {/* ========================================================================= */}
      <MobileStickyBottomBar>
        <div className="flex items-center gap-2 w-full">
          <Button
            type="button"
            variant="outline"
            onClick={() => setDocPreviewOpen(true)}
            className={`h-12 text-xs border-blue-200 bg-blue-50/60 text-blue-950 font-bold ${
              isConcluidaBloqueada ? 'w-full px-4 gap-2 justify-center' : 'px-3 shrink-0'
            }`}
            title="Ver PDF"
          >
            <Eye className="h-5 w-5 text-blue-900" />
            {isConcluidaBloqueada && <span>Visualizar Documento / PDF</span>}
          </Button>
          {!isConcluidaBloqueada && (
            <Button
              type="button"
              onClick={() => handleSubmit()}
              disabled={loading}
              className="flex-1 h-12 bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm shadow-lg gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Save className="h-5 w-5" /> Salvar Ordem de Serviço
                </>
              )}
            </Button>
          )}
        </div>
      </MobileStickyBottomBar>

      {/* ======================================================== */}
      {/* MODAL: REGISTRAR PAUSA COM MOTIVOS EXATOS               */}
      {/* ======================================================== */}
      <Dialog open={modalPausaOpen} onOpenChange={setModalPausaOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
              <PauseCircle className="h-5 w-5 text-amber-600" />
              Registrar Pausa na Atividade
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Caixa de seleção de motivos com as opções EXATAS */}
            <div className="space-y-1.5">
              <Label className="font-semibold text-slate-700">Selecione o Motivo da Pausa *</Label>
              <Select
                value={motivoPausaSelecionado}
                onValueChange={(val: OSPausaMotivo) => setMotivoPausaSelecionado(val)}
              >
                <SelectTrigger className={MOBILE_INPUT_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MOTIVOS_PAUSA.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Para "Atendimento Emergencial": abrir campo adicional com caixa de seleção */}
            {/* para indicar QUAL CLIENTE será atendido (lista de clientes) + campo de livre digitação */}
            {motivoPausaSelecionado === 'Atendimento Emergencial' && (
              <div className="space-y-3 p-3 bg-amber-50/60 rounded-md border border-amber-200">
                <div className="space-y-1">
                  <Label className="text-slate-700 font-medium text-[11px]">
                    Cliente Cadastrado:
                  </Label>
                  <CustomerCombobox
                    customers={customers}
                    value={pausaClienteCadastradoId}
                    onChange={(val) => {
                      setPausaClienteCadastradoId(val)
                      if (val) setPausaClienteNaoCadastrado('')
                    }}
                    placeholder="Selecione na lista de clientes cadastrados..."
                    clearLabel="Limpar seleção de cliente"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-slate-700 font-medium text-[11px]">
                    Ou digite o nome caso o cliente não seja cadastrado:
                  </Label>
                  <Input
                    value={pausaClienteNaoCadastrado}
                    onChange={(e) => {
                      setPausaClienteNaoCadastrado(e.target.value)
                      if (e.target.value) setPausaClienteCadastradoId('')
                    }}
                    placeholder="Nome do cliente emergencial não cadastrado..."
                    className="h-8 text-xs bg-white"
                  />
                </div>
              </div>
            )}

            {/* Para "Interrupção": abrir caixa de texto editável para descrever o motivo */}
            {motivoPausaSelecionado === 'Interrupção' && (
              <div className="space-y-1.5 p-3 bg-amber-50/60 rounded-md border border-amber-200">
                <Label className="text-slate-800 font-semibold">
                  Descreva o Motivo da Interrupção *
                </Label>
                <Textarea
                  value={pausaDescricaoInterrupcao}
                  onChange={(e) => setPausaDescricaoInterrupcao(e.target.value)}
                  placeholder="Ex: Falta de energia no local, chuva torrencial impedindo trabalho em altura, etc..."
                  className="text-xs min-h-[70px] bg-white"
                />
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setModalPausaOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              onClick={handleConfirmarInicioPausa}
            >
              Iniciar Pausa Agora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: CONCLUIR ATIVIDADE (NORMAL / SEM PENDÊNCIAS)       */}
      {/* Regra operacional: não é mais permitido concluir com     */}
      {/* pendência. Conclusão é sempre definitiva e sem pendência. */}
      {/* ======================================================== */}
      <Dialog open={concluirModalOpen} onOpenChange={setConcluirModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
              <CheckCircle2 className="h-5 w-5 text-teal-700" />
              Concluir Atividade da OS
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Alerta se houver pendência registrada na OS */}
            {Boolean(pendenciasDescricao) && (
              <div className="p-3 bg-amber-50 rounded-md border border-amber-300 text-amber-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[11px] text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  Pendência ativa detectada nesta OS
                </div>
                <p className="text-[11px] text-amber-900">{pendenciasDescricao}</p>
                <p className="text-[10px] text-amber-800 pt-1 border-t border-amber-200">
                  Ao confirmar a conclusão da atividade, a pendência será considerada{' '}
                  <strong>sanada</strong> e a ordem de serviço será marcada como{' '}
                  <strong>Concluída</strong>. Se deseja apenas resolver a pendência mantendo a OS
                  aberta, utilize a ação &quot;Marcar pendência como finalizada&quot;.
                </p>
              </div>
            )}

            {/* Conferência e ajuste do término real indicado pelo técnico */}
            <div className="p-3 bg-blue-50/60 rounded-md border border-blue-200 space-y-2">
              <span className="text-[11px] font-bold text-blue-950 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-blue-900" />
                Data e Horário do Término Real da Atividade
              </span>
              <p className="text-[10px] text-blue-800">
                Confira ou ajuste o encerramento efetivo do serviço. Esse horário prevalecerá na OS
                e no documento impresso.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <Label className="text-[10px] text-slate-700 font-medium">Data Término *</Label>
                  <Input
                    type="date"
                    value={dataFimReal || getLocalDateYMD()}
                    onChange={(e) => {
                      setDataFimReal(e.target.value)
                      setDataConclusao(e.target.value)
                    }}
                    className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white font-mono`}
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-700 font-medium">Hora Término *</Label>
                  <Input
                    type="time"
                    value={horaFimReal}
                    placeholder="HH:mm"
                    onChange={(e) => setHoraFimReal(e.target.value)}
                    className={`${MOBILE_INPUT_CLASS} sm:h-8 bg-white font-mono`}
                  />
                </div>
              </div>
            </div>

            <div className="p-2.5 bg-emerald-50/70 rounded-md border border-emerald-200 text-emerald-950 text-[11px] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>
                <strong>Conclusão Definitiva:</strong> A OS será finalizada com status{' '}
                <em>Concluída</em> (sem pendências) e não poderá mais ser revertida.
              </span>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConcluirModalOpen(false)}>
              Voltar
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              onClick={handleConfirmarConclusaoAtividade}
            >
              Confirmar Conclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: MARCAR PENDÊNCIA COMO FINALIZADA                  */}
      {/* Mantém a OS aberta (status Aberta/Em Andamento)          */}
      {/* ======================================================== */}
      <Dialog open={pendenciaFinalizadaModalOpen} onOpenChange={setPendenciaFinalizadaModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
              <Check className="h-5 w-5 text-amber-600" />
              Marcar Pendência como Finalizada
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3 bg-amber-50/80 rounded-md border border-amber-200 space-y-1.5">
              <span className="text-[11px] font-bold text-amber-950 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                Pendência Atual:
              </span>
              <p className="text-slate-800 bg-white p-2 rounded border border-amber-100 text-[11px] font-medium">
                {pendenciasDescricao || '(Nenhuma descrição textual de pendência informada)'}
              </p>
            </div>

            <div className="p-2.5 bg-blue-50/70 rounded-md border border-blue-200 text-blue-900 text-[11px] flex items-start gap-2">
              <Info className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
              <span>
                Esta ação <strong>finaliza a pendência</strong> mas{' '}
                <strong>mantém a Ordem de Serviço em aberto</strong> para continuidade dos serviços.
                O histórico registrará a data, hora e usuário responsável pela resolução.
              </span>
            </div>

            <div className="space-y-1.5">
              <Label className="font-semibold text-slate-700">
                Observações da Resolução da Pendência (opcional)
              </Label>
              <Textarea
                value={notaFinalizacaoPendencia}
                onChange={(e) => setNotaFinalizacaoPendencia(e.target.value)}
                placeholder="Ex: Conector substituído hoje e testes validados pelo técnico..."
                className="text-xs min-h-[75px] bg-white"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              disabled={resolvendoPendencia}
              onClick={() => setPendenciaFinalizadaModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              disabled={resolvendoPendencia}
              onClick={handleConfirmarFinalizarPendencia}
            >
              {resolvendoPendencia ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5" /> Confirmar Resolução
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Prévia e Impressão de PDF para o Cliente */}
      <ServiceOrderPreviewDialog
        open={docPreviewOpen}
        onOpenChange={setDocPreviewOpen}
        order={{
          numero,
          cliente,
          endereco_execucao: enderecoExecucao,
          descricao,
          responsavel,
          prioridade,
          status,
          data_abertura: dataAbertura,
          data_conclusao: dataConclusao,
          total: totalOS,
          hora_inicio: horaInicioReal || horarioInicioPrevisto,
          hora_fim: horaFimReal || horarioConclusaoPrevisto,
          foto_url: fotosGaleria[0]?.url || fotoUrl,
          foto_gps_texto: fotosGaleria[0]?.gps_texto || fotoGpsTexto,
          foto_timestamp: fotosGaleria[0]?.timestamp || fotoTimestamp,
          fotos_galeria_json: fotosGaleria,
          assinatura_tecnico: assinaturaTecnico,
          assinatura_tecnico_data: assinaturaTecnicoData,
          assinatura_cliente: assinaturaCliente,
          assinatura_cliente_nome: assinaturaClienteNome,
          assinatura_cliente_data: assinaturaClienteData,
          veiculo_utilizado: veiculoUtilizado,
          numero_serie_instalado: itensSerie.map((s) => `${s.item}: ${s.numero_serie}`).join(' | '),
          data_inicio_prevista: dataIncioPrevista,
          horario_inicio_previsto: horarioInicioPrevisto,
          data_conclusao_prevista: dataConclusaoPrevista,
          horario_conclusao_previsto: horarioConclusaoPrevisto,
          data_inicio_real: dataIncioReal,
          hora_inicio_real: horaInicioReal,
          data_fim_real: dataFimReal,
          hora_fim_real: horaFimReal,
          motivo_abertura: motivoAbertura,
          motivo_abertura_outro: motivoAberturaOutro,
          observacoes_motivo: observacoesMotivo,
          observacoes: observacoes,
          relatorio_atividade: relatorioAtividade,
          itens_serie_json: itensSerie,
          status_conclusao: statusConclusao,
          pendencias_descricao: pendenciasDescricao,
          pausas_json: pausas,
        }}
        client={customers.find((c) => c.id === cliente) || null}
        executionAddress={clientAddresses.find((a) => a.id === enderecoExecucao) || null}
        items={items.map((it) => {
          const p = products.find((prod) => prod.id === it.produtoId)
          return {
            id: it.id,
            produtoId: it.produtoId,
            tipo: it.tipo,
            nome: it.nome,
            quantidade: it.quantidade,
            unidade: p?.unidade_medida || (it.tipo === 'produto' ? 'UN' : 'SV'),
            preco: it.preco,
            subtotal: it.subtotal,
          }
        })}
        notes={notes}
        responsavelNome={(() => {
          const cleanResp = responsavel?.startsWith('emp:')
            ? responsavel.replace('emp:', '')
            : responsavel
          return (
            usersList.find((u) => u.id === cleanResp)?.name ||
            employeesList.find((e) => e.user === cleanResp || e.id === cleanResp)?.nome ||
            undefined
          )
        })()}
        canSeePrices={canSeePrices}
      />

      {/* Dialog: Concluída -> Deseja gerar Fatura? */}
      <Dialog open={invoicePromptOpen} onOpenChange={setInvoicePromptOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              OS Concluída! Deseja gerar fatura financeira?
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            A ordem de serviço foi marcada como concluída. Deseja criar uma fatura rascunho no
            módulo Financeiro com os itens e valor total de{' '}
            <strong>{formatCurrency(totalOS)}</strong>?
          </p>
          <p className="text-[11px] text-slate-500 -mt-2">
            A geração usa o fluxo fiscal completo: os itens saem com os dados de emissão do cadastro
            (LC 116 / código municipal / CNAE) e o lado fiscal nasce Pendente, pronto para emitir a
            NFS-e pelo espelho de conferência.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => navigate('/ordens-servico')}>
              Apenas Concluir OS
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              onClick={() => {
                setInvoicePromptOpen(false)
                setGenerateFromOsModalOpen(true)
              }}
            >
              <Receipt className="mr-1.5 h-3.5 w-3.5" /> Escolher Itens e Gerar Fatura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* RAIZ NFS-048: geração de fatura a partir da OS usa o GERADOR OFICIAL
          (GenerateInvoiceFromOsModal → createInvoiceFromOS) — fatura nasce com
          lado fiscal Pendente e itens com dados fiscais, apta a emitir pelo espelho. */}
      <GenerateInvoiceFromOsModal
        open={generateFromOsModalOpen}
        onOpenChange={setGenerateFromOsModalOpen}
        order={loadedOrder}
        onSuccess={() => navigate('/financeiro/faturas')}
      />

      {/* Visualizador de Foto em Tela Cheia */}
      <Dialog
        open={Boolean(activePhotoPreviewUrl)}
        onOpenChange={(open) => !open && setActivePhotoPreviewUrl(null)}
      >
        <DialogContent className="max-w-3xl p-2 bg-black/95 border-slate-800 text-white">
          <DialogHeader className="p-2 flex flex-row items-center justify-between">
            <DialogTitle className="text-sm font-medium text-white">
              Visualização da Foto
            </DialogTitle>
          </DialogHeader>
          {activePhotoPreviewUrl && (
            <div className="flex items-center justify-center max-h-[75vh] overflow-hidden p-1">
              <img
                src={activePhotoPreviewUrl}
                alt="Foto em tela cheia"
                className="max-h-[70vh] max-w-full object-contain rounded"
              />
            </div>
          )}
          <DialogFooter className="p-2 sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActivePhotoPreviewUrl(null)}
              className="bg-slate-800 text-white border-slate-700 hover:bg-slate-700 text-xs"
            >
              Fechar
            </Button>
            {activePhotoPreviewUrl && (
              <a
                href={activePhotoPreviewUrl}
                download="foto_os.jpg"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 h-8 px-3"
              >
                Abrir Imagem Original
              </a>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Assinatura na Tela com Pointer Events */}
      <SignatureCanvasModal
        open={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        signerRole={activeSignerRole}
        initialSignerName={
          activeSignerRole === 'cliente'
            ? assinaturaClienteNome || ''
            : usersList.find(
                (u) =>
                  u.id ===
                  (responsavel?.startsWith('emp:') ? responsavel.replace('emp:', '') : responsavel),
              )?.name ||
              employeesList.find((e) => {
                const clean = responsavel?.startsWith('emp:')
                  ? responsavel.replace('emp:', '')
                  : responsavel
                return e.user === clean || e.id === clean
              })?.nome ||
              user?.name ||
              ''
        }
        onSave={handleSaveSignature}
      />
    </div>
  )
}
