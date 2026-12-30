import React, { useEffect, useState, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { authedSend } from '@/lib/authedRequest'
import { InvoiceModel, CompanySettingsModel } from '@/types/erp'
import { carregarCompanySettings } from '@/services/companySettingsLoader'
import { isCartaIsencaoApplicable } from '@/services/cartaIsencaoService'
import { downloadCartaIsencaoDocx } from '@/services/cartaIsencaoDocxGenerator'
import {
  analisarRetencaoIss,
  calcularAliquotaEfetivaSimplesAnexoIII,
  AnaliseRetencaoIss,
} from '@/lib/fiscalIssRetention'
import { SefazStatusDisplay } from '@/components/financial/SefazStatusDisplay'
import { validarCoerenciaIeContribuinteDestinatario } from '@/lib/fiscalGuards'
import {
  FileText,
  RefreshCw,
  ExternalLink,
  Ban,
  Mail,
  CheckCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Calendar,
  Layers,
  FileCode2,
  Info,
  Hash,
  Download,
  RotateCcw,
} from 'lucide-react'
import {
  PreviaConferenciaNotaModal,
  type PreviaTargetTipo,
} from '@/components/financial/PreviaConferenciaNotaModal'

export interface InvoiceNotesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: InvoiceModel | null
  onInvoiceUpdated?: () => void
}

interface NoteAttempt {
  ref: string
  tipo: 'produto' | 'servico' | 'desconhecido'
  tipoLabel: string
  numeroNota?: string
  statusFocus: string
  statusLabel: string
  statusColor: 'emerald' | 'rose' | 'amber' | 'sky' | 'slate'
  dataTentativa?: string
  mensagemErro?: string
  urlDanfe?: string
  rawFocus?: any
  isAutorizada: boolean
  /** Nota cancelável mesmo sem status 'autorizado' na Focus: registro resgatado
   *  (migration) com chave de acesso de 44 dígitos — a chave é identificadora
   *  suficiente para o cancelamento, que é o que a rota /cancelar envia. */
  isCancelavel: boolean
  isRejeitada: boolean
  isCancelada: boolean
}

// REGRA CANÔNICA (alinhada ao backend v0.0.900, REC-0109-PRD): número oficial
// gravado numa tentativa REJEITADA (ex. numero_nfe_oficial=246712 + rejeição
// "Informado CST para emissor do Simples Nacional (CRT=1 ou 4)") NÃO prova
// autorização. Autorização = status 'Autorizada' OU número oficial SEM evidência
// de erro/rejeição (status contendo 'erro' ou última entrada de historico_status
// marcando erro/rejeição). Espelha checkDatabaseNfeAutorizada do backend.
const isStatusAutorizada = (st?: string | null) => {
  const s = String(st || '')
    .trim()
    .toLowerCase()
  return s === 'autorizada' || s === 'autorizado'
}

const numeroSemEvidenciaErro = (num?: string | null, st?: string | null, historico?: unknown) => {
  const n = String(num || '').trim()
  if (!n) return false
  if (
    String(st || '')
      .toLowerCase()
      .indexOf('erro') >= 0
  )
    return false
  if (Array.isArray(historico) && historico.length > 0) {
    // Só a ÚLTIMA entrada conta: erro antigo de nota depois autorizada não libera nada
    for (let h = historico.length - 1; h >= 0; h--) {
      const entry = historico[h] as { novo_status?: string; motivo?: string } | null
      if (!entry) continue
      const novo = String(entry.novo_status || '').toLowerCase()
      const motivo = String(entry.motivo || '').toLowerCase()
      if (!novo && !motivo) continue
      return !(
        novo.indexOf('erro') >= 0 ||
        novo.indexOf('rejeitad') >= 0 ||
        motivo.indexOf('erro_autorizacao') >= 0 ||
        motivo.indexOf('rejei') >= 0
      )
    }
  }
  return true
}

export const InvoiceNotesDialog: React.FC<InvoiceNotesDialogProps> = ({
  open,
  onOpenChange,
  invoice,
  onInvoiceUpdated,
}) => {
  const { toast } = useToast()

  const [loading, setLoading] = useState(false)
  const [attempts, setAttempts] = useState<NoteAttempt[]>([])
  const [cancelModalRef, setCancelModalRef] = useState<NoteAttempt | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [emittingTipo, setEmittingTipo] = useState<'produto' | 'servico' | null>(null)

  // Estados de retenção de ISS (conferência automática com override se necessário)
  const [tipoRetencaoManual, setTipoRetencaoManual] = useState<'1' | '2' | '3'>('1')
  const [aliquotaRetencaoManual, setAliquotaRetencaoManual] = useState<number>(2.0)
  const [baseCalculoRetencaoManual, setBaseCalculoRetencaoManual] = useState<number>(0)
  const [showRetencaoSection, setShowRetencaoSection] = useState<boolean>(false)
  const [retencaoAutoAnalise, setRetencaoAutoAnalise] = useState<AnaliseRetencaoIss | null>(null)

  // Estados de reenvio de e-mail
  const [resendingRef, setResendingRef] = useState<string | null>(null)
  const [customEmail, setCustomEmail] = useState('')
  const [emailModalRef, setEmailModalRef] = useState<NoteAttempt | null>(null)

  // Carregar filhas vinculadas da fatura mãe (se for bipartida) e configurações da empresa para PDF
  const [childrenInvoices, setChildrenInvoices] = useState<InvoiceModel[]>([])
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [generatingCarta, setGeneratingCarta] = useState(false)

  // Cancelamento consolidado da REC (v0.0.1132): rota POST /backend/v1/faturas/{id}/cancelar-rec
  const [recCancelModalOpen, setRecCancelModalOpen] = useState(false)
  const [recCancelReason, setRecCancelReason] = useState('')
  const [recCanceling, setRecCanceling] = useState(false)

  // Mesma detecção de mãe bipartida do loadRelated (nota_divisao / fatura_mae / produtos+serviços)
  const isFaturaMaeRec = useMemo(() => {
    if (!invoice) return false
    return (
      invoice.nota_divisao === 'mae' ||
      invoice.tipo_documento_financeiro === 'fatura_mae' ||
      (Boolean(invoice.valor_produtos && invoice.valor_produtos > 0) &&
        Boolean(invoice.valor_servicos && invoice.valor_servicos > 0))
    )
  }, [invoice])
  const recJaCancelada =
    String(invoice?.status || '')
      .trim()
      .toLowerCase() === 'cancelada'

  // v0.0.1244 (Item 1): REC rejeitada/erro TAMBÉM é cancelável — antes só a mãe
  // bipartida tinha o botão e a REC-0174 (nota simples de serviço rejeitada pelo
  // provedor) ficava sem saída. Mesma detecção de evidência de erro usada nas filhas.
  const recTemErroOuRejeicao = useMemo(() => {
    if (!invoice) return false
    const st = (s?: string | null) => String(s || '').toLowerCase()
    if (
      st(invoice.status_servico).includes('erro') ||
      st(invoice.status_servico).includes('rejeitad')
    )
      return true
    if (
      st(invoice.status_produto).includes('erro') ||
      st(invoice.status_produto).includes('rejeitad')
    )
      return true
    if (
      st(invoice.situacao_provedor).includes('recusad') ||
      st(invoice.situacao_provedor).includes('rejeitad') ||
      st(invoice.situacao_provedor).includes('erro')
    )
      return true
    if (Array.isArray(invoice.historico_status)) {
      // Só a ÚLTIMA entrada conta: erro antigo de nota depois autorizada não marca erro ativo
      for (let i = invoice.historico_status.length - 1; i >= 0; i--) {
        const e: any = invoice.historico_status[i]
        const novo = st(e?.novo_status)
        const motivo = st(e?.motivo)
        const situacao = st(e?.situacao_provedor)
        if (!novo && !motivo && !situacao) continue
        return (
          novo.includes('erro') ||
          novo.includes('rejeitad') ||
          motivo.includes('erro_autorizacao') ||
          motivo.includes('rejei') ||
          motivo.includes('falha na emissão') ||
          motivo.includes('tentativa') ||
          situacao.includes('recusad') ||
          situacao.includes('rejeitad') ||
          situacao.includes('erro')
        )
      }
    }
    return false
  }, [invoice])

  const handleDownloadCarta = async () => {
    if (!invoice) return
    setGeneratingCarta(true)
    try {
      const client = invoice.expand?.cliente || null
      await downloadCartaIsencaoDocx({
        invoice,
        client,
        // fresh no clique (não o estado carregado na abertura do modal): se o
        // usuário salvar uma assinatura e gerar a carta sem recarregar a tela,
        // a versão atualizada de company_settings TEM que entrar no .docx.
        company: companySettings || (await carregarCompanySettings()),
        nomeCliente: client?.nome_razao || undefined,
        dataEmissao: invoice.data_emissao || invoice.created || new Date(),
      })
      toast({
        title: 'Carta de Isenção gerada com sucesso!',
        description:
          'O download do documento Word oficial (.docx) com a declaração de não-retenção foi iniciado.',
      })
    } catch (err: any) {
      console.error('Erro ao gerar Carta de Isenção:', err)
      toast({
        title: 'Erro ao gerar Carta de Isenção',
        description: err?.message || 'Falha ao processar o documento .docx.',
        variant: 'destructive',
      })
    } finally {
      setGeneratingCarta(false)
    }
  }

  useEffect(() => {
    let isMounted = true
    if (!open || !invoice) {
      setChildrenInvoices([])
      return
    }

    // Inicializar base de cálculo com o valor de serviços da fatura
    const baseServicos =
      Number(invoice.valor_servicos || (invoice.tipo === 'servico' ? invoice.valor : 0)) || 0
    setBaseCalculoRetencaoManual(baseServicos)

    // Preenchimento automático da retenção de ISS baseado na LC 116 e tipo do cliente
    try {
      const itensFat = Array.isArray(invoice.itens_json)
        ? invoice.itens_json
        : typeof invoice.itens_json === 'string'
          ? JSON.parse(invoice.itens_json || '[]')
          : []
      const clienteFat = invoice.expand?.cliente || null
      const analise = analisarRetencaoIss(itensFat, clienteFat)
      setRetencaoAutoAnalise(analise)
      setTipoRetencaoManual(String(analise.tipoRetencao) as '1' | '2' | '3')

      const simplesCalc = calcularAliquotaEfetivaSimplesAnexoIII()
      setAliquotaRetencaoManual(simplesCalc.aliquotaIss || 2.0)
    } catch (errAnaliseFat) {
      console.warn('[InvoiceNotesDialog] Erro ao calcular retencao automatica:', errAnaliseFat)
    }

    const loadRelated = async () => {
      try {
        // v0.0.1121: 'fatura_mae' também identifica a mãe bipartida — a REC-161 tem
        // nota_divisao='unica' e valor_servicos=0, então só a divisão antiga a escondia.
        const isMae =
          invoice.nota_divisao === 'mae' ||
          invoice.tipo_documento_financeiro === 'fatura_mae' ||
          (invoice.valor_produtos &&
            invoice.valor_produtos > 0 &&
            invoice.valor_servicos &&
            invoice.valor_servicos > 0)
        const maeId = invoice.fatura_pai || (isMae ? invoice.id : null)

        const [records, comps] = await Promise.all([
          maeId
            ? pb.collection('invoices').getFullList<InvoiceModel>({
                filter: `fatura_pai = "${maeId}" || id = "${maeId}"`,
                sort: 'numero',
              })
            : Promise.resolve([]),
          pb
            .collection('company_settings')
            .getFullList<CompanySettingsModel>({
              filter: 'singleton_key = "only"',
            })
            .catch(() => []),
        ])

        if (isMounted) {
          if (maeId) {
            setChildrenInvoices(records.filter((r) => r.id !== invoice.id))
          }
          if (comps.length > 0) {
            setCompanySettings(comps[0])
          }
        }
      } catch (_) {
        if (isMounted) setChildrenInvoices([])
      }
    }

    loadRelated()

    return () => {
      isMounted = false
    }
  }, [open, invoice])

  // Extrai todas as referências da fatura (numero_provedor + historico_status + observações + filhas)
  const allRefs = useMemo(() => {
    if (!invoice) return []
    const found: string[] = []
    const addRef = (r?: string) => {
      if (!r) return
      const clean = r.trim()
      if (!clean) return
      if (!found.includes(clean)) found.push(clean)
    }

    // 1. Campo numero_provedor (split por ';')
    const np = invoice.numero_provedor || ''
    np.split(';').forEach((p) => {
      const part = p.trim()
      if (part) addRef(part)
    })

    // 2. Referências vindas das filhas (ou da mãe)
    childrenInvoices.forEach((child) => {
      const cnp = child.numero_provedor || ''
      cnp.split(';').forEach((p) => {
        const part = p.trim()
        if (part) addRef(part)
      })
      if (Array.isArray(child.historico_status)) {
        child.historico_status.forEach((h: any) => {
          const text = `${h.motivo || ''} ${h.observacoes || ''}`
          const matches = text.match(/REC\w+_(?:PRD|SRV)_[a-zA-Z0-9_-]+/gi)
          if (matches) matches.forEach(addRef)
        })
      }
    })

    // 3. Histórico de status
    if (Array.isArray(invoice.historico_status)) {
      invoice.historico_status.forEach((h: any) => {
        const text = `${h.motivo || ''} ${h.observacoes || ''}`
        const matches = text.match(/REC\w+_(?:PRD|SRV)_[a-zA-Z0-9_-]+/gi)
        if (matches) matches.forEach(addRef)
      })
    }

    // 4. Observações
    const obs = invoice.observacoes || ''
    const obsMatches = obs.match(/REC\w+_(?:PRD|SRV)_[a-zA-Z0-9_-]+/gi)
    if (obsMatches) obsMatches.forEach(addRef)

    // Se não encontrou nenhuma referência com padrão _PRD_/_SRV_, mas existe numero_provedor
    if (found.length === 0 && np) {
      addRef(np)
    }

    return found
  }, [invoice, childrenInvoices])
  // Ao abrir o modal, consulta o status real de cada referência na Focus NFe
  useEffect(() => {
    if (!open || !invoice || allRefs.length === 0) {
      if (open && invoice && allRefs.length === 0) {
        setAttempts([])
      }
      return
    }

    let isMounted = true
    const fetchRealStatuses = async () => {
      setLoading(true)
      const list: NoteAttempt[] = []

      for (const ref of allRefs) {
        const isSrv =
          ref.includes('_SRV_') || (!ref.includes('_PRD_') && invoice.tipo === 'servico')
        const isPrd =
          ref.includes('_PRD_') || (!ref.includes('_SRV_') && invoice.tipo === 'produto')
        const tipo: 'produto' | 'servico' | 'desconhecido' = isSrv
          ? 'servico'
          : isPrd
            ? 'produto'
            : 'desconhecido'
        const tipoLabel =
          tipo === 'servico'
            ? 'NFS-e (Serviços)'
            : tipo === 'produto'
              ? 'NF-e (Materiais)'
              : 'Nota Fiscal'

        // Busca data de tentativa associada no histórico se houver
        let dataTentativa = ''
        if (Array.isArray(invoice.historico_status)) {
          const entry = invoice.historico_status.find((h: any) =>
            `${h.motivo || ''} ${h.observacoes || ''}`.includes(ref),
          )
          if (entry?.data) dataTentativa = entry.data
        }

        // v0.0.1006: registros RESGATADOS (v0.0.1002) têm a CHAVE de acesso de 44
        // dígitos como referência. A Focus não conhece esses documentos (nota emitida
        // por emissor externo), a consulta não devolve número e a linha ficava como
        // "Sem nº emitido" — o fallback honesto é o número do próprio registro local
        // (numero_nfe_oficial/numero), sem inventar dado.
        const isChaveResgatada =
          String(invoice.status || '') === 'Emitida' &&
          !!String(invoice.provedor || '').trim() &&
          /^\d{44}$/.test(ref)
        const numeroLocalResgatada = isChaveResgatada
          ? invoice.numero_nfe_oficial || invoice.numero || undefined
          : undefined

        try {
          const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ref)}/consultar`, {
            method: 'GET',
            // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
            // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
            headers: {
              Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
            },
          })

          const focusStatus = (res?.status || '').toLowerCase()
          const isAut =
            focusStatus === 'autorizado' || focusStatus === 'emitido' || focusStatus === 'aprovado'
          const isRej =
            focusStatus === 'erro_autorizacao' ||
            focusStatus === 'rejeitado' ||
            focusStatus === 'erro'
          const isCanc = focusStatus === 'cancelado' || focusStatus === 'cancelada'

          // Nota RESGATADA (v0.0.1005): ver isChaveResgatada calculado antes da
          // consulta — a chave de 44 dígitos em numero_provedor é o identificador
          // que a rota /cancelar envia ao provedor. Exceção: se a própria SEFAZ já
          // reporta 'cancelado', a nota segue não-cancelável.
          const isAutFinal = isAut && !isCanc
          const isCancelavelFinal = (isAut || isChaveResgatada) && !isCanc

          let statusLabel = 'Desconhecido'
          let statusColor: NoteAttempt['statusColor'] = 'slate'

          if (isAut) {
            statusLabel = 'Autorizada'
            statusColor = 'emerald'
          } else if (isCanc) {
            statusLabel = 'Cancelada'
            statusColor = 'slate'
          } else if (isRej) {
            statusLabel = 'Rejeitada SEFAZ'
            statusColor = 'rose'
          } else if (focusStatus === 'processando_autorizacao') {
            statusLabel = 'Processando'
            statusColor = 'amber'
          } else if (focusStatus) {
            statusLabel = focusStatus.toUpperCase()
            statusColor = 'sky'
          }

          const rawData = res?.detalhes || res?.raw || {}
          const errorMsg =
            res?.mensagem_sefaz ||
            rawData?.mensagem_sefaz ||
            (Array.isArray(rawData?.erros)
              ? rawData.erros.map((e: any) => e.mensagem || e).join('; ')
              : '') ||
            ''

          list.push({
            ref,
            tipo,
            tipoLabel,
            numeroNota:
              (res?.numero_provedor && !res?.numero_provedor.includes(ref)
                ? res.numero_provedor
                : rawData?.numero || rawData?.numero_nfe || rawData?.numero_nfse) ||
              numeroLocalResgatada ||
              undefined,
            statusFocus: focusStatus || 'desconhecido',
            statusLabel,
            statusColor,
            dataTentativa,
            mensagemErro: errorMsg,
            urlDanfe:
              res?.url_provedor || `/backend/v1/fiscal/nfe/${encodeURIComponent(ref)}/danfe`,
            rawFocus: rawData,
            isAutorizada: isAutFinal,
            isCancelavel: isCancelavelFinal,
            isRejeitada: isRej,
            isCancelada: isCanc,
          })
        } catch (err: any) {
          // Fallback ao status salvo localmente na fatura
          const localStatus = invoice.status || 'Rascunho'
          const isLocalAut = localStatus === 'Emitida' || localStatus === 'Paga'
          list.push({
            ref,
            tipo,
            tipoLabel,
            numeroNota: numeroLocalResgatada,
            statusFocus: 'local',
            statusLabel: isLocalAut ? 'Registrada (Local)' : localStatus,
            statusColor: isLocalAut ? 'sky' : 'slate',
            dataTentativa,
            mensagemErro: 'Não foi possível consultar Focus em tempo real',
            urlDanfe: `/backend/v1/fiscal/nfe/${encodeURIComponent(ref)}/danfe`,
            isAutorizada: isLocalAut,
            isCancelavel: isLocalAut,
            isRejeitada: false,
            isCancelada: localStatus === 'Cancelada',
          })
        }
      }

      if (isMounted) {
        setAttempts(list)
        setLoading(false)
      }
    }

    fetchRealStatuses()

    return () => {
      isMounted = false
    }
  }, [open, invoice, allRefs])

  // Desduplicação inteligente da lista de tentativas exibidas:
  // Se houver referências duplicadas para o mesmo documento ou autorizadas vs tentativas não concluídas
  const deduplicatedAttempts = useMemo(() => {
    // 1. Filtrar referências óbvias duplicadas
    const mapByTipo = new Map<string, NoteAttempt>()
    const nonSpecific: NoteAttempt[] = []

    attempts.forEach((att) => {
      if (att.tipo === 'desconhecido') {
        nonSpecific.push(att)
        return
      }
      const existing = mapByTipo.get(att.tipo)
      if (!existing) {
        mapByTipo.set(att.tipo, att)
      } else {
        // Preferir a que está autorizada
        if (!existing.isAutorizada && att.isAutorizada) {
          mapByTipo.set(att.tipo, att)
        } else if (existing.isAutorizada && !att.isAutorizada) {
          // Manter a existente
        } else if (att.numeroNota && !existing.numeroNota) {
          mapByTipo.set(att.tipo, att)
        }
      }
    })

    return [...Array.from(mapByTipo.values()), ...nonSpecific]
  }, [attempts])

  // Ação de Emissão da Metade Pendente do Par Bipartido
  // Prévia de conferência (v0.0.930): o handler real de transmissão virou
  // handleEmitirMetadeConfirmado; toda chamada de botão passa primeiro pela prévia,
  // com o tipo alvo do passo (NF-e de produtos no 1º passo, NFS-e no 2º).
  const [previaMetade, setPreviaMetade] = useState<{
    invoice: InvoiceModel
    tipo: 'produto' | 'servico'
  } | null>(null)

  const handleEmitPendingHalf = (tipo: 'produto' | 'servico') => {
    if (!invoice) return
    setPreviaMetade({ invoice, tipo })
  }

  const handleEmitirMetadeConfirmado = async (tipo: 'produto' | 'servico') => {
    if (!invoice) return

    // GUARDA FISCAL PRÉ-TRANSMISSÃO: Se for emissão de produto (NF-e), validar IE x Contribuinte ICMS
    if (tipo === 'produto') {
      let clienteObj = invoice.expand?.cliente
      if (!clienteObj && invoice.cliente) {
        try {
          clienteObj = await pb
            .collection('customers')
            .getOne(invoice.cliente, { $autoCancel: false })
        } catch {
          /* intentionally ignored */
        }
      }

      const checkGuardaIe = validarCoerenciaIeContribuinteDestinatario(clienteObj)
      if (!checkGuardaIe.valido && checkGuardaIe.erro) {
        toast({
          title: 'Emissão Fiscal Bloqueada (Guarda Fiscal)',
          description: checkGuardaIe.erro,
          variant: 'destructive',
        })
        return
      }
    }

    // Bloqueio se a fatura não possuir itens vinculados
    try {
      const itemsCount = await pb.collection('invoice_items').getList(1, 1, {
        filter: `fatura = "${invoice.id}"`,
        $autoCancel: false,
      })
      if (itemsCount.totalItems === 0) {
        toast({
          title: 'Emissão Não Permitida',
          description:
            'Esta fatura não possui itens de produtos ou serviços vinculados. Adicione os itens da fatura antes de emitir a nota fiscal.',
          variant: 'destructive',
        })
        return
      }
    } catch (checkErr) {
      console.warn(
        '[InvoiceNotesDialog] Aviso ao verificar itens antes de emitir metade:',
        checkErr,
      )
    }

    // Guarda de itens mistos conflitantes para emissão de serviços
    if (tipo === 'servico' && retencaoAutoAnalise?.itensMistosConflitantes) {
      toast({
        title: 'Emissão com Itens Mistos Bloqueada',
        description: retencaoAutoAnalise.mensagemConflitoMisto,
        variant: 'destructive',
      })
      return
    }

    setEmittingTipo(tipo)
    try {
      const bodyEnvio: any = {
        invoice_id: invoice.id,
        target_tipo: tipo,
      }

      if (tipo === 'servico' && tipoRetencaoManual !== '1') {
        const baseCalc =
          baseCalculoRetencaoManual > 0
            ? baseCalculoRetencaoManual
            : Number(invoice.valor_servicos || invoice.valor || 0)
        const aliq = aliquotaRetencaoManual > 0 ? aliquotaRetencaoManual : 2.0
        const valorRet = parseFloat(((baseCalc * aliq) / 100).toFixed(2))

        bodyEnvio.retencao_iss = {
          tipo_retencao_iss: tipoRetencaoManual,
          aliquota: aliq,
          base_calculo: baseCalc,
          valor_retido: valorRet,
        }
      }

      // Mesmo padrão de auth da rota de leitura de comprovante (ComprovanteBaixaSection):
      // "Bearer <token>" explícito — o token puro já fez o gate $apis.requireAuth()
      // rejeitar com 401 "requires valid record authorization token".
      const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
      const res = await pb.send('/backend/v1/fiscal/emit', {
        method: 'POST',
        headers: { Authorization: token },
        body: bodyEnvio,
      })

      if (res && res.ok) {
        const docName = tipo === 'produto' ? 'NF-e de Materiais' : 'NFS-e de Serviços'
        const avancoNotice = res.numeracao_avancada_info ? ` (${res.numeracao_avancada_info})` : ''
        toast({
          title: `${docName} emitida com sucesso!`,
          description: `Referência gerada: ${res.ref_gerada || res.numero_provedor}${avancoNotice}.`,
        })

        // Atualizar fatura recarregando do banco e chamando callback
        if (onInvoiceUpdated) {
          onInvoiceUpdated()
        }
        // Fechar diálogo para atualizar o estado da fatura na listagem
        onOpenChange(false)
      } else {
        throw new Error(res?.error || 'Erro no provedor fiscal ao emitir a nota.')
      }
    } catch (err: any) {
      const errDetail =
        err?.response?.data?.error ||
        err?.data?.error ||
        err?.response?.error ||
        err?.message ||
        'Falha ao emitir metade pendente junto ao Focus NFe.'
      toast({
        title: 'Falha na emissão fiscal',
        description: errDetail,
        variant: 'destructive',
      })
      if (onInvoiceUpdated) {
        onInvoiceUpdated()
      }
    } finally {
      setEmittingTipo(null)
    }
  }

  // Ação de Cancelamento Individual da linha
  const handleOpenCancel = (att: NoteAttempt) => {
    setCancelModalRef(att)
    setCancelReason('')
  }

  const handleConfirmCancel = async () => {
    if (!cancelModalRef) return
    if (cancelReason.trim().length < 15) {
      toast({
        title: 'Justificativa insuficiente',
        description: 'Informe no mínimo 15 caracteres (exigência fiscal).',
        variant: 'destructive',
      })
      return
    }

    setCanceling(true)
    try {
      const res = await pb.send(
        `/backend/v1/fiscal/nfe/${encodeURIComponent(cancelModalRef.ref)}/cancelar`,
        {
          method: 'DELETE',
          body: { justificativa: cancelReason.trim() },
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        },
      )

      if (res && res.ok) {
        toast({
          title: 'Cancelamento Processado!',
          description:
            res.message ||
            `A nota ${cancelModalRef.ref} foi cancelada. A nota parceira do par bipartido não foi afetada.`,
        })
        setCancelModalRef(null)
        if (onInvoiceUpdated) onInvoiceUpdated()
        onOpenChange(false)
      } else {
        throw new Error(res?.error || 'Erro no cancelamento da nota.')
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao cancelar',
        // v0.0.1006: o ClientResponseError do SDK traz o body em .response — antes o
        // toast mostrava erro genérico porque lia err?.data?.error (sempre vazio),
        // escondendo a recusa real da Focus/SEFAZ (ex.: 404 nota não encontrada).
        description:
          err?.response?.error ||
          err?.response?.data?.error ||
          err?.data?.error ||
          err?.message ||
          'Falha na comunicação com Focus NFe.',
        variant: 'destructive',
      })
    } finally {
      setCanceling(false)
    }
  }

  // Cancelamento consolidado da REC (mãe bipartida): cancela as notas vinculadas
  // no provedor (idempotente), inativa os recebíveis abertos e marca a REC como
  // 'Cancelada' — nada é apagado. Lógica toda no hook route_rec_cancelar.js.
  const handleConfirmRecCancel = async () => {
    if (!invoice) return
    if (recCancelReason.trim().length < 15) {
      toast({
        title: 'Justificativa insuficiente',
        description: 'Informe no mínimo 15 caracteres (exigência fiscal).',
        variant: 'destructive',
      })
      return
    }

    setRecCanceling(true)
    try {
      // Defeito B (v0.0.1247): pb.send injeta o token PURO (sem "Bearer ") no header
      // Authorization e o gate $apis.requireAuth do backend exige "Bearer <token>" —
      // a chamada morria com 401 ANTES de chegar à rota. authedSend é o helper padrão
      // do projeto para rotas /backend/v1/* protegidas por requireAuth.
      const res = await authedSend(
        `/backend/v1/faturas/${encodeURIComponent(invoice.id)}/cancelar-rec`,
        {
          method: 'POST',
          body: { justificativa: recCancelReason.trim() },
        },
      )

      if (res && res.ok) {
        toast({
          title: 'REC cancelada!',
          description:
            res.message ||
            'Notas vinculadas canceladas no provedor e recebíveis abertos inativados. Nada foi apagado.',
        })
        setRecCancelModalOpen(false)
        if (onInvoiceUpdated) onInvoiceUpdated()
        onOpenChange(false)
      } else {
        throw new Error(res?.error || 'Erro no cancelamento consolidado da REC.')
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao cancelar a REC',
        description:
          err?.response?.error ||
          err?.response?.data?.error ||
          err?.data?.error ||
          err?.message ||
          'Falha na comunicação com o servidor fiscal.',
        variant: 'destructive',
      })
    } finally {
      setRecCanceling(false)
    }
  }

  // Ação de Reenvio do PDF por E-mail (Item 3)
  const handleOpenResendEmail = (att: NoteAttempt) => {
    // Coleta todos os e-mails configurados no cadastro do cliente (até 5 campos)
    const cli = invoice?.expand?.cliente
    const candidateEmails: string[] = []

    const addIfValid = (val?: string) => {
      if (!val) return
      const trimmed = val.trim()
      if (trimmed && trimmed.includes('@') && !candidateEmails.includes(trimmed)) {
        candidateEmails.push(trimmed)
      }
    }

    // Ordem de preferência: nota_email principal, nota_email_2..5, seguidos de email comercial
    addIfValid(cli?.nota_email)
    addIfValid(cli?.nota_email_2)
    addIfValid(cli?.nota_email_3)
    addIfValid(cli?.nota_email_4)
    addIfValid(cli?.nota_email_5)
    addIfValid(cli?.email)
    addIfValid(cli?.email_xml)
    addIfValid(cli?.email_financeiro)

    // Pré-preenche no campo editável separado por vírgula para fácil visualização/edição/remoção
    setCustomEmail(candidateEmails.join(', '))
    setEmailModalRef(att)
  }

  const handleConfirmResendEmail = async () => {
    if (!emailModalRef) return

    // Validar se há ao menos um e-mail com formato válido informado
    const rawParts = customEmail
      .split(/[,;\n]+/)
      .map((p) => p.trim())
      .filter(Boolean)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const invalidList = rawParts.filter((p) => !emailRegex.test(p))

    if (rawParts.length === 0) {
      toast({
        title: 'E-mail obrigatório',
        description: 'Informe ao menos um endereço de e-mail de destinatário para reenviar a nota.',
        variant: 'destructive',
      })
      return
    }

    if (invalidList.length > 0) {
      toast({
        title: 'E-mail(s) com formato inválido',
        description: `O(s) endereço(s) "${invalidList.join(', ')}" não possuem formato de e-mail válido. Corrija antes de enviar.`,
        variant: 'destructive',
      })
      return
    }

    const payloadTarget = rawParts.join(', ')

    setResendingRef(emailModalRef.ref)
    try {
      const res = await pb.send(
        `/backend/v1/fiscal/nfe/${encodeURIComponent(emailModalRef.ref)}/reenviar-email`,
        {
          method: 'POST',
          body: {
            target_email: payloadTarget,
            email: payloadTarget,
          },
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        },
      )

      if (res && res.ok) {
        const destMsg =
          res.destinatarios && Array.isArray(res.destinatarios)
            ? res.destinatarios.join(', ')
            : payloadTarget

        toast({
          title: 'E-mail(s) enviado(s) com sucesso!',
          description: `PDF da nota reenviado para [${destMsg}] via servidor SMTP configurado.`,
        })
        setEmailModalRef(null)
      } else {
        throw new Error(res?.error || 'Erro ao enviar e-mail.')
      }
    } catch (err: any) {
      toast({
        title: 'Falha no envio de e-mail',
        description:
          err?.data?.error ||
          err?.message ||
          'Verifique as configurações SMTP em Configurações > E-mail.',
        variant: 'destructive',
      })
    } finally {
      setResendingRef(null)
    }
  }

  const backendBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-teal-700" />
              <DialogTitle className="text-lg font-bold text-slate-900">
                Notas Fiscais da Fatura {invoice?.numero || ''}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Histórico completo de emissões, autorizações e rejeições na Focus NFe vinculadas a
              esta fatura.
            </DialogDescription>
            {invoice?.observacoes && (
              <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex items-start gap-2">
                <FileText className="h-3.5 w-3.5 text-teal-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <span className="font-semibold text-slate-800 text-[11px] block">
                    Observações da REC:
                  </span>
                  <p className="text-[11px] text-slate-600 whitespace-pre-wrap leading-relaxed">
                    {invoice.observacoes}
                  </p>
                </div>
              </div>
            )}
          </DialogHeader>

          {/* Banner de Falha na Emissão Fiscal Gravada */}
          {(() => {
            if (!invoice || !Array.isArray(invoice.historico_status)) return null

            // REGRA: Se a nota já está autorizada (status_produto='Autorizada' ou numero_nfe_oficial),
            // erros antigos do histórico não devem ser exibidos como falha ativa.
            const jaAutorizada =
              isStatusAutorizada(invoice.status_produto) ||
              isStatusAutorizada(invoice.status_servico) ||
              numeroSemEvidenciaErro(
                invoice.numero_nfe_oficial || invoice.numero_nfe,
                invoice.status_produto,
                invoice.historico_status,
              ) ||
              Boolean(invoice.numero_rps) ||
              Boolean(invoice.numero_nfse)

            if (jaAutorizada && invoice.status !== 'Rascunho') {
              return null
            }

            const falhaEvent = invoice.historico_status.find(
              (h: any) =>
                h?.tem_erro === true ||
                (typeof h?.motivo === 'string' && h.motivo.includes('Falha na Emissão')),
            )
            if (!falhaEvent) return null

            const rawMotivo = String(falhaEvent.motivo || '')
            // Limpando o prefixo entre colchetes do motivo (ex: "[Falha na Emissão - X] mensagem" -> "mensagem")
            const msgLimpa =
              rawMotivo.replace(/^\[Falha na Emissão\s*-\s*[^\]]+\]\s*/i, '').trim() || rawMotivo
            const etapa =
              falhaEvent.etapa_falha ||
              (() => {
                const match = rawMotivo.match(/^\[Falha na Emissão\s*-\s*([^\]]+)\]/i)
                return match ? match[1].trim() : 'Geral'
              })()

            return (
              <div className="space-y-2">
                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-lg text-rose-950 text-xs space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-rose-900">
                      <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                      <span>Falha na emissão fiscal ({etapa}):</span>
                    </div>
                    {!jaAutorizada && (
                      <Button
                        size="sm"
                        disabled={Boolean(emittingTipo)}
                        onClick={() =>
                          handleEmitPendingHalf(
                            invoice.tipo === 'produto'
                              ? 'produto'
                              : invoice.tipo === 'servico'
                                ? 'servico'
                                : 'servico',
                          )
                        }
                        className="h-7 px-3 text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white shadow-xs"
                        title="Tentar emitir novamente no ambiente da Focus NFe"
                      >
                        {emittingTipo ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                        ) : (
                          <RefreshCw className="h-3 w-3 mr-1.5" />
                        )}
                        Tentar novamente
                      </Button>
                    )}
                  </div>
                  <div className="pl-6">
                    <SefazStatusDisplay
                      codigo={(falhaEvent as any).codigo_erro_sefaz || (falhaEvent as any).codigo}
                      mensagem={msgLimpa}
                      showTitle={false}
                      isAutorizada={jaAutorizada}
                    />
                  </div>
                  {falhaEvent.data && (
                    <div className="text-[10px] text-rose-600 pl-6 pt-0.5">
                      Data do erro: {new Date(falhaEvent.data).toLocaleString('pt-BR')}
                    </div>
                  )}
                </div>
              </div>
            )
          })()}

          {/* Aviso de Numeração Avançada / RPS e Número Oficial Utilizados */}
          {(invoice?.numeracao_avancada_info ||
            invoice?.numero_rps ||
            invoice?.numero_nfe_oficial) && (
            <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-lg text-blue-950 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-blue-900">
                  <Hash className="h-4 w-4 text-blue-700 shrink-0" />
                  <span>Numeração Fiscal Utilizada</span>
                </div>
                {invoice?.numeracao_avancada_info && (
                  <Badge className="bg-blue-200/80 text-blue-900 border-blue-300 text-[10px] py-0 px-1.5 font-semibold">
                    Avanço Automático Ativo
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                {invoice?.numero_rps && (
                  <div className="bg-white/80 border border-blue-100 rounded px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-600 font-medium">NFS-e (RPS Oficial):</span>
                    <span className="font-mono font-bold text-blue-950">
                      RPS nº {invoice.numero_rps} (Série {invoice.serie_rps || '1'})
                    </span>
                  </div>
                )}
                {invoice?.numero_nfe_oficial && (
                  <div className="bg-white/80 border border-blue-100 rounded px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-600 font-medium">NF-e (Materiais Oficial):</span>
                    <span className="font-mono font-bold text-amber-950">
                      NF-e nº {invoice.numero_nfe_oficial} (Série {invoice.serie_nfe_oficial || '1'}
                      )
                    </span>
                  </div>
                )}
              </div>

              {invoice?.numeracao_avancada_info && (
                <div className="text-[11px] text-blue-800 bg-white/60 rounded p-2 border border-blue-100 mt-1 flex items-start gap-1.5">
                  <Info className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <p className="leading-snug">{invoice.numeracao_avancada_info}</p>
                </div>
              )}
            </div>
          )}

          {/* Indicador de Integração Automática com o Financeiro */}
          {invoice?.lancamento_financeiro_auto && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-950 text-xs space-y-1 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold flex items-center gap-1.5 text-emerald-900">
                  <span>Financeiro: lançado automaticamente</span>
                  <Badge className="bg-emerald-200 text-emerald-900 border-emerald-300 text-[10px] py-0 px-1 font-semibold">
                    Ativo
                  </Badge>
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed mt-0.5">
                  {invoice.financeiro_status_detalhe ||
                    'Lançamento financeiro gerado automaticamente pelo provedor na autorização da nota fiscal.'}
                </p>
              </div>
            </div>
          )}

          {/* Aviso sobre regras de cancelamento */}
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-amber-950">
              <Info className="h-4 w-4 text-amber-700 shrink-0" />
              <span>Avisos de Prazo Legal e Integridade do Par Bipartido:</span>
            </div>
            <ul className="list-disc list-inside text-[11px] text-amber-900 space-y-0.5">
              <li>
                <strong>NFS-e SP (Serviços):</strong> cancelamento espontâneo eletrônico permitido{' '}
                <strong>até o 10º dia do mês seguinte</strong> à data de emissão.
              </li>
              <li>
                <strong>NF-e (Materiais):</strong> prazo legal padrão da SEFAZ de{' '}
                <strong>24 horas</strong> a contar da autorização.
              </li>
              <li>
                <strong>Cancelamento independente:</strong> cancelar uma linha{' '}
                <strong>NUNCA afeta a nota parceira</strong> do par bipartido.
              </li>
            </ul>
          </div>

          {/* Card de Ordem Pública de Emissão da Fatura Bipartida (Materiais 1º, Serviços 2º) */}
          {(() => {
            if (!invoice) return null
            const isSplit =
              invoice.nota_divisao === 'mae' ||
              (invoice.numero_provedor && invoice.numero_provedor.includes(';')) ||
              (Boolean(invoice.valor_produtos && invoice.valor_produtos > 0) &&
                Boolean(invoice.valor_servicos && invoice.valor_servicos > 0))

            if (!isSplit) return null

            // Considera autorizada pela Focus NFe (attempts) OU pelo registro salvo no banco (status_produto / numero_nfe_oficial / filhas)
            const hasAutPrdFromAttempts = deduplicatedAttempts.some(
              (a) => a.tipo === 'produto' && a.isAutorizada,
            )
            const hasAutSrvFromAttempts = deduplicatedAttempts.some(
              (a) => a.tipo === 'servico' && a.isAutorizada,
            )
            const isProdStatusAutorizada = (st?: string) =>
              st === 'Autorizada' || st === 'autorizada'

            const hasAutPrdFromRecord =
              isProdStatusAutorizada(invoice.status_produto) ||
              numeroSemEvidenciaErro(
                invoice.numero_nfe_oficial || invoice.numero_nfe,
                invoice.status_produto,
                invoice.historico_status,
              ) ||
              childrenInvoices.some(
                (ch) =>
                  (ch.nota_divisao === 'desdobrada_produto' || ch.tipo === 'produto') &&
                  (isProdStatusAutorizada(ch.status_produto) ||
                    numeroSemEvidenciaErro(
                      ch.numero_nfe_oficial || ch.numero_nfe,
                      ch.status_produto,
                      ch.historico_status,
                    )),
              )
            const hasAutPrd = hasAutPrdFromAttempts || hasAutPrdFromRecord

            const isServStatusAutorizada = (st?: string) =>
              st === 'Autorizada' || st === 'autorizada'

            // v0.0.1128: RPS número NÃO prova autorização — a filha REC-161-SRV tinha
            // numero_rps=1692 com status_servico='Erro' (rejeição SEFAZ [E0014]) e o
            // selo "Autorizada" aparecia como falso positivo. Autorizada só SEM
            // evidência de erro (status ou última entrada do historico_status).
            const srvComEvidenciaErro = (ch?: InvoiceModel | null) => {
              if (!ch) return false
              if (
                String(ch.status_servico || '')
                  .toLowerCase()
                  .indexOf('erro') >= 0
              )
                return true
              return (
                Array.isArray(ch.historico_status) &&
                (() => {
                  for (let h = ch.historico_status.length - 1; h >= 0; h--) {
                    const e: any = ch.historico_status[h]
                    const novo = String(e?.novo_status || '').toLowerCase()
                    const motivo = String(e?.motivo || '').toLowerCase()
                    if (!novo && !motivo) continue
                    return (
                      novo.indexOf('erro') >= 0 ||
                      novo.indexOf('rejeitad') >= 0 ||
                      motivo.indexOf('erro_autorizacao') >= 0 ||
                      motivo.indexOf('rejei') >= 0
                    )
                  }
                  return false
                })()
              )
            }
            const filhaSrvRejeitada = childrenInvoices.find(
              (ch) =>
                ch.nota_divisao === 'desdobrada_servico' &&
                srvComEvidenciaErro(ch) &&
                String(ch.status_servico || '').toLowerCase() !== 'cancelada' &&
                String(ch.status || '').toLowerCase() !== 'cancelada',
            )
            const hasAutSrvFromRecord =
              isServStatusAutorizada(invoice.status_servico) ||
              (!filhaSrvRejeitada &&
                ((Boolean(invoice.numero_rps && String(invoice.numero_rps).trim() !== '') &&
                  !srvComEvidenciaErro(invoice)) ||
                  Boolean(invoice.numero_nfse && String(invoice.numero_nfse).trim() !== '') ||
                  childrenInvoices.some(
                    (ch) =>
                      (ch.nota_divisao === 'desdobrada_servico' || ch.tipo === 'servico') &&
                      !srvComEvidenciaErro(ch) &&
                      (isServStatusAutorizada(ch.status_servico) ||
                        Boolean(ch.numero_rps) ||
                        Boolean(ch.numero_nfse)),
                  )))
            const hasAutSrv = hasAutSrvFromAttempts || hasAutSrvFromRecord
            const srvRejeitadaInfo = filhaSrvRejeitada
              ? (() => {
                  let erro = ''
                  if (Array.isArray(filhaSrvRejeitada.historico_status)) {
                    for (let h = filhaSrvRejeitada.historico_status.length - 1; h >= 0; h--) {
                      const e: any = filhaSrvRejeitada.historico_status[h]
                      const m = String(e?.motivo || '').trim()
                      if (m) {
                        erro = m
                        break
                      }
                    }
                  }
                  return {
                    numero: filhaSrvRejeitada.numero || 'desdobrada_servico',
                    ref: String(filhaSrvRejeitada.numero_provedor || '').trim(),
                    erro,
                  }
                })()
              : null

            const prdPending = (invoice.valor_produtos || 0) > 0 && !hasAutPrd
            const srvPending = (invoice.valor_servicos || 0) > 0 && !hasAutSrv

            return (
              <div className="p-3.5 bg-gradient-to-r from-slate-50 via-teal-50/40 to-slate-50 border border-teal-200 rounded-lg text-slate-900 space-y-3 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-teal-100 pb-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                    <Layers className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>Ordem Fiscal de Emissão Bipartida</span>
                    <Badge className="bg-teal-100 text-teal-900 border-teal-300 text-[10px] py-0 px-1.5 font-semibold">
                      Regra de Ordem Pública
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    1º Materiais (NF-e) &rarr; 2º Serviços (NFS-e)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {/* Bloco 1: Materiais */}
                  <div
                    className={`p-2.5 rounded-md border text-xs flex flex-col justify-between gap-2 ${
                      hasAutPrd
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50/80 border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-200 text-amber-900 text-[10px] font-bold">
                            1º
                          </span>
                          NF-e (Materiais)
                        </span>
                        <Badge
                          className={`text-[10px] py-0 px-1 font-semibold ${
                            hasAutPrd
                              ? 'bg-emerald-200 text-emerald-900 border-emerald-300'
                              : 'bg-amber-200 text-amber-900 border-amber-300'
                          }`}
                        >
                          {hasAutPrd ? 'Autorizada' : 'Pendente de Emissão'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        Valor: <strong>R$ {(invoice.valor_produtos || 0).toFixed(2)}</strong>. Deve
                        ser emitida e autorizada primeiro pela SEFAZ antes do serviço.
                      </p>
                    </div>

                    <div className="pt-1 flex items-center justify-end">
                      {hasAutPrd ? (
                        <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          NF-e Autorizada
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          disabled={Boolean(emittingTipo)}
                          onClick={() => handleEmitPendingHalf('produto')}
                          className="bg-amber-600 hover:bg-amber-700 text-white font-bold h-7 px-2.5 text-xs shadow-xs"
                        >
                          {emittingTipo === 'produto' ? (
                            <>
                              <Loader2 className="h-3 w-3 animate-spin mr-1" />
                              Emitindo...
                            </>
                          ) : (
                            <>
                              <FileText className="h-3 w-3 mr-1" />
                              Emitir NF-e (1º Passo)
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Bloco 2: Serviços */}
                  <div
                    className={`p-2.5 rounded-md border text-xs flex flex-col justify-between gap-2 ${
                      hasAutSrv
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                        : hasAutPrd
                          ? 'bg-blue-50/80 border-blue-200 text-blue-950'
                          : 'bg-slate-100/80 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-200 text-blue-900 text-[10px] font-bold">
                            2º
                          </span>
                          NFS-e (Serviços)
                        </span>
                        <Badge
                          className={`text-[10px] py-0 px-1 font-semibold ${
                            hasAutSrv
                              ? 'bg-emerald-200 text-emerald-900 border-emerald-300'
                              : hasAutPrd
                                ? 'bg-blue-200 text-blue-900 border-blue-300'
                                : 'bg-slate-200 text-slate-700 border-slate-300'
                          }`}
                        >
                          {hasAutSrv
                            ? 'Autorizada'
                            : hasAutPrd
                              ? 'Pronta para Emissão'
                              : 'Aguardando NF-e'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        Valor: <strong>R$ {(invoice.valor_servicos || 0).toFixed(2)}</strong>.
                        {!hasAutPrd && (
                          <span className="block text-amber-800 font-medium mt-0.5">
                            Bloqueada: a nota de materiais deve ser autorizada primeiro.
                          </span>
                        )}
                        {hasAutPrd && !hasAutSrv && (
                          <span className="block text-blue-800 font-medium mt-0.5">
                            Liberada: NF-e de materiais autorizada. Pode transmitir.
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="pt-1 flex flex-col items-end gap-2">
                      {!hasAutSrv && hasAutPrd && (
                        <div className="w-full bg-slate-50 border border-slate-200 rounded p-2 text-left space-y-1.5 mt-1">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Retenção de ISS:
                              </span>
                              <Badge
                                variant="outline"
                                className={
                                  tipoRetencaoManual === '2'
                                    ? 'bg-amber-100 text-amber-900 border-amber-300 text-[10px] font-bold'
                                    : 'bg-emerald-100 text-emerald-900 border-emerald-300 text-[10px] font-bold'
                                }
                              >
                                {tipoRetencaoManual === '2'
                                  ? `ISS retido pelo tomador — alíquota efetiva ${aliquotaRetencaoManual.toFixed(2)}%`
                                  : 'Não retida'}
                              </Badge>
                            </div>
                            <select
                              value={tipoRetencaoManual}
                              onChange={(e) => setTipoRetencaoManual(e.target.value as any)}
                              className="text-[11px] h-6 px-1 border border-slate-300 rounded bg-white"
                            >
                              <option value="1">1 - Não Retido (Pelo Prestador)</option>
                              <option value="2">2 - Retido pelo Tomador</option>
                              <option value="3">3 - Retido pelo Intermediário</option>
                            </select>
                          </div>
                          {retencaoAutoAnalise?.motivo && (
                            <p className="text-[10px] text-muted-foreground leading-tight">
                              {retencaoAutoAnalise.motivo}
                            </p>
                          )}
                          {retencaoAutoAnalise?.itensMistosConflitantes && (
                            <p className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded p-1">
                              {retencaoAutoAnalise.mensagemConflitoMisto}
                            </p>
                          )}
                          {tipoRetencaoManual !== '1' && (
                            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200">
                              <div>
                                <label className="text-[10px] text-slate-500 block">
                                  Alíquota (%)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={aliquotaRetencaoManual}
                                  onChange={(e) =>
                                    setAliquotaRetencaoManual(parseFloat(e.target.value) || 0)
                                  }
                                  className="w-full text-[11px] h-6 px-1 border border-slate-300 rounded bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-500 block">
                                  Base Cálculo (R$)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={baseCalculoRetencaoManual}
                                  onChange={(e) =>
                                    setBaseCalculoRetencaoManual(parseFloat(e.target.value) || 0)
                                  }
                                  className="w-full text-[11px] h-6 px-1 border border-slate-300 rounded bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-500 block">
                                  Valor Retido (R$)
                                </label>
                                <div className="text-[11px] h-6 px-1 font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded flex items-center">
                                  R${' '}
                                  {(
                                    ((baseCalculoRetencaoManual || 0) *
                                      (aliquotaRetencaoManual || 0)) /
                                    100
                                  ).toFixed(2)}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {hasAutSrv ? (
                        <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          NFS-e Autorizada
                        </span>
                      ) : srvRejeitadaInfo ? (
                        // v0.0.1128: estado REAL da filha rejeitada — antes entrava no
                        // botão azul como "Pronta para Emissão" escondendo a rejeição.
                        <div className="w-full bg-rose-50 border border-rose-300 rounded p-2 text-left space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                            <span className="text-[11px] font-bold text-rose-800">
                              NFS-e de Serviços Rejeitada na SEFAZ/Prefeitura
                            </span>
                          </div>
                          <p className="text-[10px] text-rose-700 leading-tight">
                            Fatura-filha {srvRejeitadaInfo.numero}
                            {srvRejeitadaInfo.ref
                              ? ` · ref ${srvRejeitadaInfo.ref} (RPS rejeitado, será descartado na reemissão)`
                              : ''}
                            {srvRejeitadaInfo.erro ? ` — ${srvRejeitadaInfo.erro}` : ''}
                          </p>
                          <p className="text-[10px] text-rose-600 leading-tight">
                            Clique em "Reemitir NFS-e (2º Passo)" para transmitir novamente com nova
                            numeração.
                          </p>
                        </div>
                      ) : (
                        (() => {
                          const isSrvProcessandoModal =
                            invoice.status_servico === 'processando_autorizacao' ||
                            (Array.isArray(invoice.historico_status) &&
                              invoice.historico_status.length > 0 &&
                              (invoice.historico_status[0] as any)?.situacao_provedor ===
                                'processando_autorizacao')

                          return (
                            <Button
                              size="sm"
                              disabled={
                                !hasAutPrd || Boolean(emittingTipo) || isSrvProcessandoModal
                              }
                              onClick={() => handleEmitPendingHalf('servico')}
                              className={`font-bold h-7 px-2.5 text-xs shadow-xs ${
                                isSrvProcessandoModal
                                  ? 'bg-sky-200 text-sky-800 border-sky-300 cursor-not-allowed'
                                  : hasAutPrd
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                              }`}
                              title={
                                isSrvProcessandoModal
                                  ? 'A NFS-e está sendo processada na SEFAZ/Prefeitura. Aguarde autorização.'
                                  : hasAutPrd
                                    ? 'Emitir NFS-e de Serviços'
                                    : 'A nota de materiais deve ser emitida primeiro'
                              }
                            >
                              {emittingTipo === 'servico' ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                  Emitindo...
                                </>
                              ) : isSrvProcessandoModal ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin mr-1 text-sky-700" />
                                  Aguardando autorização...
                                </>
                              ) : srvRejeitadaInfo ? (
                                <>
                                  <RotateCcw className="h-3 w-3 mr-1" />
                                  Reemitir NFS-e (2º Passo)
                                </>
                              ) : (
                                <>
                                  <FileText className="h-3 w-3 mr-1" />
                                  Emitir NFS-e (2º Passo)
                                </>
                              )}
                            </Button>
                          )
                        })()
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Listagem de Tentativas */}
          <div className="space-y-3 py-2">
            {loading && deduplicatedAttempts.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
                <span className="text-xs">Consultando situação na Focus NFe em tempo real...</span>
              </div>
            ) : deduplicatedAttempts.length === 0 ? (
              <div className="py-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg text-slate-500 text-xs">
                Nenhuma referência ou tentativa de emissão registrada para esta fatura.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3">Tipo</th>
                        <th className="py-2.5 px-3">Nº / Referência</th>
                        <th className="py-2.5 px-3">Status Real</th>
                        <th className="py-2.5 px-3">Data Tentativa</th>
                        <th className="py-2.5 px-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deduplicatedAttempts.map((att, idx) => {
                        const danfeUrl = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(att.ref)}/danfe`
                        const xmlUrl = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(att.ref)}/xml`
                        return (
                          <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-3">
                              <Badge
                                variant="outline"
                                className={`text-[11px] font-bold ${
                                  att.tipo === 'produto'
                                    ? 'border-amber-400 text-amber-900 bg-amber-50'
                                    : 'border-blue-400 text-blue-900 bg-blue-50'
                                }`}
                              >
                                {att.tipoLabel}
                              </Badge>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-mono font-bold text-slate-900">
                                {att.numeroNota ? `Nº ${att.numeroNota}` : 'Sem nº emitido'}
                              </div>
                              <div
                                className="font-mono text-[10px] text-slate-400 truncate max-w-[200px]"
                                title={att.ref}
                              >
                                Ref: {att.ref}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div>
                                <Badge
                                  className={`text-[10px] font-semibold ${
                                    att.statusColor === 'emerald'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : att.statusColor === 'rose'
                                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                                        : att.statusColor === 'amber'
                                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                                          : 'bg-slate-100 text-slate-700 border-slate-300'
                                  }`}
                                >
                                  {att.statusLabel}
                                </Badge>
                                {att.isRejeitada && att.mensagemErro && (
                                  <div className="text-[10px] text-rose-700 font-medium mt-1 max-w-[240px] leading-tight">
                                    {att.mensagemErro}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-slate-500 text-[11px]">
                              {att.dataTentativa ? (
                                <div className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3 text-slate-400" />
                                  <span>{new Date(att.dataTentativa).toLocaleString('pt-BR')}</span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                {/* Botão Reemitir se Rejeitada ou Não Autorizada */}
                                {!att.isAutorizada &&
                                  !att.isCancelada &&
                                  (() => {
                                    const isSrv = att.tipo === 'servico'
                                    const isSplitInvoice =
                                      invoice.nota_divisao === 'mae' ||
                                      (invoice.numero_provedor &&
                                        invoice.numero_provedor.includes(';')) ||
                                      (Boolean(
                                        invoice.valor_produtos && invoice.valor_produtos > 0,
                                      ) &&
                                        Boolean(
                                          invoice.valor_servicos && invoice.valor_servicos > 0,
                                        ))
                                    const hasAutPrd =
                                      deduplicatedAttempts.some(
                                        (a) => a.tipo === 'produto' && a.isAutorizada,
                                      ) ||
                                      isStatusAutorizada(invoice.status_produto) ||
                                      numeroSemEvidenciaErro(
                                        invoice.numero_nfe_oficial || invoice.numero_nfe,
                                        invoice.status_produto,
                                        invoice.historico_status,
                                      ) ||
                                      childrenInvoices.some(
                                        (ch) =>
                                          (ch.nota_divisao === 'desdobrada_produto' ||
                                            ch.tipo === 'produto') &&
                                          (isStatusAutorizada(ch.status_produto) ||
                                            numeroSemEvidenciaErro(
                                              ch.numero_nfe_oficial || ch.numero_nfe,
                                              ch.status_produto,
                                              ch.historico_status,
                                            )),
                                      )
                                    const blockedByOrder = isSrv && isSplitInvoice && !hasAutPrd

                                    return (
                                      <Button
                                        size="sm"
                                        disabled={blockedByOrder || Boolean(emittingTipo)}
                                        onClick={() =>
                                          handleEmitPendingHalf(
                                            att.tipo === 'servico' ? 'servico' : 'produto',
                                          )
                                        }
                                        className={`h-7 px-2 text-[11px] font-bold text-white shadow-2xs ${
                                          blockedByOrder
                                            ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                                            : att.tipo === 'produto'
                                              ? 'bg-amber-600 hover:bg-amber-700'
                                              : 'bg-blue-600 hover:bg-blue-700'
                                        }`}
                                        title={
                                          blockedByOrder
                                            ? 'A nota de materiais deve ser emitida primeiro'
                                            : `Emitir ${att.tipoLabel}`
                                        }
                                      >
                                        {emittingTipo ===
                                        (att.tipo === 'servico' ? 'servico' : 'produto') ? (
                                          <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                        ) : (
                                          <RefreshCw className="h-3 w-3 mr-1" />
                                        )}
                                        <span>
                                          {blockedByOrder
                                            ? 'Aguardando NF-e'
                                            : `Emitir ${att.tipo === 'servico' ? 'NFS-e' : 'NF-e'}`}
                                        </span>
                                      </Button>
                                    )
                                  })()}

                                {/* Botão Abrir PDF */}
                                <a
                                  href={danfeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors shadow-2xs"
                                  title="Abrir PDF oficial / DANFE via proxy"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>PDF</span>
                                </a>

                                {/* Botão Carta de Isenção (para NFS-e de Órgão Público sem Retenção) */}
                                {att.tipo === 'servico' && isCartaIsencaoApplicable(invoice) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={handleDownloadCarta}
                                    disabled={generatingCarta}
                                    className="h-7 px-2 text-[11px] font-bold border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 shadow-2xs"
                                    title="Gerar/Baixar Carta de Isenção (Declaração de Não Retenção de 11% - Simples Nacional Anexo III)"
                                  >
                                    {generatingCarta ? (
                                      <Loader2 className="h-3 w-3 animate-spin mr-1 text-amber-700" />
                                    ) : (
                                      <Download className="h-3 w-3 mr-1 text-amber-700" />
                                    )}
                                    <span>Carta de Isenção</span>
                                  </Button>
                                )}

                                {/* Botão XML (quando disponível) */}
                                {att.isAutorizada && (
                                  <a
                                    href={xmlUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 h-7 px-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 transition-colors"
                                    title="Baixar XML oficial"
                                  >
                                    <FileCode2 className="h-3 w-3 text-slate-600" />
                                    <span>XML</span>
                                  </a>
                                )}

                                {/* Botão Reenviar PDF ao Cliente (Item 3) */}
                                {att.isAutorizada && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenResendEmail(att)}
                                    className="h-7 px-2 text-[11px] font-semibold border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100"
                                    title="Reenviar PDF ao cliente via SMTP próprio"
                                  >
                                    <Mail className="h-3 w-3 mr-1 text-teal-600" />
                                    <span>Reenviar PDF</span>
                                  </Button>
                                )}

                                {/* Botão Cancelar Linha (v0.0.1005: também para notas
                                    resgatadas por migration com chave de 44 dígitos) */}
                                {att.isCancelavel && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenCancel(att)}
                                    className="h-7 px-2 text-[11px] font-semibold border-rose-300 text-rose-800 bg-rose-50 hover:bg-rose-100"
                                    title="Cancelar esta nota no provedor fiscal"
                                  >
                                    <Ban className="h-3 w-3 mr-1 text-rose-600" />
                                    <span>Cancelar</span>
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 text-slate-400" />
              <span>Total de notas mapeadas: {deduplicatedAttempts.length}</span>
            </div>
            <div className="flex items-center gap-2">
              {(isFaturaMaeRec || recTemErroOuRejeicao) && !recJaCancelada && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRecCancelReason('')
                    setRecCancelModalOpen(true)
                  }}
                  className="h-8 px-2.5 text-xs font-semibold border-rose-300 text-rose-800 bg-rose-50 hover:bg-rose-100"
                  title="Cancelar a REC inteira: notas vinculadas no provedor fiscal + recebíveis abertos inativados (nada é apagado)"
                >
                  <Ban className="h-3.5 w-3.5 mr-1 text-rose-600" />
                  <span>Cancelar REC</span>
                </Button>
              )}
              {isCartaIsencaoApplicable(invoice) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadCarta}
                  disabled={generatingCarta}
                  className="h-8 px-2.5 text-xs font-semibold border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
                  title="Baixar Carta de Isenção da Fatura"
                >
                  {generatingCarta ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1 text-amber-700" />
                  ) : (
                    <Download className="h-3.5 w-3.5 mr-1 text-amber-700" />
                  )}
                  <span>Carta de Isenção</span>
                </Button>
              )}
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação de Cancelamento Individual */}
      <Dialog
        open={Boolean(cancelModalRef)}
        onOpenChange={(open) => !open && setCancelModalRef(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <Ban className="h-5 w-5 text-rose-600" />
              Cancelar {cancelModalRef?.tipoLabel} ({cancelModalRef?.ref})
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O cancelamento desta nota <strong>NÃO</strong> afetará a outra nota parceira da
              fatura. A Focus NFe transmitirá a solicitação à Prefeitura/SEFAZ.
              {cancelModalRef?.numeroNota ? ` Nota nº ${cancelModalRef.numeroNota}.` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-900 text-[11px]">
              ⚠️ Certifique-se de que a nota ainda está no prazo legal de cancelamento (até o 10º
              dia do mês seguinte para NFS-e SP ou 24h para NF-e).
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Justificativa do cancelamento (mínimo 15 caracteres) *
              </label>
              <Input
                placeholder="Ex: Cancelamento solicitado pelo tomador devido a ajuste contratual"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="h-9 text-xs"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Mínimo de 15 caracteres exigido pelo fisco</span>
                <span
                  className={
                    cancelReason.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {cancelReason.length}/15+
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={canceling} onClick={() => setCancelModalRef(null)}>
              Voltar
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              disabled={canceling || cancelReason.trim().length < 15}
              onClick={handleConfirmCancel}
            >
              {canceling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Cancelando...
                </>
              ) : (
                'Confirmar Cancelamento'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação do Cancelamento Consolidado da REC (v0.0.1132) */}
      <Dialog
        open={recCancelModalOpen && Boolean(invoice)}
        onOpenChange={(open) => !open && setRecCancelModalOpen(false)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <Ban className="h-5 w-5 text-rose-600" />
              Cancelar REC {invoice?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cancelamento consolidado no nível da fatura: as notas vinculadas (NF-e e/ou NFS-e, da
              REC e de suas filhas) serão canceladas na Focus NFe e os recebíveis abertos serão
              inativados.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-900 text-[11px] space-y-1">
              <p className="font-bold">O que acontecerá:</p>
              <ul className="list-disc list-inside space-y-0.5">
                <li>
                  Notas vinculadas canceladas no provedor fiscal (idempotente — já canceladas são
                  puladas);
                </li>
                <li>
                  Recebíveis/parcelas abertos da REC ficam INATIVOS (status "Cancelada") — sem
                  cobrança duplicada;
                </li>
                <li>A REC e suas filhas ficam com status "Cancelada" na listagem;</li>
                <li>
                  <strong>NADA é apagado</strong> — todo o histórico é preservado.
                </li>
              </ul>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Justificativa do cancelamento (mínimo 15 caracteres) *
              </label>
              <Input
                placeholder="Ex: Cancelamento solicitado pelo tomador devido a ajuste contratual"
                value={recCancelReason}
                onChange={(e) => setRecCancelReason(e.target.value)}
                className="h-9 text-xs"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Mínimo de 15 caracteres exigido pelo fisco</span>
                <span
                  className={
                    recCancelReason.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {recCancelReason.length}/15+
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              disabled={recCanceling}
              onClick={() => setRecCancelModalOpen(false)}
            >
              Voltar
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              disabled={recCanceling || recCancelReason.trim().length < 15}
              onClick={handleConfirmRecCancel}
            >
              {recCanceling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Cancelando REC...
                </>
              ) : (
                'Confirmar Cancelamento da REC'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Reenvio do PDF por E-mail (Item 3) */}
      <Dialog
        open={Boolean(emailModalRef)}
        onOpenChange={(open) => !open && setEmailModalRef(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-teal-800">
              <Mail className="h-5 w-5 text-teal-600" />
              Reenviar PDF da Nota ao Cliente
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O PDF oficial da nota fiscal será enviado através do servidor SMTP próprio da empresa
              (Google Workspace configurado em Configurações &gt; E-mail).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-teal-50 border border-teal-200 rounded text-teal-900 text-[11px] space-y-1">
              <p>
                <strong>Nota:</strong> {emailModalRef?.tipoLabel}{' '}
                {emailModalRef?.numeroNota
                  ? `nº ${emailModalRef.numeroNota}`
                  : `ref. ${emailModalRef?.ref}`}
              </p>
              <p className="text-slate-600">
                O cliente receberá um e-mail com a identificação corporativa da RD Engenharia e
                Segurança e o link direto do documento fiscal eletrônico.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-700">
                  E-mails dos destinatários (Para / Cc) *
                </label>
                <span className="text-[10px] text-slate-500 font-medium">
                  Separe por vírgula se houver mais de um
                </span>
              </div>
              <Input
                type="text"
                placeholder="nfe@empresa.com.br, fiscal@empresa.com.br"
                value={customEmail}
                onChange={(e) => setCustomEmail(e.target.value)}
                className="h-9 text-xs"
              />
              <p className="text-[10px] text-slate-500 leading-tight">
                Pré-preenchido com os múltiplos e-mails cadastrados no cliente (até 5 contatos).
                Você pode adicionar, editar ou remover endereços antes de confirmar o reenvio.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              disabled={Boolean(resendingRef)}
              onClick={() => setEmailModalRef(null)}
            >
              Cancelar
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              disabled={Boolean(resendingRef) || !customEmail.trim() || !customEmail.includes('@')}
              onClick={handleConfirmResendEmail}
            >
              {resendingRef ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Enviando...
                </>
              ) : (
                'Enviar PDF Agora'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prévia de conferência da metade pendente (v0.0.930): abre ANTES da
          transmissão; 'Voltar para corrigir' fecha sem emitir. */}
      <PreviaConferenciaNotaModal
        open={Boolean(previaMetade)}
        onOpenChange={(o) => {
          if (!o) setPreviaMetade(null)
        }}
        invoice={previaMetade?.invoice ?? null}
        targetTipo={previaMetade?.tipo ?? 'servico'}
        onConfirmarEmitir={async () => {
          const alvo = previaMetade
          setPreviaMetade(null)
          if (alvo) {
            await handleEmitirMetadeConfirmado(alvo.tipo)
          }
        }}
      />
    </>
  )
}
export default InvoiceNotesDialog
