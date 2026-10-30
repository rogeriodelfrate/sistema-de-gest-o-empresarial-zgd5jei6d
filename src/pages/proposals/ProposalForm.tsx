import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProductModel,
  ProductGroupModel,
  SystemModel,
  EnvironmentModel,
  ProductSubgroupModel,
  CompanySettingsModel,
  ProposalStatus,
  ProposalModel,
  getNextSequence,
  calculateLocacaoPricing,
  ClientAddressModel,
} from '@/types/erp'
import {
  getNextProposalNumber,
  incrementVersion,
  checkProposalNumberConflict,
  formatProposalNumberDisplay,
} from '@/services/proposalNumberService'
import { SaveVersionConfirmDialog } from '@/components/proposals/SaveVersionConfirmDialog'
import { DuplicateProposalDialog } from '@/components/proposals/DuplicateProposalDialog'
import { ProposalVersionHistoryDialog } from '@/components/proposals/ProposalVersionHistoryDialog'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { generateProjectForAcceptedProposal } from '@/services/projectCostService'
import { handleProposalMovedToEmAndamento } from '@/services/stockLocationService'
import { SelectTechnicianEmAndamentoDialog } from '@/components/proposals/SelectTechnicianEmAndamentoDialog'
import { ProposalDiscountsDialog } from '@/components/proposals/ProposalDiscountsDialog'
import { calculateProposalTotals } from '@/lib/proposalDiscounts'
import {
  saveProposalVersionSnapshot,
  createProposalVariation,
  listProposalVersions,
  listSiblingProposalVersions,
} from '@/services/proposalVersionService'
import { formatCurrency } from '@/lib/formatters'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import {
  ArrowLeft,
  Save,
  Loader2,
  Eye,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Boxes,
  Layers,
  Sparkles,
  CreditCard,
  ShieldCheck,
  FileText,
  Building2,
  Calendar,
  Copy,
  GitBranch,
  AlertCircle,
  Share2,
  Mail,
  Package,
  Wrench,
  Tag,
  Receipt,
  Truck,
  CalendarDays,
  Calculator,
  FileSpreadsheet,
  Check,
} from 'lucide-react'
import { WhatsAppShareDialog } from '@/components/proposals/WhatsAppShareDialog'
import { ProposalEmailDialog } from '@/components/proposals/ProposalEmailDialog'
import { ProposalAuditTrailModal } from '@/components/proposals/ProposalAuditTrailModal'
import { ProposalConditionsOverrideDialog } from '@/components/proposals/ProposalConditionsOverrideDialog'
import { listPriceTables, resolveTableForCustomerClassification } from '@/services/pricingService'
import { calculateExecutionEstimate, formatHorasMinutos } from '@/lib/proposalExecutionEstimator'
import { Clock } from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { ProductCombobox } from '@/components/products/ProductCombobox'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'
import { sortByNome } from '@/lib/sortUtils'
import { CompanyTipoOperacao, PriceTableModel, StatusAprovacaoCondicoes } from '@/types/erp'
import { responderContraproposta } from '@/services/pricingService'
import {
  MobileStickyBottomBar,
  MobileQuantityStepper,
  MOBILE_PAGE_CONTAINER_CLASS,
} from '@/components/mobile/MobileErgonomics'

interface FormItem {
  id?: string
  produtoId: string
  nome: string
  quantidade: number
  unidade: string
  preco: number
  desconto: number
  subtotal: number
  tipo: 'produto' | 'servico'
  foto_url?: string
  sistema_id?: string
  sistema_nome?: string
}

interface FormSystemGroup {
  sistemaId: string
  sistemaNome: string
  sistemaCor: string
  items: FormItem[]
}

interface FormEnvironment {
  id: string
  nome: string
  collapsed: boolean
  systems: FormSystemGroup[]
  directItems?: FormItem[]
}

const DEFAULT_MEIOS = [
  'Transferência Bancária',
  'Boleto',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Pix',
  'Dinheiro',
  'Link de Pagamento',
]

export default function ProposalForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user, isAdmin, isGestor, hasPermission } = useAuth()
  const [checkingInvoice, setCheckingInvoice] = useState(false)

  const canCreateInvoice = hasPermission('financeiro', 'create') || isAdmin || isGestor

  const handleGerarFaturaForm = async () => {
    if (!id) return
    try {
      setCheckingInvoice(true)
      const existing = await pb.collection('invoices').getList(1, 1, {
        filter: `link_proposta = "${id}"`,
      })
      if (existing.items.length > 0) {
        const inv = existing.items[0]
        toast({
          title: 'Fatura já existente',
          description: `Esta proposta já possui a fatura ${inv.numero || inv.id} gerada. Redirecionando...`,
        })
        navigate('/financeiro/faturas')
        return
      }
      navigate(`/financeiro/faturas/novo?origem=proposta&propostaId=${id}`)
    } catch (err: any) {
      console.warn('Erro ao verificar faturas da proposta:', err)
      navigate(`/financeiro/faturas/novo?origem=proposta&propostaId=${id}`)
    } finally {
      setCheckingInvoice(false)
    }
  }

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [productGroups, setProductGroups] = useState<ProductGroupModel[]>([])
  const [systemsList, setSystemsList] = useState<SystemModel[]>([])
  const [environmentsList, setEnvironmentsList] = useState<EnvironmentModel[]>([])
  const [subgroupsList, setSubgroupsList] = useState<ProductSubgroupModel[]>([])
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selectedEnderecoExecucaoObj, setSelectedEnderecoExecucaoObj] =
    useState<ClientAddressModel | null>(null)

  // Meios disponíveis (configuráveis)
  const [availableMeios, setAvailableMeios] = useState<string[]>(DEFAULT_MEIOS)

  const [usersList, setUsersList] = useState<any[]>([])

  // Tabelas de preço para precificação por classificação de cliente e alçada
  const [priceTablesList, setPriceTablesList] = useState<PriceTableModel[]>([])
  const [conditionsOverrideOpen, setConditionsOverrideOpen] = useState(false)

  // Form Header State
  const [formData, setFormData] = useState({
    numero: '',
    versao: '1.0',
    cliente: '',
    endereco_execucao: '',
    descricao: '',
    data: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho' as ProposalStatus,
    contato_aos_cuidados: '',
    vendedor: '',
    // Meios de Pagamento (Múltipla seleção)
    meios_pagamento: ['Boleto', 'Transferência Bancária'] as string[],
    // Forma de Pagamento (Única opção)
    forma_pagamento_tipo: '50% Sinal + 50% ao Término',
    // Detalhe da forma (dias de faturamento, parcelas, etc.)
    forma_pagamento_detalhe: '',
    modo_pagamento_fiscal: 'juntas' as 'juntas' | 'separadas',
    cartao_modalidade: 'parcelado' as 'parcelado' | 'antecipado',
    taxa_antecipacao_percentual: 0,
    valor_antecipado_liquido: 0,
    condicoes_garantia_texto: '',
    observacoes_padrao_texto: '',
    prazo_execucao: '',
    prazos_agrupamento: 'ambiente' as 'ambiente' | 'sistema',
    prazos_por_grupo: [] as Array<{ nome: string; prazo: string; dias?: number }>,
    tempo_estimado_horas: 0,
    tempo_estimado_editado: false,
    tempo_estimado_manual_horas: 0,
    estrutura_equipe_sugerida: '',
    estrutura_equipe_manual: '',
    ocultar_valores_servicos: false,
    desconto_servicos_valor: 0,
    desconto_servicos_tipo: 'percentual' as 'percentual' | 'valor',
    desconto_materiais_valor: 0,
    desconto_materiais_tipo: 'percentual' as 'percentual' | 'valor',
    frete: 0,
    parcelas_json: [] as Array<{ numero: number; vencimento: string; valor: number }>,
    // Precificação, Condições e Alçada Comercial
    tabela_preco_id: '',
    tabela_preco_nome: '',
    ajuste_servicos_percentual: 0,
    ajuste_produtos_percentual: 0,
    condicoes_override: false,
    status_aprovacao_condicoes: 'nenhuma' as StatusAprovacaoCondicoes,
    solicitante_aprovacao_id: '',
    solicitante_aprovacao_nome: '',
    data_solicitacao_aprovacao: '',
    detalhes_solicitacao_condicoes: null as any,
    aprovador_id: '',
    aprovador_nome: '',
    data_decisao_aprovacao: '',
    parecer_aprovacao: '',
    contraproposta_json: null as any,
    // Se veio de um orçamento legado
    orcamento_origem: '',
  })

  // Snapshot inicial para detectar se houve alteração ao salvar edição
  const [initialSnapshot, setInitialSnapshot] = useState<string>('')
  const [loadedProposal, setLoadedProposal] = useState<ProposalModel | null>(null)
  const [versionConfirmOpen, setVersionConfirmOpen] = useState(false)
  const [variationConfirmOpen, setVariationConfirmOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [versionCount, setVersionCount] = useState<number>(1)
  const [siblingVersions, setSiblingVersions] = useState<ProposalModel[]>([])
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [numberConflict, setNumberConflict] = useState(false)
  const [techEmAndamentoOpen, setTechEmAndamentoOpen] = useState(false)
  const [pendingSavedProposal, setPendingSavedProposal] = useState<ProposalModel | null>(null)
  const [whatsappShareOpen, setWhatsappShareOpen] = useState(false)
  const [emailDialogOpen, setEmailDialogOpen] = useState(false)
  const [discountsDialogOpen, setDiscountsDialogOpen] = useState(false)
  const [auditTrailOpen, setAuditTrailOpen] = useState(false)

  // Ambientes / Sistemas estruturados (funcionalidade completa de Orçamento)
  const [environments, setEnvironments] = useState<FormEnvironment[]>([
    {
      id: 'env-1',
      nome: 'Portaria / Guarita',
      collapsed: false,
      systems: [],
      directItems: [],
    },
  ])

  // Carregar dependências
  // Carregar objeto completo do endereço caso venha de proposta existente com ID mas sem o objeto em memória
  useEffect(() => {
    if (!formData.endereco_execucao) {
      setSelectedEnderecoExecucaoObj(null)
      return
    }

    if (selectedEnderecoExecucaoObj?.id === formData.endereco_execucao) {
      return
    }

    let isMounted = true
    pb.collection('client_addresses')
      .getOne<ClientAddressModel>(formData.endereco_execucao)
      .then((addr) => {
        if (isMounted) setSelectedEnderecoExecucaoObj(addr)
      })
      .catch(() => {
        /* ignore */
      })

    return () => {
      isMounted = false
    }
  }, [formData.endereco_execucao, selectedEnderecoExecucaoObj?.id])

  useEffect(() => {
    const init = async () => {
      try {
        const [
          custRes,
          prodRes,
          grpRes,
          sysRes,
          envRes,
          subRes,
          compRes,
          usersRes,
          rolesRes,
          tablesRes,
        ] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
          pb.collection('systems').getFullList<SystemModel>({ sort: 'ordem,nome' }),
          pb.collection('environments').getFullList<EnvironmentModel>({ sort: 'ordem,nome' }),
          pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({
            sort: 'nome',
            expand: 'system_id',
          }),
          pb.collection('company_settings').getFullList<CompanySettingsModel>({
            filter: 'singleton_key = "only"',
          }),
          pb.collection('users').getFullList(),
          pb.collection('user_roles').getFullList(),
          listPriceTables(),
        ])

        setCustomers(sortByNome(custRes, (c) => c.nome_razao))
        setProducts(prodRes)
        setProductGroups(grpRes)
        setSystemsList(sysRes)
        setEnvironmentsList(envRes)
        setSubgroupsList(subRes)
        setPriceTablesList(tablesRes)

        // Usuários que são consultores ou administradores
        const consultores = usersRes.filter((u: any) => {
          const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
          const roles = Array.isArray(r?.roles) ? r.roles : []
          return (
            u.email === 'rogeriodelfrate@gmail.com' ||
            r?.role === 'Admin' ||
            r?.nivel_acesso === 'Consultor Comercial' ||
            r?.nivel_acesso === 'Administrador' ||
            roles.includes('Consultor Comercial') ||
            roles.includes('Administrador')
          )
        })
        setUsersList(consultores.length > 0 ? consultores : usersRes)

        if (compRes.length > 0) {
          setCompanySettings(compRes[0])
          if (
            Array.isArray(compRes[0].meios_pagamento_disponiveis) &&
            compRes[0].meios_pagamento_disponiveis.length > 0
          ) {
            setAvailableMeios(compRes[0].meios_pagamento_disponiveis)
          }
        }

        if (id) {
          // Pode ser ID de proposal ou de quote (se migrado)
          try {
            const rec = await pb.collection('proposals').getOne<ProposalModel>(id)
            setLoadedProposal(rec)

            // Carregar versões irmãs vivas e contagem
            try {
              const siblings = await listSiblingProposalVersions(rec.numero, false)
              setSiblingVersions(siblings)
              const vList = await listProposalVersions(rec.id)
              const histCount = Array.isArray(rec.historico_versoes)
                ? rec.historico_versoes.length
                : 0
              setVersionCount(Math.max(siblings.length, vList.length, histCount, 1))
            } catch (_) {
              const histCount = Array.isArray(rec.historico_versoes)
                ? rec.historico_versoes.length
                : 0
              setVersionCount(Math.max(histCount, 1))
            }

            const initialForm = {
              numero: formatProposalNumberDisplay(rec.numero),
              versao: rec.versao || '1.0',
              cliente: rec.cliente || '',
              endereco_execucao: rec.endereco_execucao || '',
              descricao: rec.descricao || '',
              data: rec.data ? rec.data.slice(0, 10) : new Date().toISOString().slice(0, 10),
              validade: rec.validade
                ? rec.validade.slice(0, 10)
                : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              status: rec.status || 'Rascunho',
              contato_aos_cuidados: rec.contato_aos_cuidados || '',
              vendedor: rec.vendedor || '',
              meios_pagamento:
                Array.isArray(rec.meios_pagamento) && rec.meios_pagamento.length > 0
                  ? rec.meios_pagamento
                  : ['Boleto', 'Transferência Bancária'],
              forma_pagamento_tipo: rec.forma_pagamento_tipo || '50% Sinal + 50% ao Término',
              forma_pagamento_detalhe: rec.forma_pagamento_detalhe || '',
              modo_pagamento_fiscal: ((rec as any).modo_pagamento_fiscal || 'juntas') as
                | 'juntas'
                | 'separadas',
              cartao_modalidade: ((rec as any).cartao_modalidade || 'parcelado') as
                | 'parcelado'
                | 'antecipado',
              taxa_antecipacao_percentual: Number((rec as any).taxa_antecipacao_percentual) || 0,
              valor_antecipado_liquido: Number((rec as any).valor_antecipado_liquido) || 0,
              condicoes_garantia_texto: rec.condicoes_garantia_texto || '',
              observacoes_padrao_texto: rec.observacoes_padrao_texto || '',
              prazo_execucao: rec.prazo_execucao || '',
              prazos_agrupamento: (rec.prazos_agrupamento || 'ambiente') as 'ambiente' | 'sistema',
              prazos_por_grupo: Array.isArray(rec.prazos_por_grupo) ? rec.prazos_por_grupo : [],
              tempo_estimado_horas: Number(rec.tempo_estimado_horas) || 0,
              tempo_estimado_editado: Boolean(rec.tempo_estimado_editado),
              tempo_estimado_manual_horas: Number(rec.tempo_estimado_manual_horas) || 0,
              estrutura_equipe_sugerida: rec.estrutura_equipe_sugerida || '',
              estrutura_equipe_manual: rec.estrutura_equipe_manual || '',
              ocultar_valores_servicos: rec.ocultar_valores_servicos ?? false,
              desconto_servicos_valor: Number(rec.desconto_servicos_valor) || 0,
              desconto_servicos_tipo: (rec.desconto_servicos_tipo || 'percentual') as
                | 'percentual'
                | 'valor',
              desconto_materiais_valor: Number(rec.desconto_materiais_valor) || 0,
              desconto_materiais_tipo: (rec.desconto_materiais_tipo || 'percentual') as
                | 'percentual'
                | 'valor',
              frete: Number(rec.frete) || 0,
              parcelas_json: Array.isArray(rec.parcelas_json) ? rec.parcelas_json : [],
              tabela_preco_id: rec.tabela_preco_id || '',
              tabela_preco_nome: rec.tabela_preco_nome || '',
              ajuste_servicos_percentual: Number(rec.ajuste_servicos_percentual) || 0,
              ajuste_produtos_percentual: Number(rec.ajuste_produtos_percentual) || 0,
              condicoes_override: Boolean(rec.condicoes_override),
              status_aprovacao_condicoes: rec.status_aprovacao_condicoes || 'nenhuma',
              solicitante_aprovacao_id: rec.solicitante_aprovacao_id || '',
              solicitante_aprovacao_nome: rec.solicitante_aprovacao_nome || '',
              data_solicitacao_aprovacao: rec.data_solicitacao_aprovacao || '',
              detalhes_solicitacao_condicoes: rec.detalhes_solicitacao_condicoes || null,
              aprovador_id: rec.aprovador_id || '',
              aprovador_nome: rec.aprovador_nome || '',
              data_decisao_aprovacao: rec.data_decisao_aprovacao || '',
              parecer_aprovacao: rec.parecer_aprovacao || '',
              contraproposta_json: rec.contraproposta_json || null,
              orcamento_origem: rec.orcamento_origem || '',
            }
            setFormData(initialForm)

            // Carregar itens do orçamento vinculado se houver
            let loadedEnvs: FormEnvironment[] = []
            if (rec.orcamento_origem) {
              loadedEnvs = await loadQuoteItems(rec.orcamento_origem)
            }
            setInitialSnapshot(JSON.stringify({ form: initialForm, envs: loadedEnvs }))
          } catch (_) {
            // Se não encontrou em proposals, tentar carregar de quotes
            const q = await pb.collection('quotes').getOne(id)
            const fallbackForm = {
              numero: q.numero.includes('/')
                ? q.numero.replace('ORC-', 'PRP-')
                : `${q.numero.replace('ORC-', 'PRP-')}/${String(new Date().getFullYear()).slice(-2)}`,
              versao: (q as any).versao || '1.0',
              cliente: q.cliente || '',
              endereco_execucao: (q as any).endereco_execucao || '',
              descricao: q.ambiente || '',
              data: q.data_emissao
                ? q.data_emissao.slice(0, 10)
                : new Date().toISOString().slice(0, 10),
              validade: q.validade
                ? q.validade.slice(0, 10)
                : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              status: 'Rascunho' as ProposalStatus,
              observacoes_padrao_texto: q.observacoes || '',
              prazo_execucao: (q as any).prazo_execucao || '',
              prazos_agrupamento: ((q as any).prazos_agrupamento || 'ambiente') as
                | 'ambiente'
                | 'sistema',
              prazos_por_grupo: Array.isArray((q as any).prazos_por_grupo)
                ? (q as any).prazos_por_grupo
                : [],
              tempo_estimado_horas: Number((q as any).tempo_estimado_horas) || 0,
              tempo_estimado_editado: Boolean((q as any).tempo_estimado_editado),
              tempo_estimado_manual_horas: Number((q as any).tempo_estimado_manual_horas) || 0,
              estrutura_equipe_sugerida: (q as any).estrutura_equipe_sugerida || '',
              estrutura_equipe_manual: '',
              orcamento_origem: q.id,
              meios_pagamento:
                Array.isArray(q.meios_pagamento) && q.meios_pagamento.length > 0
                  ? q.meios_pagamento
                  : ['Boleto', 'Transferência Bancária'],
              forma_pagamento_tipo: q.forma_pagamento_tipo || '50% Sinal + 50% ao Término',
              forma_pagamento_detalhe: q.forma_pagamento_detalhe || '',
              modo_pagamento_fiscal: 'juntas' as 'juntas' | 'separadas',
              cartao_modalidade: 'parcelado' as 'parcelado' | 'antecipado',
              taxa_antecipacao_percentual: 0,
              valor_antecipado_liquido: 0,
              contato_aos_cuidados: q.contato_aos_cuidados || '',
              vendedor: (q as any).vendedor || '',
              condicoes_garantia_texto: '',
              ocultar_valores_servicos: (q as any).ocultar_valores_servicos ?? false,
              desconto_servicos_valor: Number((q as any).desconto_servicos_valor) || 0,
              desconto_servicos_tipo: ((q as any).desconto_servicos_tipo || 'percentual') as
                | 'percentual'
                | 'valor',
              desconto_materiais_valor: Number((q as any).desconto_materiais_valor) || 0,
              desconto_materiais_tipo: ((q as any).desconto_materiais_tipo || 'percentual') as
                | 'percentual'
                | 'valor',
              frete: Number((q as any).frete) || 0,
              parcelas_json: Array.isArray((q as any).parcelas_json)
                ? (q as any).parcelas_json
                : [],
              tabela_preco_id: '',
              tabela_preco_nome: '',
              ajuste_servicos_percentual: 0,
              ajuste_produtos_percentual: 0,
              condicoes_override: false,
              status_aprovacao_condicoes: 'nenhuma' as StatusAprovacaoCondicoes,
              solicitante_aprovacao_id: '',
              solicitante_aprovacao_nome: '',
              data_solicitacao_aprovacao: '',
              detalhes_solicitacao_condicoes: null as any,
              aprovador_id: '',
              aprovador_nome: '',
              data_decisao_aprovacao: '',
              parecer_aprovacao: '',
              contraproposta_json: null as any,
            }
            setFormData(fallbackForm)
            const loadedEnvs = await loadQuoteItems(q.id)
            setInitialSnapshot(JSON.stringify({ form: fallbackForm, envs: loadedEnvs }))
          }
        } else {
          // Sequência automática pelo maior número já usado do ano corrente
          const autoNum = await getNextProposalNumber()
          setFormData((prev) => ({ ...prev, numero: autoNum, versao: '1.0' }))
        }
      } catch (err) {
        console.error('Erro na inicialização:', err)
      }
    }

    init()
  }, [id])

  // Reconstruir árvore de ambientes e grupos a partir dos itens do orçamento
  const loadQuoteItems = async (quoteId: string): Promise<FormEnvironment[]> => {
    try {
      const items = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteId}"`,
        sort: 'created',
        expand: 'produto',
      })

      if (items.length === 0) return []

      const envMap: Record<string, FormEnvironment> = {}
      items.forEach((it: any) => {
        const envName = it.ambiente || 'Portaria / Guarita'
        if (!envMap[envName]) {
          envMap[envName] = {
            id: 'env-' + Math.random().toString(36).substr(2, 9),
            nome: envName,
            collapsed: false,
            systems: [],
            directItems: [],
          }
        }

        const rawSysName = (it.sistema_nome || it.grupo_nome || '').trim()
        const formItem: FormItem = {
          id: it.id,
          produtoId: it.produto || '',
          nome: it.nome_item || '',
          quantidade: it.quantidade || 1,
          unidade: it.expand?.produto?.unidade_medida || 'un',
          preco: it.preco_unitario || 0,
          desconto: it.desconto_percentual || 0,
          subtotal: it.subtotal || 0,
          tipo: it.tipo_item || 'produto',
          foto_url: it.expand?.produto?.foto_url || '',
          sistema_id: it.sistema_id || '',
          sistema_nome:
            it.sistema_nome ||
            (rawSysName && rawSysName.toLowerCase() !== 'geral' ? rawSysName : ''),
        }

        // Todos os itens do ambiente ficam em lista única e plana (directItems)
        envMap[envName].directItems = envMap[envName].directItems || []
        envMap[envName].directItems!.push(formItem)
      })

      const reconstructed = Object.values(envMap)
      if (reconstructed.length > 0) {
        setEnvironments(reconstructed)
        return reconstructed
      }
      return []
    } catch (err) {
      console.error(err)
      return []
    }
  }

  // Environment operations
  const addEnvironment = (customName?: string) => {
    const defaultName = customName || `Ambiente ${environments.length + 1}`
    setEnvironments((prev) => [
      ...prev,
      {
        id: 'env-' + Date.now(),
        nome: defaultName,
        collapsed: false,
        systems: [],
        directItems: [],
      },
    ])
  }

  const removeEnvironment = (envIndex: number) => {
    setEnvironments((prev) => prev.filter((_, i) => i !== envIndex))
  }

  const toggleCollapse = (envIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => (i === envIndex ? { ...e, collapsed: !e.collapsed } : e)),
    )
  }

  const updateEnvironmentName = (envIndex: number, newName: string) => {
    setEnvironments((prev) => prev.map((e, i) => (i === envIndex ? { ...e, nome: newName } : e)))
  }

  // System operations within Environment
  const addSystemToEnv = (envIndex: number, sistemaId: string) => {
    const sysObj = systemsList.find((s) => s.id === sistemaId)
    const sysNome = sysObj ? sysObj.nome : 'Sistema de Segurança'
    const sysCor = sysObj ? sysObj.cor || '#0284c7' : '#0284c7'

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: [
            ...e.systems,
            {
              sistemaId,
              sistemaNome: sysNome,
              sistemaCor: sysCor,
              items: [],
            },
          ],
        }
      }),
    )
  }

  const removeSystemFromEnv = (envIndex: number, sysIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: e.systems.filter((_, sIdx) => sIdx !== sysIndex),
        }
      }),
    )
  }

  // Item operations within System
  const addItemToSystem = (envIndex: number, sysIndex: number, produtoId: string) => {
    const prod = products.find((p) => p.id === produtoId)
    if (!prod) return
    const curSys = environments[envIndex]?.systems[sysIndex]

    const newItem: FormItem = {
      produtoId: prod.id,
      nome: prod.nome,
      quantidade: 1,
      unidade: prod.unidade_medida || 'un',
      preco: prod.preco_venda || 0,
      desconto: 0,
      subtotal: prod.preco_venda || 0,
      tipo: prod.tipo === 'Produto' ? 'produto' : 'servico',
      foto_url: prod.foto_url || '',
      sistema_id: curSys?.sistemaId || '',
      sistema_nome: curSys?.sistemaNome || '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: e.systems.map((s, sIdx) => {
            if (sIdx !== sysIndex) return s
            return {
              ...s,
              items: [...s.items, newItem],
            }
          }),
        }
      }),
    )
  }

  // Inserção de item manual/avulso dentro do sistema (respeita se é produto ou serviço)
  const addManualItemToSystem = (
    envIndex: number,
    sysIndex: number,
    tipoItem: 'produto' | 'servico' = 'produto',
  ) => {
    const curSys = environments[envIndex]?.systems[sysIndex]
    const isServico = tipoItem === 'servico'
    const manualItem: FormItem = {
      produtoId: '',
      nome: isServico ? 'Serviço Avulso / Manual' : 'Item Avulso / Manual',
      quantidade: 1,
      unidade: isServico ? 'SV' : 'UN',
      preco: 0,
      desconto: 0,
      subtotal: 0,
      tipo: tipoItem,
      foto_url: '',
      sistema_id: curSys?.sistemaId || '',
      sistema_nome: curSys?.sistemaNome || '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: e.systems.map((s, sIdx) => {
            if (sIdx !== sysIndex) return s
            return {
              ...s,
              items: [...s.items, manualItem],
            }
          }),
        }
      }),
    )
  }

  const updateItem = (
    envIndex: number,
    sysIndex: number,
    itemIndex: number,
    fields: Partial<FormItem>,
  ) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: e.systems.map((s, sIdx) => {
            if (sIdx !== sysIndex) return s
            return {
              ...s,
              items: s.items.map((it, itIdx) => {
                if (itIdx !== itemIndex) return it
                const updated = { ...it, ...fields }
                const bruto = updated.quantidade * updated.preco
                const desc = (bruto * (updated.desconto || 0)) / 100
                updated.subtotal = bruto - desc
                return updated
              }),
            }
          }),
        }
      }),
    )
  }

  const removeItem = (envIndex: number, sysIndex: number, itemIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          systems: e.systems.map((s, sIdx) => {
            if (sIdx !== sysIndex) return s
            return {
              ...s,
              items: s.items.filter((_, itIdx) => itIdx !== itemIndex),
            }
          }),
        }
      }),
    )
  }

  // Operações de Itens Diretos do Ambiente (sem obrigatoriedade de sistema / sistema opcional)
  const addDirectItemToEnv = (envIndex: number, produtoId: string, optionalSistemaId?: string) => {
    const prod = products.find((p) => p.id === produtoId)
    if (!prod) return

    const sysObj = optionalSistemaId ? systemsList.find((s) => s.id === optionalSistemaId) : null

    const newItem: FormItem = {
      produtoId: prod.id,
      nome: prod.nome,
      quantidade: 1,
      unidade: prod.unidade_medida || 'un',
      preco: prod.preco_venda || 0,
      desconto: 0,
      subtotal: prod.preco_venda || 0,
      tipo: prod.tipo === 'Produto' ? 'produto' : 'servico',
      foto_url: prod.foto_url || '',
      sistema_id: sysObj?.id || '',
      sistema_nome: sysObj?.nome || '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          directItems: [...(e.directItems || []), newItem],
        }
      }),
    )
  }

  const addManualDirectItemToEnv = (
    envIndex: number,
    tipoItem: 'produto' | 'servico' = 'produto',
    optionalSistemaId?: string,
  ) => {
    const isServico = tipoItem === 'servico'
    const sysObj = optionalSistemaId ? systemsList.find((s) => s.id === optionalSistemaId) : null

    const manualItem: FormItem = {
      produtoId: '',
      nome: isServico ? 'Serviço Avulso / Manual' : 'Item Avulso / Manual',
      quantidade: 1,
      unidade: isServico ? 'SV' : 'UN',
      preco: 0,
      desconto: 0,
      subtotal: 0,
      tipo: tipoItem,
      foto_url: '',
      sistema_id: sysObj?.id || '',
      sistema_nome: sysObj?.nome || '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          directItems: [...(e.directItems || []), manualItem],
        }
      }),
    )
  }

  const updateDirectItem = (envIndex: number, itemIndex: number, fields: Partial<FormItem>) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        const currentDirect = e.directItems || []
        const updatedList = currentDirect.map((it, itIdx) => {
          if (itIdx !== itemIndex) return it
          const updated = { ...it, ...fields }
          const bruto = updated.quantidade * updated.preco
          const desc = (bruto * (updated.desconto || 0)) / 100
          updated.subtotal = bruto - desc
          return updated
        })
        return {
          ...e,
          directItems: updatedList,
        }
      }),
    )
  }

  const removeDirectItem = (envIndex: number, itemIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          directItems: (e.directItems || []).filter((_, itIdx) => itIdx !== itemIndex),
        }
      }),
    )
  }

  // Estimativa de tempo de execução somada de serviços e estrutura de equipe sugerida
  const executionEstimate = useMemo(() => {
    const serviceItems: any[] = []
    environments.forEach((env) => {
      // Itens diretos do ambiente
      ;(env.directItems || []).forEach((it) => {
        if (it.tipo === 'servico') {
          serviceItems.push(it)
        }
      })
      // Itens agrupados por sistema
      env.systems.forEach((sys) => {
        sys.items.forEach((it) => {
          if (it.tipo === 'servico') {
            serviceItems.push(it)
          }
        })
      })
    })
    return calculateExecutionEstimate(serviceItems, products)
  }, [environments, products])

  // Live Summary recalculado com suporte a descontos separados por Serviços e Materiais
  const summary = useMemo(() => {
    let totalProdutosBruto = 0
    let totalServicosBruto = 0
    let descontosItens = 0

    environments.forEach((env) => {
      // Itens diretos do ambiente (livres por ambiente)
      ;(env.directItems || []).forEach((it) => {
        const bruto = it.quantidade * it.preco
        const descItem = (bruto * (it.desconto || 0)) / 100
        descontosItens += descItem

        if (it.tipo === 'produto') {
          totalProdutosBruto += bruto - descItem
        } else {
          totalServicosBruto += bruto - descItem
        }
      })

      // Itens agrupados por sistema
      env.systems.forEach((sys) => {
        sys.items.forEach((it) => {
          const bruto = it.quantidade * it.preco
          const descItem = (bruto * (it.desconto || 0)) / 100
          descontosItens += descItem

          if (it.tipo === 'produto') {
            totalProdutosBruto += bruto - descItem
          } else {
            totalServicosBruto += bruto - descItem
          }
        })
      })
    })

    // Calcular descontos de bloco (serviços e materiais)
    const calc = calculateProposalTotals(totalServicosBruto, totalProdutosBruto, {
      desconto_servicos_valor: formData.desconto_servicos_valor || 0,
      desconto_servicos_tipo: formData.desconto_servicos_tipo || 'percentual',
      desconto_materiais_valor: formData.desconto_materiais_valor || 0,
      desconto_materiais_tipo: formData.desconto_materiais_tipo || 'percentual',
    })

    const freteVal = Number(formData.frete) || 0
    const subtotal = calc.totalGeral
    const totalComFrete = subtotal + freteVal

    return {
      totalProdutos: calc.subtotalMateriais,
      totalServicos: calc.subtotalServicos,
      subtotalGeral: subtotal,
      frete: freteVal,
      descontoServicosCalculado: calc.descontoServicosCalculado,
      descontoMateriaisCalculado: calc.descontoMateriaisCalculado,
      liquidoServicos: calc.liquidoServicos,
      liquidoMateriais: calc.liquidoMateriais,
      totalDescontos: Math.round((calc.totalDescontos + descontosItens) * 100) / 100,
      totalDescontosBloco: calc.totalDescontos,
      totalGeral: totalComFrete,
    }
  }, [
    environments,
    formData.desconto_servicos_valor,
    formData.desconto_servicos_tipo,
    formData.desconto_materiais_valor,
    formData.desconto_materiais_tipo,
    formData.frete,
  ])

  // Flatten items for preview layout
  const flatItemsForPreview = useMemo(() => {
    const list: any[] = []
    environments.forEach((env) => {
      // Itens diretos do ambiente (livres por ambiente)
      ;(env.directItems || []).forEach((it) => {
        const prodObj = products.find((p) => p.id === it.produtoId)
        list.push({
          id: it.id || Math.random().toString(),
          ambiente: env.nome,
          grupo_nome: it.sistema_nome || 'Geral',
          sistema_id: it.sistema_id || null,
          sistema_nome: it.sistema_nome || '',
          produto: it.produtoId,
          nome_item: it.nome,
          quantidade: it.quantidade,
          preco_unitario: it.preco,
          subtotal: it.subtotal,
          tipo_item: it.tipo,
          expand: {
            produto: prodObj,
          },
        })
      })

      // Itens agrupados por sistema
      env.systems.forEach((sys) => {
        sys.items.forEach((it) => {
          const prodObj = products.find((p) => p.id === it.produtoId)
          list.push({
            id: it.id || Math.random().toString(),
            ambiente: env.nome,
            grupo_nome: sys.sistemaNome,
            sistema_id: sys.sistemaId || it.sistema_id,
            sistema_nome: sys.sistemaNome || it.sistema_nome,
            produto: it.produtoId,
            nome_item: it.nome,
            quantidade: it.quantidade,
            preco_unitario: it.preco,
            subtotal: it.subtotal,
            tipo_item: it.tipo,
            expand: {
              produto: prodObj,
            },
          })
        })
      })
    })
    return list
  }, [environments, products])

  // Alternar meio de pagamento
  const toggleMeioPagamento = (meio: string) => {
    setFormData((prev) => {
      const exists = prev.meios_pagamento.includes(meio)
      if (exists) {
        return {
          ...prev,
          meios_pagamento: prev.meios_pagamento.filter((m) => m !== meio),
        }
      } else {
        return {
          ...prev,
          meios_pagamento: [...prev.meios_pagamento, meio],
        }
      }
    })
  }

  // Preencher contato "Aos cuidados de" e tabela de preço por classificação automaticamente ao selecionar cliente
  const handleClientChange = (clientId: string) => {
    const c = customers.find((cust) => cust.id === clientId)
    setSelectedEnderecoExecucaoObj(null)

    // Resolver tabela de preço pela classificação do cliente
    let resolvedTableId = ''
    let resolvedTableNome = ''
    let ajusteServ = 0
    let ajusteProd = 0

    if (c) {
      const resolved = resolveTableForCustomerClassification(c.classificacao, priceTablesList)
      if (resolved) {
        resolvedTableId = resolved.table?.id || ''
        resolvedTableNome = resolved.nome
        ajusteServ = Number(resolved.percentualServicos) || 0
        ajusteProd = Number(resolved.percentualProdutos) || 0
      }
    }

    setFormData((prev) => ({
      ...prev,
      cliente: clientId,
      endereco_execucao: '',
      contato_aos_cuidados: prev.contato_aos_cuidados || c?.contato_nome || '',
      tabela_preco_id: resolvedTableId || prev.tabela_preco_id,
      tabela_preco_nome: resolvedTableNome || prev.tabela_preco_nome,
      ajuste_servicos_percentual: resolvedTableId ? ajusteServ : prev.ajuste_servicos_percentual,
      ajuste_produtos_percentual: resolvedTableId ? ajusteProd : prev.ajuste_produtos_percentual,
      condicoes_override: false,
      status_aprovacao_condicoes: 'nenhuma',
    }))
  }

  // Próxima versão calculada: considera a maior versão existente entre todas as irmãs
  const nextCalculatedVersion = useMemo(() => {
    if (siblingVersions.length > 0) {
      let highestVer = formData.versao || '1.0'
      for (const sib of siblingVersions) {
        const vSib = sib.versao || '1.0'
        const partsSib = vSib.split('.')
        const partsHigh = highestVer.split('.')
        const majorSib = parseInt(partsSib[0], 10) || 1
        const minorSib = parseInt(partsSib[1], 10) || 0
        const majorHigh = parseInt(partsHigh[0], 10) || 1
        const minorHigh = parseInt(partsHigh[1], 10) || 0
        if (majorSib > majorHigh || (majorSib === majorHigh && minorSib > minorHigh)) {
          highestVer = vSib
        }
      }
      return incrementVersion(highestVer)
    }
    return incrementVersion(formData.versao || '1.0')
  }, [formData.versao, siblingVersions])

  // Tipo de operação configurado na empresa (padrão 'Ambos', ou 'Produtos' | 'Serviços')
  const tipoOperacao: CompanyTipoOperacao =
    companySettings?.tipo_operacao &&
    (companySettings.tipo_operacao === 'Produtos' ||
      companySettings.tipo_operacao === 'Serviços' ||
      companySettings.tipo_operacao === 'Ambos')
      ? companySettings.tipo_operacao
      : 'Ambos'

  // Abas de inclusão de itens por sistema: Record<'envIdx-sysIdx', 'produtos' | 'servicos'>
  const [systemItemTabs, setSystemItemTabs] = useState<Record<string, 'produtos' | 'servicos'>>({})
  // Abas de inclusão de itens diretos por ambiente: Record<envIdx, 'produtos' | 'servicos'>
  const [envDirectItemTabs, setEnvDirectItemTabs] = useState<
    Record<number, 'produtos' | 'servicos'>
  >({})

  const getActiveTabForSystem = useCallback(
    (envIdx: number, sysIdx: number): 'produtos' | 'servicos' => {
      if (tipoOperacao === 'Serviços') return 'servicos'
      if (tipoOperacao === 'Produtos') return 'produtos'
      const key = `${envIdx}-${sysIdx}`
      return systemItemTabs[key] || 'produtos'
    },
    [tipoOperacao, systemItemTabs],
  )

  const setActiveTabForSystem = useCallback(
    (envIdx: number, sysIdx: number, tab: 'produtos' | 'servicos') => {
      const key = `${envIdx}-${sysIdx}`
      setSystemItemTabs((prev) => ({ ...prev, [key]: tab }))
    },
    [],
  )

  const getActiveTabForEnvDirect = useCallback(
    (envIdx: number): 'produtos' | 'servicos' => {
      if (tipoOperacao === 'Serviços') return 'servicos'
      if (tipoOperacao === 'Produtos') return 'produtos'
      return envDirectItemTabs[envIdx] || 'produtos'
    },
    [tipoOperacao, envDirectItemTabs],
  )

  const setActiveTabForEnvDirect = useCallback((envIdx: number, tab: 'produtos' | 'servicos') => {
    setEnvDirectItemTabs((prev) => ({ ...prev, [envIdx]: tab }))
  }, [])

  // Separar catálogos globais estritamente entre Produtos Físicos e Serviços Prestados
  const allPhysicalProducts = useMemo(() => {
    return products.filter((p) => p.tipo !== 'Serviço')
  }, [products])

  const allServicesProducts = useMemo(() => {
    return products.filter((p) => p.tipo === 'Serviço')
  }, [products])

  // Cache memoizado de produtos priorizados indexado por sistemaId (ou sistemaNome)
  // Recalculado apenas quando products, subgroupsList ou systemsList mudarem.
  const prioritizedProductsMap = useMemo(() => {
    const map = new Map<string, ProductModel[]>()

    // Criar lista de chaves únicas dos sistemas conhecidos
    const allKnownSystems = systemsList.map((s) => ({ id: s.id, nome: s.nome }))

    // Também coletar sistemas atualmente em uso nos ambientes que possam não estar na lista oficial
    environments.forEach((env) => {
      env.systems.forEach((sys) => {
        if (!allKnownSystems.some((s) => s.id === sys.sistemaId && s.nome === sys.sistemaNome)) {
          allKnownSystems.push({ id: sys.sistemaId, nome: sys.sistemaNome })
        }
      })
    })

    allKnownSystems.forEach((sys) => {
      const sysSubgroupNames = subgroupsList
        .filter((sg) => sg.system_id === sys.id)
        .map((sg) => sg.nome.toLowerCase().trim())

      const sysNameLower = (sys.nome || '').toLowerCase()

      const filtered = products.filter((p) => {
        if (p.tipo === 'Serviço') return true
        const pSub = (p.subgrupo || '').toLowerCase().trim()
        if (pSub && sysSubgroupNames.includes(pSub)) return true

        if (sysNameLower.includes('cftv') && pSub.includes('cftv')) return true
        if (sysNameLower.includes('alarme') && (pSub.includes('alarme') || pSub.includes('sensor')))
          return true
        if (sysNameLower.includes('acesso') && pSub.includes('acesso')) return true
        if (sysNameLower.includes('cerca') && pSub.includes('cerca')) return true
        if (sysNameLower.includes('interf') && pSub.includes('interf')) return true
        if (sysNameLower.includes('rede') && (pSub.includes('rede') || pSub.includes('cabo')))
          return true

        return false
      })

      const cacheKey = `${sys.id}___${sys.nome}`
      map.set(cacheKey, filtered)
      if (sys.id) map.set(sys.id, filtered)
    })

    return map
  }, [products, subgroupsList, systemsList, environments])

  // Helper estável para obter lista memoizada de produtos para cada sistema
  const getPrioritizedProducts = useCallback(
    (sistemaId: string, sistemaNome: string): ProductModel[] => {
      const key = `${sistemaId}___${sistemaNome}`
      const cached =
        prioritizedProductsMap.get(key) ||
        (sistemaId ? prioritizedProductsMap.get(sistemaId) : undefined)
      if (cached) return cached

      // Fallback sob demanda se for um sistema novo ainda não indexado
      const sysSubgroupNames = subgroupsList
        .filter((sg) => sg.system_id === sistemaId)
        .map((sg) => sg.nome.toLowerCase().trim())
      const sysNameLower = (sistemaNome || '').toLowerCase()

      return products.filter((p) => {
        if (p.tipo === 'Serviço') return true
        const pSub = (p.subgrupo || '').toLowerCase().trim()
        if (pSub && sysSubgroupNames.includes(pSub)) return true
        if (sysNameLower.includes('cftv') && pSub.includes('cftv')) return true
        if (sysNameLower.includes('alarme') && (pSub.includes('alarme') || pSub.includes('sensor')))
          return true
        if (sysNameLower.includes('acesso') && pSub.includes('acesso')) return true
        if (sysNameLower.includes('cerca') && pSub.includes('cerca')) return true
        if (sysNameLower.includes('interf') && pSub.includes('interf')) return true
        if (sysNameLower.includes('rede') && (pSub.includes('rede') || pSub.includes('cabo')))
          return true
        return false
      })
    },
    [prioritizedProductsMap, subgroupsList, products],
  )

  // Checagem de alteração com debounce leve (300ms) sem serializar em cada pulso de render
  const [hasChanges, setHasChanges] = useState(false)
  const hasChangesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!isEditing || !initialSnapshot) {
      setHasChanges(false)
      return
    }

    if (hasChangesTimerRef.current) {
      clearTimeout(hasChangesTimerRef.current)
    }

    hasChangesTimerRef.current = setTimeout(() => {
      try {
        const current = JSON.stringify({ form: formData, envs: environments })
        setHasChanges(current !== initialSnapshot)
      } catch (_) {
        setHasChanges(true)
      }
    }, 350)

    return () => {
      if (hasChangesTimerRef.current) {
        clearTimeout(hasChangesTimerRef.current)
      }
    }
  }, [isEditing, initialSnapshot, formData, environments])

  // Checar conflito ao editar o número da proposta com debounce de 350ms
  const conflictTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestCheckingNumberRef = useRef<string>('')

  const handleProposalNumberChange = (val: string) => {
    // 1. Atualizar formData.numero imediatamente para digitação fluida
    setFormData((prev) => ({ ...prev, numero: val }))

    if (conflictTimerRef.current) {
      clearTimeout(conflictTimerRef.current)
    }

    const trimmed = val.trim()
    if (!trimmed) {
      setNumberConflict(false)
      return
    }

    latestCheckingNumberRef.current = trimmed

    // 2. Rodar checagem de conflito com debounce de 350ms
    conflictTimerRef.current = setTimeout(async () => {
      try {
        const conflict = await checkProposalNumberConflict(trimmed, id)
        // Garantir que a resposta corresponde ao último valor digitado
        if (latestCheckingNumberRef.current === trimmed) {
          setNumberConflict(conflict)
        }
      } catch (err) {
        console.error('Erro na checagem de conflito de número:', err)
      }
    }, 350)
  }

  useEffect(() => {
    return () => {
      if (conflictTimerRef.current) {
        clearTimeout(conflictTimerRef.current)
      }
    }
  }, [])

  // Ponto de entrada do clique em Salvar:
  // Se for edição e houver alterações, exibe o modal de confirmação de versão
  const initiateSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!formData.cliente) {
      toast({
        title: 'Atenção',
        description: 'Selecione um cliente para a proposta comercial.',
        variant: 'destructive',
      })
      return
    }

    if (numberConflict) {
      toast({
        title: 'Número em conflito',
        description: `O número ${formData.numero} já está em uso por outra proposta neste ano.`,
        variant: 'destructive',
      })
      return
    }

    // Regra: "Ao salvar uma alteração, o sistema deve perguntar se o documento será:
    // Salvo ou Mantido e gerada uma nova versão."
    // Apenas quando for edição e houver modificações. Criar proposta nova não pergunta.
    if (isEditing && hasChanges) {
      setVersionConfirmOpen(true)
      return
    }

    // Criação nova ou edição sem alterações: salvar diretamente com versão atual
    await executeSave(formData.versao || '1.0', false)
  }

  // Execução real do salvamento no backend
  const executeSave = async (targetVersion: string, isNewVersion: boolean) => {
    setSaving(true)
    setVersionConfirmOpen(false)
    setVariationConfirmOpen(false)
    try {
      let savedProposal: ProposalModel

      // SE FOR NOVA VERSÃO: EXECUTAR FLUXO 100% NO CLIENTE VIA SDK POCKETBASE
      if (isNewVersion) {
        if (!isEditing || !id || !loadedProposal) {
          throw new Error('Não é possível criar uma nova variação sem um documento base carregado.')
        }

        const previousVersionNum = loadedProposal.versao || '1.0'

        const variationResult = await createProposalVariation({
          sourceProposalId: id,
          nextVersion: targetVersion || nextCalculatedVersion,
          userId: user?.id,
          userName: user?.name || user?.email,
          customFormData: {
            ...formData,
            valor: summary.totalGeral,
            status: 'Rascunho',
          },
          customEnvironments: environments,
          customTotalGeral: summary.totalGeral,
        })

        if (!variationResult || !variationResult.proposal) {
          throw new Error('Falha ao gerar nova variação da proposta.')
        }

        savedProposal = variationResult.proposal
        const createdVer = variationResult.nextVersion

        toast({
          title: `Nova variação criada: ver ${createdVer}!`,
          description: `A versão anterior (${previousVersionNum}) continua intacta no banco e na listagem. Agora você está editando a nova versão ${createdVer}.`,
        })

        navigate(`/propostas-contratos/${savedProposal.id}/editar`)
        return
      } else {
        // Salvamento padrão (mesma versão, sem criar novo fork)
        let quoteId = formData.orcamento_origem
        const quotePayload: any = {
          numero: formData.numero,
          versao: targetVersion,
          cliente: formData.cliente,
          endereco_execucao: formData.endereco_execucao || null,
          ambiente: formData.descricao || 'Geral',
          data_emissao: formData.data,
          validade: formData.validade,
          status: formData.status === 'Aceita' ? 'Aprovado' : 'Rascunho',
          observacoes: formData.observacoes_padrao_texto,
          meios_pagamento: formData.meios_pagamento,
          forma_pagamento_tipo: formData.forma_pagamento_tipo,
          forma_pagamento_detalhe: formData.forma_pagamento_detalhe,
          contato_aos_cuidados: formData.contato_aos_cuidados,
          prazo_execucao: formData.prazo_execucao,
          prazos_agrupamento: formData.prazos_agrupamento,
          prazos_por_grupo: formData.prazos_por_grupo,
          tempo_estimado_horas: formData.tempo_estimado_editado
            ? Number(formData.tempo_estimado_manual_horas) || 0
            : executionEstimate.totalHoras,
          tempo_estimado_editado: formData.tempo_estimado_editado || false,
          estrutura_equipe_sugerida: executionEstimate.estruturaDescritiva,
          desconto_servicos_valor: formData.desconto_servicos_valor || 0,
          desconto_servicos_tipo: formData.desconto_servicos_tipo || 'percentual',
          desconto_materiais_valor: formData.desconto_materiais_valor || 0,
          desconto_materiais_tipo: formData.desconto_materiais_tipo || 'percentual',
        }

        if (quoteId) {
          try {
            await pb.collection('quotes').update(quoteId, quotePayload)
          } catch (_) {
            const newQ = await pb.collection('quotes').create(quotePayload)
            quoteId = newQ.id
          }
        } else {
          const newQ = await pb.collection('quotes').create(quotePayload)
          quoteId = newQ.id
        }

        // Atualizar itens do quote_items
        const oldItems = await pb.collection('quote_items').getFullList({
          filter: `orcamento = "${quoteId}"`,
        })
        for (const oldIt of oldItems) {
          await pb.collection('quote_items').delete(oldIt.id)
        }

        const flatSavedItems: any[] = []
        for (const env of environments) {
          // 1. Itens diretos do ambiente (livres por ambiente, sistema opcional)
          for (const it of env.directItems || []) {
            const hasContent =
              (it.nome && it.nome.trim() !== '') ||
              it.produtoId ||
              (it.preco && Number(it.preco) > 0) ||
              (it.subtotal && Number(it.subtotal) > 0)
            if (hasContent) {
              const payload = {
                orcamento: quoteId,
                ambiente: env.nome,
                grupo_nome: it.sistema_nome || 'Geral',
                sistema_id: it.sistema_id || null,
                sistema_nome: it.sistema_nome || '',
                produto: it.produtoId || null,
                nome_item: it.nome,
                quantidade: it.quantidade,
                preco_unitario: it.preco,
                desconto_percentual: it.desconto,
                subtotal: it.subtotal,
                tipo_item: it.tipo,
              }
              await pb.collection('quote_items').create(payload)
              flatSavedItems.push(payload)
            }
          }

          // 2. Itens estruturados em blocos de sistema do ambiente
          for (const sys of env.systems) {
            for (const it of sys.items) {
              const payload = {
                orcamento: quoteId,
                ambiente: env.nome,
                grupo_nome: sys.sistemaNome || it.sistema_nome || 'Geral',
                sistema_id: sys.sistemaId || it.sistema_id || null,
                sistema_nome: sys.sistemaNome || it.sistema_nome || '',
                produto: it.produtoId || null,
                nome_item: it.nome,
                quantidade: it.quantidade,
                preco_unitario: it.preco,
                desconto_percentual: it.desconto,
                subtotal: it.subtotal,
                tipo_item: it.tipo,
              }
              await pb.collection('quote_items').create(payload)
              flatSavedItems.push(payload)
            }
          }
        }

        const existingHistory = Array.isArray(loadedProposal?.historico_versoes)
          ? [...loadedProposal.historico_versoes]
          : []

        if (existingHistory.length === 0) {
          existingHistory.push({
            versao: targetVersion,
            data_alteracao: new Date().toISOString(),
            descricao_resumo: 'Versão inicial',
            valor: summary.totalGeral,
            numero: formData.numero,
          })
        }

        // Garantir que a proposta possua sempre um public_token estável e único
        const currentOrNewToken =
          loadedProposal?.public_token ||
          (typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID().replace(/-/g, '')
            : Math.random().toString(36).substring(2) + Date.now().toString(36))

        // Verificar se houve divergência da tabela resolvida para solicitar aprovação
        const isGestorOuAdmin = isAdmin || isGestor
        let finalOverride = formData.condicoes_override
        let finalStatusAprovacao: StatusAprovacaoCondicoes =
          formData.status_aprovacao_condicoes || 'nenhuma'
        let solicitanteId = formData.solicitante_aprovacao_id
        let solicitanteNome = formData.solicitante_aprovacao_nome
        let dataSolicitacao = formData.data_solicitacao_aprovacao
        let detalhesSolicitacao = formData.detalhes_solicitacao_condicoes

        // Se o cliente selecionado tiver tabela resolvida, checar se divergiu
        const currentCust = customers.find((c) => c.id === formData.cliente)
        const resolvedForCust = currentCust
          ? resolveTableForCustomerClassification(currentCust.classificacao, priceTablesList)
          : null

        const servDivergiu =
          resolvedForCust &&
          Number(formData.ajuste_servicos_percentual) !== Number(resolvedForCust.percentualServicos)
        const prodDivergiu =
          resolvedForCust &&
          Number(formData.ajuste_produtos_percentual) !== Number(resolvedForCust.percentualProdutos)
        const tabelaDivergiu =
          resolvedForCust &&
          resolvedForCust.table &&
          formData.tabela_preco_id !== resolvedForCust.table.id

        if (servDivergiu || prodDivergiu || tabelaDivergiu || formData.condicoes_override) {
          finalOverride = true
          if (isGestorOuAdmin) {
            // Admin ou Gestor aplicam direto sem pendência
            finalStatusAprovacao = 'aprovado'
            solicitanteId = user?.id || solicitanteId
            solicitanteNome = user?.name || user?.email || solicitanteNome
          } else {
            // Consultor sem poder de aprovação: registrar pendência caso ainda não esteja aprovado
            if (finalStatusAprovacao !== 'aprovado') {
              finalStatusAprovacao = 'pendente'
              solicitanteId = user?.id || solicitanteId
              solicitanteNome = user?.name || user?.email || 'Consultor Comercial'
              dataSolicitacao = dataSolicitacao || new Date().toISOString()
              detalhesSolicitacao = {
                tabela_anterior_id: resolvedForCust?.table?.id,
                tabela_anterior_nome: resolvedForCust?.nome,
                ajuste_servicos_anterior: resolvedForCust?.percentualServicos ?? 0,
                ajuste_produtos_anterior: resolvedForCust?.percentualProdutos ?? 0,
                motivo_solicitacao:
                  detalhesSolicitacao?.motivo_solicitacao ||
                  'Condições comerciais personalizadas solicitadas pelo consultor para tratativa comercial.',
              }
            }
          }
        }

        const proposalPayload: any = {
          numero: formData.numero,
          versao: targetVersion,
          historico_versoes: existingHistory,
          cliente: formData.cliente,
          endereco_execucao: formData.endereco_execucao || null,
          descricao: formData.descricao,
          valor: summary.totalGeral,
          data: formData.data,
          validade: formData.validade,
          status: formData.status,
          orcamento_origem: quoteId,
          contato_aos_cuidados: formData.contato_aos_cuidados,
          vendedor: formData.vendedor || null,
          meios_pagamento: formData.meios_pagamento,
          forma_pagamento_tipo: formData.forma_pagamento_tipo,
          forma_pagamento_detalhe: formData.forma_pagamento_detalhe,
          condicoes_garantia_texto: formData.condicoes_garantia_texto,
          observacoes_padrao_texto: formData.observacoes_padrao_texto,
          prazo_execucao: formData.prazo_execucao,
          prazos_agrupamento: formData.prazos_agrupamento,
          prazos_por_grupo: formData.prazos_por_grupo,
          tempo_estimado_horas: formData.tempo_estimado_editado
            ? Number(formData.tempo_estimado_manual_horas) || 0
            : executionEstimate.totalHoras,
          tempo_estimado_editado: formData.tempo_estimado_editado || false,
          tempo_estimado_manual_horas: Number(formData.tempo_estimado_manual_horas) || 0,
          estrutura_equipe_sugerida: executionEstimate.estruturaDescritiva,
          estrutura_equipe_manual: formData.estrutura_equipe_manual || '',
          ocultar_valores_servicos: formData.ocultar_valores_servicos,
          desconto_servicos_valor: formData.desconto_servicos_valor || 0,
          desconto_servicos_tipo: formData.desconto_servicos_tipo || 'percentual',
          desconto_materiais_valor: formData.desconto_materiais_valor || 0,
          desconto_materiais_tipo: formData.desconto_materiais_tipo || 'percentual',
          frete: Number(formData.frete) || 0,
          parcelas_json: formData.parcelas_json || [],
          public_token: currentOrNewToken,
          // Condições comerciais e precificação
          tabela_preco_id: formData.tabela_preco_id || null,
          tabela_preco_nome: formData.tabela_preco_nome || null,
          ajuste_servicos_percentual: Number(formData.ajuste_servicos_percentual) || 0,
          ajuste_produtos_percentual: Number(formData.ajuste_produtos_percentual) || 0,
          condicoes_override: finalOverride,
          status_aprovacao_condicoes: finalStatusAprovacao,
          solicitante_aprovacao_id: solicitanteId || null,
          solicitante_aprovacao_nome: solicitanteNome || null,
          data_solicitacao_aprovacao: dataSolicitacao || null,
          detalhes_solicitacao_condicoes: detalhesSolicitacao || null,
          aprovador_id: formData.aprovador_id || null,
          aprovador_nome: formData.aprovador_nome || null,
          data_decisao_aprovacao: formData.data_decisao_aprovacao || null,
          parecer_aprovacao: formData.parecer_aprovacao || null,
          contraproposta_json: formData.contraproposta_json || null,
        }

        if (isEditing && id) {
          try {
            savedProposal = await pb
              .collection('proposals')
              .update<ProposalModel>(id, proposalPayload)
          } catch (_) {
            savedProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload)
          }
          toast({ title: 'Proposta comercial atualizada com sucesso!' })
        } else {
          savedProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload)
          toast({ title: 'Proposta comercial salva com sucesso!' })
        }

        // Salvar snapshot da versão atualizada
        try {
          await saveProposalVersionSnapshot({
            proposalId: savedProposal.id,
            version: targetVersion,
            proposalNumber: formData.numero,
            proposalData: proposalPayload,
            items: flatSavedItems,
            totalValue: summary.totalGeral,
            userId: user?.id,
            observation: 'Versão atualizada',
          })
        } catch (snapErr) {
          console.error('Erro ao gravar snapshot da versão:', snapErr)
        }
      }

      // Se o status da proposta salva for 'Aceita', gerar automaticamente o financeiro a receber e o projeto de controle de custos
      if (formData.status === 'Aceita') {
        let finMsg = ''
        try {
          const finResult = await generateReceivablesForProposal(savedProposal, {
            customTotal: summary.totalGeral,
            custoMateriais: summary.totalProdutos,
            valorServicos: summary.totalServicos,
          })
          finMsg = finResult.message || ''
        } catch (finErr: any) {
          console.error('Erro ao gerar financeiro:', finErr)
        }

        try {
          const projResult = await generateProjectForAcceptedProposal(savedProposal, user?.id)
          if (projResult.generated) {
            toast({
              title: 'Proposta Aceita e Projeto Gerado!',
              description: `${projResult.message}${finMsg ? ` ${finMsg}` : ''}`,
            })
          } else {
            toast({
              title: 'Proposta Aceita!',
              description: finMsg || projResult.message,
            })
          }
        } catch (projErr: any) {
          console.error('Erro ao gerar projeto automático:', projErr)
          toast({
            title: 'Proposta Salva como Aceita!',
            description: finMsg || 'Registro atualizado.',
          })
        }
      } else if (formData.status === 'Em Andamento') {
        // Regra do Usuário (v0.0.93): ao colocar em "Em Andamento", abrir diálogo para escolher o técnico responsável
        setPendingSavedProposal(savedProposal)
        setTechEmAndamentoOpen(true)
        return
      }

      navigate('/propostas-contratos')
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao salvar a proposta.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedCustomer = customers.find((c) => c.id === formData.cliente) || null

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/propostas-contratos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <span>
                {isEditing
                  ? `Editar Proposta ${formatProposalNumberDisplay(formData.numero)}`
                  : 'Nova Proposta Comercial'}
              </span>
              <span className="bg-teal-100 border border-teal-300 text-teal-900 font-mono text-xs px-2 py-0.5 rounded font-bold">
                ver {formData.versao || '1.0'}
              </span>
              <Badge variant="outline" className="text-slate-600 bg-slate-100 text-xs">
                Orçamento Integrado
              </Badge>
            </h2>
            <p className="text-xs text-slate-500">
              Documento único com produtos, serviços, ambientes, meios e formas de pagamento fiéis
              ao modelo impresso.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* BOTÃO VARIAÇÕES DO PROJETO */}
          {isEditing && loadedProposal && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVariationConfirmOpen(true)}
              className="text-xs border-teal-300 bg-teal-50/80 hover:bg-teal-100 text-teal-900 font-bold shadow-2xs flex items-center gap-1.5"
              title="Gerar nova variação deste mesmo projeto preservando a versão atual intacta"
            >
              <Plus className="h-4 w-4 text-teal-700" />
              <span>Nova Variação (ver {nextCalculatedVersion})</span>
            </Button>
          )}

          {isEditing && loadedProposal && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDuplicateOpen(true)}
              className="text-xs border-slate-300 bg-white shadow-2xs font-medium text-slate-800"
              title="Duplicar proposta com novo número e opção de alterar cliente"
            >
              <Copy className="mr-1.5 h-3.5 w-3.5 text-slate-700" /> Duplicar Documento
            </Button>
          )}

          {isEditing &&
            loadedProposal &&
            (() => {
              const isPendenteAprovacao =
                formData.status_aprovacao_condicoes === 'pendente' ||
                formData.status_aprovacao_condicoes === 'contraproposta' ||
                formData.status_aprovacao_condicoes === 'negociacao'

              return (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPendenteAprovacao}
                    onClick={async () => {
                      if (isPendenteAprovacao) return
                      if (!loadedProposal.public_token) {
                        const generatedToken =
                          typeof crypto !== 'undefined' && crypto.randomUUID
                            ? crypto.randomUUID().replace(/-/g, '')
                            : Math.random().toString(36).substring(2) + Date.now().toString(36)
                        try {
                          const updated = await pb
                            .collection('proposals')
                            .update<ProposalModel>(loadedProposal.id, {
                              public_token: generatedToken,
                            })
                          setLoadedProposal(updated)
                        } catch (err) {
                          console.warn('Erro ao atualizar public_token da proposta:', err)
                        }
                      }
                      setEmailDialogOpen(true)
                    }}
                    className={`text-xs border-teal-300 bg-teal-50/70 hover:bg-teal-100 text-teal-900 font-semibold shadow-2xs flex items-center gap-1.5 ${
                      isPendenteAprovacao ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                    title={
                      isPendenteAprovacao
                        ? 'Pendência de aprovação de condições pelo gestor'
                        : 'Enviar Proposta por E-mail com anexo e link interativo'
                    }
                  >
                    <Mail className="h-3.5 w-3.5 text-teal-700" />
                    <span>Enviar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPendenteAprovacao}
                    onClick={async () => {
                      if (isPendenteAprovacao) return
                      if (!loadedProposal.public_token) {
                        const generatedToken =
                          typeof crypto !== 'undefined' && crypto.randomUUID
                            ? crypto.randomUUID().replace(/-/g, '')
                            : Math.random().toString(36).substring(2) + Date.now().toString(36)
                        try {
                          const updated = await pb
                            .collection('proposals')
                            .update<ProposalModel>(loadedProposal.id, {
                              public_token: generatedToken,
                            })
                          setLoadedProposal(updated)
                        } catch (err) {
                          console.warn('Erro ao atualizar public_token da proposta:', err)
                        }
                      }
                      setWhatsappShareOpen(true)
                    }}
                    className={`text-xs border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 font-semibold shadow-2xs flex items-center gap-1.5 ${
                      isPendenteAprovacao ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                    title={
                      isPendenteAprovacao
                        ? 'Pendência de aprovação de condições pelo gestor'
                        : 'Compartilhar proposta por WhatsApp com PDF e Link de Aceite/Recusa'
                    }
                  >
                    <Share2 className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Compartilhar</span>
                  </Button>
                </>
              )
            })()}

          {/* BOTÃO DE DESCONTOS (SERVIÇOS E MATERIAIS) */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDiscountsDialogOpen(true)}
            className={`text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors ${
              summary.totalDescontosBloco > 0
                ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
            title="Abrir quadro de descontos de Serviços e Materiais"
          >
            <Tag
              className={`h-3.5 w-3.5 ${summary.totalDescontosBloco > 0 ? 'text-rose-600' : 'text-slate-700'}`}
            />
            <span>Descontos</span>
            {summary.totalDescontosBloco > 0 && (
              <Badge
                variant="secondary"
                className="bg-rose-200 text-rose-900 text-[10px] px-1.5 py-0 font-mono font-bold"
              >
                -{formatCurrency(summary.totalDescontosBloco)}
              </Badge>
            )}
          </Button>

          {/* Botão Gerar Fatura (Item 2) */}
          {isEditing && canCreateInvoice && (
            <Button
              type="button"
              variant="outline"
              disabled={checkingInvoice}
              onClick={handleGerarFaturaForm}
              className="text-xs border-teal-300 bg-teal-50/70 hover:bg-teal-100 text-teal-900 font-semibold shadow-2xs"
              title="Gerar ou acessar fatura vinculada a esta proposta comercial"
            >
              {checkingInvoice ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin text-teal-700" />
                  Verificando...
                </>
              ) : (
                <>
                  <Receipt className="mr-1.5 h-3.5 w-3.5 text-teal-700" />
                  Gerar Fatura
                </>
              )}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
            className="text-xs border-slate-300 bg-white shadow-2xs font-medium text-slate-800"
          >
            <Eye className="mr-1.5 h-3.5 w-3.5 text-slate-700" /> Prévia / Imprimir PDF
          </Button>
          <Button
            type="button"
            disabled={saving || numberConflict}
            onClick={() => initiateSave()}
            className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-xs"
          >
            {saving ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-1.5 h-3.5 w-3.5" /> Salvar Proposta
              </>
            )}
          </Button>
        </div>
      </div>

      {/* BANNER DE VARIAÇÕES DO MESMO PROJETO: ATALHOS DIRETOS ENTRE TODAS AS VERSÕES VIVAS */}
      {isEditing && loadedProposal && (
        <div className="bg-gradient-to-r from-teal-50 via-teal-50/70 to-slate-50 border border-teal-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs font-bold text-xs">
              <GitBranch className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-900 text-xs">
                  Variações deste Projeto ({formatProposalNumberDisplay(formData.numero)})
                </span>
                <span className="text-[11px] text-teal-800 font-medium">
                  · {Math.max(siblingVersions.length, 1)}{' '}
                  {Math.max(siblingVersions.length, 1) === 1 ? 'opção ativa' : 'opções ativas'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Todas as variações são documentos vivos e independentes na listagem. Alterne entre
                elas abaixo:
              </p>
              {/* Links diretos para as variações irmãs */}
              <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                {siblingVersions.length > 0 ? (
                  siblingVersions.map((sib) => {
                    const isCurrent = sib.id === id
                    const sibVer = sib.versao || '1.0'
                    return (
                      <Link
                        key={sib.id}
                        to={`/propostas-contratos/${sib.id}/editar`}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold border transition-all ${
                          isCurrent
                            ? 'bg-teal-600 border-teal-700 text-white shadow-2xs ring-2 ring-teal-300'
                            : 'bg-white border-teal-200 text-teal-900 hover:bg-teal-100 hover:border-teal-300'
                        }`}
                      >
                        <span className="font-mono">ver {sibVer}</span>
                        <span className="text-[10px] opacity-80">
                          ({formatCurrency(sib.valor)})
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[9px] px-1 py-0 border-0 ${
                            isCurrent ? 'bg-teal-800 text-teal-100' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {sib.status || 'Rascunho'}
                        </Badge>
                        {isCurrent && <span className="text-[9px] font-bold">● Atual</span>}
                      </Link>
                    )
                  })
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold bg-teal-600 border-teal-700 text-white shadow-2xs">
                    <span className="font-mono">ver {formData.versao || '1.0'}</span>
                    <span className="text-[9px] font-bold">● Atual</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVariationConfirmOpen(true)}
              className="h-8 text-xs border-teal-300 bg-white text-teal-900 hover:bg-teal-50 font-medium shadow-2xs"
              title="Salvar alterações e gerar nova variação mantendo a atual intacta"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5 text-teal-700" />
              Gerar ver {nextCalculatedVersion}
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Coluna Principal do Formulário (2 colunas) */}
        <div className="lg:col-span-2 space-y-6">
          {/* BLOCO 1: DADOS DA PROPOSTA & CLIENTE */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-slate-700" />
                1. Identificação da Proposta & Dados do Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                    Número da Proposta
                  </Label>
                  <span className="text-[11px] sm:text-[10px] text-slate-500 font-mono font-semibold bg-slate-100 px-2 py-0.5 sm:px-1.5 sm:py-0.2 rounded">
                    ver {formData.versao || '1.0'}
                  </span>
                </div>
                <Input
                  value={formData.numero}
                  onChange={(e) => handleProposalNumberChange(e.target.value)}
                  className={`h-12 sm:h-9 text-sm sm:text-xs font-mono font-bold ${
                    numberConflict ? 'border-rose-500 bg-rose-50/50 text-rose-900' : ''
                  }`}
                  placeholder="001/26"
                />
                {numberConflict ? (
                  <p className="text-[11px] sm:text-[10px] text-rose-600 flex items-center gap-1 font-medium">
                    <AlertCircle className="h-3.5 w-3.5 sm:h-3 sm:w-3 shrink-0" />
                    Número já em uso por outra proposta.
                  </p>
                ) : (
                  <p className="text-[11px] sm:text-[10px] text-slate-400">
                    Formato NNN/AA (sequencial anual com reset a cada virada de ano). Editável com
                    checagem de duplicidade.
                  </p>
                )}{' '}
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                  Cliente Destinatário *
                </Label>
                <CustomerCombobox
                  customers={customers}
                  value={formData.cliente}
                  onChange={handleClientChange}
                  placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                  required
                />
              </div>

              {/* SELEÇÃO DE UNIDADE/ENDEREÇO QUANDO O CLIENTE POSSUI MAIS DE UMA UNIDADE */}
              <div className="sm:col-span-3">
                <ClientAddressSelector
                  clienteId={formData.cliente}
                  value={formData.endereco_execucao}
                  onChange={(addressId, addrObj) => {
                    setSelectedEnderecoExecucaoObj(addrObj || null)
                    setFormData((prev) => ({
                      ...prev,
                      endereco_execucao: addressId,
                      // Se a unidade possui um responsável local específico e o campo aos cuidados está vazio, sugere
                      contato_aos_cuidados:
                        prev.contato_aos_cuidados || addrObj?.contato_nome || '',
                    }))
                  }}
                  helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
                />
              </div>

              {/* AOS CUIDADOS DE */}
              <div className="sm:col-span-3 space-y-1.5 bg-slate-50 p-3.5 sm:p-3 rounded-xl sm:rounded-lg border border-slate-200">
                <Label className="text-xs sm:text-xs font-bold text-slate-800">
                  Aos cuidados de (Nome do Contato)
                </Label>
                <Input
                  value={formData.contato_aos_cuidados}
                  onChange={(e) =>
                    setFormData({ ...formData, contato_aos_cuidados: e.target.value })
                  }
                  placeholder="Ex: Eduardo de Vasconcelos Correia Annunciato"
                  className="h-12 sm:h-9 text-sm sm:text-xs bg-white font-medium"
                />
                <p className="text-[11px] sm:text-[10px] text-slate-500">
                  No documento impresso constará apenas: <strong>Aos cuidados de: [Nome]</strong>.
                </p>
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                  Assunto / Título da Proposta
                </Label>
                <Input
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  placeholder="Ex: Ampliação do sistema de CFTV (rev6)"
                  className="h-12 sm:h-9 text-sm sm:text-xs font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                  Data de Emissão
                </Label>
                <Input
                  type="date"
                  value={formData.data}
                  onChange={(e) => setFormData({ ...formData, data: e.target.value })}
                  className="h-12 sm:h-9 text-sm sm:text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                  Validade da Proposta
                </Label>
                <Input
                  type="date"
                  value={formData.validade}
                  onChange={(e) => setFormData({ ...formData, validade: e.target.value })}
                  className="h-12 sm:h-9 text-sm sm:text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: any) => setFormData({ ...formData, status: val })}
                >
                  <SelectTrigger className="h-12 sm:h-9 text-sm sm:text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Rascunho">Rascunho</SelectItem>
                    <SelectItem value="Enviada">Enviada</SelectItem>
                    <SelectItem value="Aceita">Aceita</SelectItem>
                    <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                    <SelectItem value="Concluída">Concluída</SelectItem>
                    <SelectItem value="Rejeitada">Rejeitada</SelectItem>
                    <SelectItem value="Contrato Gerado">Contrato Gerado</SelectItem>
                  </SelectContent>
                </Select>

                {/* Exibição do Aprovador da Proposta com Trilha de Auditoria Clicável */}
                {loadedProposal?.aprovador_nome && (
                  <div className="mt-1 pt-1 border-t border-slate-100 flex flex-col gap-0.5">
                    <div className="text-[10px] text-slate-500 flex items-center justify-between">
                      <span className="font-semibold text-slate-600">
                        {formData.status === 'Rejeitada' ? 'Recusada por:' : 'Aprovada por:'}
                      </span>
                      {loadedProposal.origem_aprovacao === 'link_publico_validado' && (
                        <span className="text-[9px] px-1 rounded bg-emerald-50 text-emerald-700 font-medium border border-emerald-200">
                          Validação por E-mail
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAuditTrailOpen(true)}
                      className="group text-left p-1.5 rounded-md hover:bg-teal-50/80 border border-transparent hover:border-teal-200 transition-colors"
                      title="Clique para ver a linha do tempo da aprovação"
                    >
                      <div className="text-xs font-bold text-teal-800 group-hover:text-teal-900 group-hover:underline flex items-center gap-1">
                        <span>{loadedProposal.aprovador_nome}</span>
                        <Clock className="h-3 w-3 text-teal-600 opacity-70 group-hover:opacity-100" />
                      </div>
                      {loadedProposal.aprovador_email && (
                        <div className="text-[10px] text-slate-500 font-mono">
                          {loadedProposal.aprovador_email}
                        </div>
                      )}
                      <div className="text-[9px] text-teal-600/90 mt-0.5 font-medium flex items-center gap-1">
                        Ver histórico da aprovação →
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* Consultor / Vendedor Responsável (Ajustado Item 3: informativo / titular do cliente) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                    Consultor / Vendedor que Atendeu
                  </Label>
                  {selectedCustomer?.vendedor_responsavel && (
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200"
                    >
                      Titular da Carteira:{' '}
                      {usersList.find((u) => u.id === selectedCustomer.vendedor_responsavel)
                        ?.name || 'Definido no Cliente'}
                    </Badge>
                  )}
                </div>
                <Select
                  value={formData.vendedor || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, vendedor: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-12 sm:h-9 text-sm sm:text-xs">
                    <SelectValue placeholder="Vendedor que elaborou a venda..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum vendedor direto</SelectItem>
                    {usersList.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name || u.email}{' '}
                        {u.email === 'rogeriodelfrate@gmail.com' ? '(Admin/Consultor)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-slate-500">
                  Nota: A apuração de comissões considera prioritariamente o{' '}
                  <strong>Vendedor Responsável</strong> cadastrado na ficha do Cliente.
                </p>
              </div>
            </CardContent>
          </Card>
          {/* BLOCO 2: DESCRIÇÃO DO PROJETO / INFORMAÇÕES BÁSICAS / OBSERVAÇÕES */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-slate-700" />
                2. Descrição do Projeto / Informações Básicas
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Aparece logo abaixo dos dados do cliente no modelo impresso oficial.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Observações / Escopo</Label>
              <Textarea
                value={formData.observacoes_padrao_texto}
                onChange={(e) =>
                  setFormData({ ...formData, observacoes_padrao_texto: e.target.value })
                }
                placeholder="Ex: Câmeras no perímetro e pontos cegos&#10;Atualização de valores&#10;Substituição de DVRs..."
                className="text-xs min-h-[90px] font-mono leading-relaxed"
              />
            </CardContent>
          </Card>
          {/* BLOCO 3: AMBIENTES, SISTEMAS E PRODUTOS/SERVIÇOS (TABELAS DE VALORES) */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-900" />
                <h3 className="text-sm font-bold text-slate-900">
                  3. Ambientes & Sistemas ({environments.length}{' '}
                  {environments.length === 1 ? 'ambiente' : 'ambientes'})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {environmentsList.length > 0 && (
                  <Select
                    onValueChange={(val) => {
                      if (val) {
                        const envObj = environmentsList.find((e) => e.id === val)
                        addEnvironment(envObj?.nome)
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white border-slate-300 w-44">
                      <SelectValue placeholder="+ Sugestão de Local..." />
                    </SelectTrigger>
                    <SelectContent>
                      {environmentsList.map((env) => (
                        <SelectItem key={env.id} value={env.id}>
                          {env.nome} {env.tipo ? `(${env.tipo})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Button
                  type="button"
                  onClick={() => addEnvironment()}
                  size="sm"
                  variant="outline"
                  className="text-xs border-slate-300 text-slate-800 bg-white shadow-2xs"
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Ambiente
                </Button>
              </div>
            </div>

            {environments.map((env, envIdx) => (
              <Card key={env.id} className="border-slate-300 shadow-sm overflow-hidden">
                <div className="bg-slate-100/95 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(envIdx)}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      {env.collapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </button>
                    <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                      Ambiente {envIdx + 1}:
                    </span>
                    <Input
                      value={env.nome}
                      onChange={(e) => updateEnvironmentName(envIdx, e.target.value)}
                      placeholder="Ex: Portaria / Guarita, Garagem, Perímetro..."
                      className="h-11 sm:h-8 text-sm sm:text-xs font-bold bg-white w-full sm:max-w-xs text-slate-900"
                    />
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <span className="font-mono text-xs font-semibold text-teal-900 bg-teal-50 px-2 py-1 rounded border border-teal-200">
                      Subtotal:{' '}
                      {formatCurrency(
                        (env.directItems || []).reduce((acc, it) => acc + (it.subtotal || 0), 0),
                      )}
                    </span>

                    {environments.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeEnvironment(envIdx)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        title="Remover Ambiente"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {!env.collapsed && (
                  <CardContent className="p-3 sm:p-4 space-y-3">
                    {/* LISTA ÚNICA E PLANA DE ITENS DO AMBIENTE */}
                    <div className="space-y-2">
                      {(env.directItems || []).length === 0 ? (
                        <div className="py-4 px-4 text-center border border-dashed border-slate-200 rounded-lg text-slate-500 text-xs bg-slate-50/50">
                          Nenhum item adicionado a este ambiente ainda. Utilize o seletor abaixo
                          para incluir produtos ou serviços.
                        </div>
                      ) : (
                        (env.directItems || []).map((it, itIdx) => {
                          const currentSysObj = it.sistema_id
                            ? systemsList.find((s) => s.id === it.sistema_id)
                            : null
                          const currentSysName = it.sistema_nome || currentSysObj?.nome || ''
                          const currentSysCor = currentSysObj?.cor || '#0284c7'

                          return (
                            <div
                              key={itIdx}
                              className="bg-white p-3 sm:p-2 rounded-xl sm:rounded-lg border border-slate-200 shadow-2xs sm:grid sm:grid-cols-12 sm:gap-2.5 sm:items-center text-xs hover:border-slate-300 transition-colors"
                            >
                              {/* ========================================================
                                  LAYOUT DESKTOP (sm: ≥640px) - GRID EM LINHA ÚNICA
                                  Elemento dominante: Foto + Descrição + Tipo Badge + Dropdown de Sistema (sm:col-span-7)
                                  ======================================================== */}
                              <div className="hidden sm:flex sm:col-span-7 items-center gap-2 min-w-0">
                                {it.foto_url ? (
                                  <SafeProductImage
                                    src={it.foto_url}
                                    alt={it.nome}
                                    className="h-8 w-8 rounded-md border border-slate-200 object-cover shrink-0"
                                    fallbackClassName="h-8 w-8 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"
                                    iconSize="sm"
                                  />
                                ) : (
                                  <div
                                    className={`h-8 w-8 rounded-md flex items-center justify-center shrink-0 border text-[10px] ${
                                      it.tipo === 'servico'
                                        ? 'bg-purple-50 border-purple-200 text-purple-700'
                                        : 'bg-teal-50 border-teal-200 text-teal-700'
                                    }`}
                                    title={
                                      it.tipo === 'servico' ? 'Serviço Prestado' : 'Produto Físico'
                                    }
                                  >
                                    {it.tipo === 'servico' ? (
                                      <Wrench className="h-3.5 w-3.5" />
                                    ) : (
                                      <Package className="h-3.5 w-3.5" />
                                    )}
                                  </div>
                                )}

                                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                                  <Input
                                    value={it.nome}
                                    onChange={(e) =>
                                      updateDirectItem(envIdx, itIdx, {
                                        nome: e.target.value,
                                      })
                                    }
                                    placeholder="Descrição do item no ambiente..."
                                    className="h-8 text-xs bg-white font-medium flex-1 min-w-0"
                                  />
                                  <Badge
                                    variant="outline"
                                    className={`text-[9px] px-1.5 py-0.5 h-5 font-semibold shrink-0 uppercase border ${
                                      it.tipo === 'servico'
                                        ? 'border-purple-300 text-purple-800 bg-purple-50'
                                        : 'border-teal-300 text-teal-800 bg-teal-50'
                                    }`}
                                  >
                                    {it.tipo === 'servico' ? 'Serv' : 'Prod'}
                                  </Badge>

                                  {/* Botão de classificação por sistema (DropdownMenu) */}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <button
                                        type="button"
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border shrink-0 transition-colors max-w-[130px] truncate ${
                                          currentSysName
                                            ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                                            : 'bg-slate-50/70 border-dashed border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                        }`}
                                        title={`Classificação de sistema: ${currentSysName || 'Sem sistema (Geral)'}`}
                                      >
                                        {currentSysName ? (
                                          <span
                                            className="h-2 w-2 rounded-full shrink-0"
                                            style={{ backgroundColor: currentSysCor }}
                                          />
                                        ) : (
                                          <Boxes className="h-3 w-3 text-slate-400 shrink-0" />
                                        )}
                                        <span className="truncate">
                                          {currentSysName || 'Sem sistema'}
                                        </span>
                                      </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="start" className="w-52">
                                      <DropdownMenuLabel className="text-[11px] font-semibold text-slate-500 uppercase">
                                        Classificar Sistema
                                      </DropdownMenuLabel>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() =>
                                          updateDirectItem(envIdx, itIdx, {
                                            sistema_id: '',
                                            sistema_nome: '',
                                          })
                                        }
                                        className="text-xs flex items-center justify-between"
                                      >
                                        <span className="italic text-slate-600">
                                          Sem sistema (Geral)
                                        </span>
                                        {!currentSysName && (
                                          <Check className="h-3.5 w-3.5 text-teal-600" />
                                        )}
                                      </DropdownMenuItem>
                                      {systemsList.map((s) => (
                                        <DropdownMenuItem
                                          key={s.id}
                                          onClick={() =>
                                            updateDirectItem(envIdx, itIdx, {
                                              sistema_id: s.id,
                                              sistema_nome: s.nome,
                                            })
                                          }
                                          className="text-xs flex items-center justify-between"
                                        >
                                          <div className="flex items-center gap-2 truncate">
                                            <span
                                              className="h-2 w-2 rounded-full shrink-0"
                                              style={{ backgroundColor: s.cor || '#0284c7' }}
                                            />
                                            <span className="truncate">{s.nome}</span>
                                          </div>
                                          {(it.sistema_id === s.id ||
                                            currentSysName === s.nome) && (
                                            <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                                          )}
                                        </DropdownMenuItem>
                                      ))}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>

                              {/* Desktop sm:col-span-5: Qtd + Unit + Subtotal + Excluir */}
                              <div className="hidden sm:flex sm:col-span-5 items-center justify-end gap-2">
                                <MobileQuantityStepper
                                  value={it.quantidade}
                                  min={0.01}
                                  step={1}
                                  unitLabel={it.unidade}
                                  onChange={(newQty) =>
                                    updateDirectItem(envIdx, itIdx, {
                                      quantidade: newQty,
                                    })
                                  }
                                />

                                <div className="flex items-center gap-1 shrink-0 w-20">
                                  <div className="relative flex-1">
                                    <Input
                                      type="number"
                                      inputMode="decimal"
                                      step="0.01"
                                      min="0"
                                      value={isNaN(it.preco) || it.preco === 0 ? '' : it.preco}
                                      onChange={(e) => {
                                        const val =
                                          e.target.value === '' ? 0 : parseFloat(e.target.value)
                                        updateDirectItem(envIdx, itIdx, {
                                          preco: isNaN(val) ? 0 : val,
                                        })
                                      }}
                                      placeholder="0,00"
                                      title="Preço unitário editável"
                                      className="h-8 px-1.5 text-xs bg-white text-right font-mono font-semibold"
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0 w-20">
                                  <div className="relative flex-1">
                                    <Input
                                      type="number"
                                      inputMode="decimal"
                                      step="0.01"
                                      min="0"
                                      value={
                                        isNaN(it.subtotal) || it.subtotal === 0 ? '' : it.subtotal
                                      }
                                      onChange={(e) => {
                                        const newSub =
                                          e.target.value === '' ? 0 : parseFloat(e.target.value)
                                        const safeSub = isNaN(newSub) ? 0 : Math.max(0, newSub)
                                        const qty = it.quantidade > 0 ? it.quantidade : 1
                                        const recalculatedPreco =
                                          Math.round((safeSub / qty) * 100) / 100
                                        updateDirectItem(envIdx, itIdx, {
                                          preco: recalculatedPreco,
                                          subtotal: safeSub,
                                        })
                                      }}
                                      placeholder="0,00"
                                      title="Subtotal editável do item (atualiza o preço unitário proporcional)"
                                      className="h-8 px-1.5 text-xs bg-white text-right font-mono font-bold text-slate-900 border-slate-300"
                                    />
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => removeDirectItem(envIdx, itIdx)}
                                    className="h-8 w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                    title="Remover item do ambiente"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>

                              {/* ========================================================
                                  LAYOUT MOBILE (sm:hidden, ≤768px / celular)
                                  Ergonomia Agenda Boa: informações bem distribuídas,
                                  sem corte de texto e com valores unitário e total 100% visíveis.
                                  ======================================================== */}
                              <div className="sm:hidden space-y-2.5">
                                {/* LINHA 1 (Topo Mobile): Foto + Nome completo do Item (Textarea auto-ajustável ou Input) + Excluir */}
                                <div className="flex items-start gap-2">
                                  {it.foto_url ? (
                                    <SafeProductImage
                                      src={it.foto_url}
                                      alt={it.nome}
                                      className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0 mt-0.5"
                                      fallbackClassName="h-10 w-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5"
                                      iconSize="md"
                                    />
                                  ) : (
                                    <div
                                      className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${
                                        it.tipo === 'servico'
                                          ? 'bg-purple-50 border-purple-200 text-purple-700'
                                          : 'bg-teal-50 border-teal-200 text-teal-700'
                                      }`}
                                      title={
                                        it.tipo === 'servico'
                                          ? 'Serviço Prestado'
                                          : 'Produto Físico'
                                      }
                                    >
                                      {it.tipo === 'servico' ? (
                                        <Wrench className="h-4 w-4" />
                                      ) : (
                                        <Package className="h-4 w-4" />
                                      )}
                                    </div>
                                  )}

                                  {/* Nome COMPLETO do item com quebra de linha natural (textarea sem truncar) */}
                                  <div className="flex-1 min-w-0">
                                    <textarea
                                      rows={2}
                                      value={it.nome}
                                      onChange={(e) =>
                                        updateDirectItem(envIdx, itIdx, {
                                          nome: e.target.value,
                                        })
                                      }
                                      placeholder="Descrição completa do item..."
                                      className="w-full text-xs font-semibold text-slate-900 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-lg p-2 resize-none focus:outline-hidden leading-snug"
                                    />
                                  </div>

                                  {/* Botão de Excluir ergonômico no topo direito */}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => removeDirectItem(envIdx, itIdx)}
                                    className="h-9 w-9 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg shrink-0 -mr-1"
                                    title="Remover item do ambiente"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>

                                {/* LINHA 2 (Metadados Mobile): Badge Tipo + Botão Classificar Sistema */}
                                <div className="flex items-center gap-2 pl-0.5">
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] px-2 py-0.5 h-6 font-semibold shrink-0 uppercase border ${
                                      it.tipo === 'servico'
                                        ? 'border-purple-300 text-purple-800 bg-purple-50'
                                        : 'border-teal-300 text-teal-800 bg-teal-50'
                                    }`}
                                  >
                                    {it.tipo === 'servico' ? 'Serviço' : 'Produto'}
                                  </Badge>

                                  {/* Botão de classificação por sistema na linha do item (recurso elogiado pelo usuário) */}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <button
                                        type="button"
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border shrink-0 transition-colors max-w-[220px] truncate ${
                                          currentSysName
                                            ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                                            : 'bg-slate-50/70 border-dashed border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                        }`}
                                        title={`Classificação de sistema: ${currentSysName || 'Sem sistema (Geral)'}`}
                                      >
                                        {currentSysName ? (
                                          <span
                                            className="h-2.5 w-2.5 rounded-full shrink-0"
                                            style={{ backgroundColor: currentSysCor }}
                                          />
                                        ) : (
                                          <Boxes className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                        )}
                                        <span className="truncate">
                                          {currentSysName || 'Sem sistema'}
                                        </span>
                                      </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="start" className="w-56">
                                      <DropdownMenuLabel className="text-[11px] font-semibold text-slate-500 uppercase">
                                        Classificar Sistema
                                      </DropdownMenuLabel>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() =>
                                          updateDirectItem(envIdx, itIdx, {
                                            sistema_id: '',
                                            sistema_nome: '',
                                          })
                                        }
                                        className="text-xs flex items-center justify-between"
                                      >
                                        <span className="italic text-slate-600">
                                          Sem sistema (Geral)
                                        </span>
                                        {!currentSysName && (
                                          <Check className="h-3.5 w-3.5 text-teal-600" />
                                        )}
                                      </DropdownMenuItem>
                                      {systemsList.map((s) => (
                                        <DropdownMenuItem
                                          key={s.id}
                                          onClick={() =>
                                            updateDirectItem(envIdx, itIdx, {
                                              sistema_id: s.id,
                                              sistema_nome: s.nome,
                                            })
                                          }
                                          className="text-xs flex items-center justify-between"
                                        >
                                          <div className="flex items-center gap-2 truncate">
                                            <span
                                              className="h-2 w-2 rounded-full shrink-0"
                                              style={{ backgroundColor: s.cor || '#0284c7' }}
                                            />
                                            <span className="truncate">{s.nome}</span>
                                          </div>
                                          {(it.sistema_id === s.id ||
                                            currentSysName === s.nome) && (
                                            <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                                          )}
                                        </DropdownMenuItem>
                                      ))}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>

                                {/* LINHA 3 (Valores e Quantidade Mobile): Stepper QTD + Unitário + Total sem cortes */}
                                <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                                  {/* Stepper de Quantidade com largura e alvos generosos */}
                                  <div className="flex items-center justify-between gap-2 bg-slate-50/60 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[11px] uppercase font-bold text-slate-600">
                                      Quantidade:
                                    </span>
                                    <MobileQuantityStepper
                                      value={it.quantidade}
                                      min={0.01}
                                      step={1}
                                      unitLabel={it.unidade}
                                      onChange={(newQty) =>
                                        updateDirectItem(envIdx, itIdx, {
                                          quantidade: newQty,
                                        })
                                      }
                                    />
                                  </div>

                                  {/* Grid com 2 colunas amplas: Unitário e Total (ambos com espaço suficiente para exibição completa) */}
                                  <div className="grid grid-cols-2 gap-2">
                                    {/* Preço Unitário */}
                                    <div className="bg-slate-50/60 p-2 rounded-lg border border-slate-100 space-y-1">
                                      <span className="text-[10px] uppercase font-bold text-slate-500 block">
                                        Unitário (R$)
                                      </span>
                                      <Input
                                        type="number"
                                        inputMode="decimal"
                                        step="0.01"
                                        min="0"
                                        value={isNaN(it.preco) || it.preco === 0 ? '' : it.preco}
                                        onChange={(e) => {
                                          const val =
                                            e.target.value === '' ? 0 : parseFloat(e.target.value)
                                          updateDirectItem(envIdx, itIdx, {
                                            preco: isNaN(val) ? 0 : val,
                                          })
                                        }}
                                        placeholder="0,00"
                                        title="Preço unitário editável"
                                        className="h-10 text-sm bg-white text-right font-mono font-semibold px-2 border-slate-300"
                                      />
                                    </div>

                                    {/* Subtotal da Linha */}
                                    <div className="bg-teal-50/40 p-2 rounded-lg border border-teal-100 space-y-1">
                                      <span className="text-[10px] uppercase font-bold text-teal-800 block">
                                        Total (R$)
                                      </span>
                                      <Input
                                        type="number"
                                        inputMode="decimal"
                                        step="0.01"
                                        min="0"
                                        value={
                                          isNaN(it.subtotal) || it.subtotal === 0 ? '' : it.subtotal
                                        }
                                        onChange={(e) => {
                                          const newSub =
                                            e.target.value === '' ? 0 : parseFloat(e.target.value)
                                          const safeSub = isNaN(newSub) ? 0 : Math.max(0, newSub)
                                          const qty = it.quantidade > 0 ? it.quantidade : 1
                                          const recalculatedPreco =
                                            Math.round((safeSub / qty) * 100) / 100
                                          updateDirectItem(envIdx, itIdx, {
                                            preco: recalculatedPreco,
                                            subtotal: safeSub,
                                          })
                                        }}
                                        placeholder="0,00"
                                        title="Subtotal editável do item (atualiza o preço unitário proporcional)"
                                        className="h-10 text-sm bg-white text-right font-mono font-bold text-slate-900 px-2 border-teal-300 focus:border-teal-500"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>

                    {/* BARRA DE ADICIONAR NOVO ITEM AO AMBIENTE */}
                    {(() => {
                      const currentDirectTab = getActiveTabForEnvDirect(envIdx)
                      const showBothTabs = tipoOperacao === 'Ambos'

                      // Produtos filtrados por natureza
                      const directPhysicalProducts = allPhysicalProducts
                      const directServiceProducts = allServicesProducts
                      const activeDirectProducts =
                        currentDirectTab === 'servicos'
                          ? directServiceProducts
                          : directPhysicalProducts

                      return (
                        <div className="space-y-2 pt-2 border-t border-slate-200 bg-slate-50/70 p-2 sm:p-2.5 rounded-lg border">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {/* Seletor visual de natureza: Produtos Físicos vs Serviços Prestados */}
                            {showBothTabs && (
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-tight">
                                  Adicionar ao ambiente:
                                </span>
                                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setActiveTabForEnvDirect(envIdx, 'produtos')}
                                    className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                                      currentDirectTab === 'produtos'
                                        ? 'bg-teal-700 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    <Package className="h-3.5 w-3.5" />
                                    <span>Produto Físico</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTabForEnvDirect(envIdx, 'servicos')}
                                    className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                                      currentDirectTab === 'servicos'
                                        ? 'bg-purple-700 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    <Wrench className="h-3.5 w-3.5" />
                                    <span>Serviço Prestado</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Combobox de inclusão */}
                          <div className="flex items-center gap-2">
                            <ProductCombobox
                              key={`direct-combobox-${envIdx}-${currentDirectTab}`}
                              products={activeDirectProducts}
                              allProducts={activeDirectProducts}
                              onSelectProduct={(pId) => addDirectItemToEnv(envIdx, pId)}
                              placeholder={
                                currentDirectTab === 'servicos'
                                  ? `+ Adicionar serviço em ${env.nome}...`
                                  : `+ Adicionar produto/equipamento em ${env.nome}...`
                              }
                              className="w-full max-w-xl"
                              extraAction={{
                                label:
                                  currentDirectTab === 'servicos'
                                    ? '+ Inserir Serviço Avulso no Ambiente...'
                                    : '+ Inserir Produto Avulso no Ambiente...',
                                onSelect: () =>
                                  addManualDirectItemToEnv(
                                    envIdx,
                                    currentDirectTab === 'servicos' ? 'servico' : 'produto',
                                  ),
                              }}
                            />
                          </div>
                        </div>
                      )
                    })()}
                  </CardContent>
                )}
              </Card>
            ))}
          </div>
          {/* BLOCO 4: TEMPO ESTIMADO DE EXECUÇÃO & CRONOGRAMA */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-teal-600" />
                    4. Tempo de Execução & Equipe
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Soma automática das unidades de serviço com estimativa editável e estrutura de
                    equipe sugerida.
                  </CardDescription>
                </div>
                {formData.tempo_estimado_editado ? (
                  <Badge
                    variant="outline"
                    className="border-amber-400 bg-amber-50 text-amber-900 text-xs w-fit"
                  >
                    Editado manualmente
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-teal-300 bg-teal-50 text-teal-900 text-xs w-fit"
                  >
                    Soma automática das unidades
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Resumo da estimativa somada dos serviços */}
              <div className="p-3.5 bg-slate-50/80 rounded-lg border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-500 block uppercase">
                    Tempo Calculado do Catálogo
                  </span>
                  <div className="text-base font-black text-slate-900 flex items-center gap-2">
                    <span>{executionEstimate.formatado}</span>
                    <span className="text-xs font-normal text-slate-500 font-mono">
                      ({executionEstimate.totalHoras}h decimais)
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {executionEstimate.itensComTempoContabilizados > 0
                      ? `${executionEstimate.itensComTempoContabilizados} serviço(s) com tempo unitário`
                      : 'Serviços sem tempo cadastrado = 0h'}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-500 block uppercase">
                    Estrutura de Equipe Sugerida
                  </span>
                  <div className="text-sm font-bold text-teal-950">
                    {executionEstimate.estruturaDescritiva}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Ponderada pela quantidade de serviços inseridos
                  </p>
                </div>

                <div className="space-y-1 md:border-l md:border-slate-200 md:pl-3">
                  <span className="text-[11px] font-semibold text-slate-500 block uppercase">
                    Tempo Final Confirmado
                  </span>
                  <div className="text-base font-black text-teal-700 flex items-center gap-1.5">
                    <span>
                      {formData.tempo_estimado_editado
                        ? formatHorasMinutos(Number(formData.tempo_estimado_manual_horas) || 0)
                        : executionEstimate.formatado}
                    </span>
                    {formData.tempo_estimado_editado && (
                      <span className="text-[10px] bg-amber-100 text-amber-900 font-bold px-1.5 py-0.5 rounded">
                        Manual
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Este valor acompanhará a proposta oficial
                  </p>
                </div>
              </div>

              {/* Controles de confirmação e edição da estimativa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start pt-1">
                <div className="space-y-2 p-3 bg-white border border-slate-200 rounded-md">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-800">
                      Ajustar Tempo Estimado (Horas)
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Checkbox
                        id="check-tempo-manual"
                        checked={formData.tempo_estimado_editado}
                        onCheckedChange={(checked) => {
                          const isManual = Boolean(checked)
                          setFormData((prev) => ({
                            ...prev,
                            tempo_estimado_editado: isManual,
                            tempo_estimado_manual_horas: isManual
                              ? prev.tempo_estimado_manual_horas || executionEstimate.totalHoras
                              : 0,
                          }))
                        }}
                      />
                      <label
                        htmlFor="check-tempo-manual"
                        className="text-xs text-slate-700 font-medium cursor-pointer"
                      >
                        Editar manualmente
                      </label>
                    </div>
                  </div>

                  {formData.tempo_estimado_editado ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          step="0.25"
                          min="0"
                          value={formData.tempo_estimado_manual_horas ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0
                            setFormData((prev) => ({
                              ...prev,
                              tempo_estimado_manual_horas: val,
                            }))
                          }}
                          placeholder="Ex: 3.5"
                          className="h-9 text-xs font-mono font-bold w-32"
                        />
                        <span className="text-xs font-semibold text-slate-700">
                          horas (
                          {formatHorasMinutos(Number(formData.tempo_estimado_manual_horas) || 0)})
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        Use ponto para frações: 1.5 = 1h 30min; 0.75 = 45min; 8 = 8h.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between py-1 text-xs text-slate-600">
                      <span>
                        Usando soma automática dos serviços ({executionEstimate.formatado})
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            tempo_estimado_editado: true,
                            tempo_estimado_manual_horas: executionEstimate.totalHoras,
                          }))
                        }}
                        className="h-6 text-[11px] text-teal-700 hover:text-teal-900"
                      >
                        Personalizar
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2 p-3 bg-white border border-slate-200 rounded-md">
                  <Label className="text-xs font-bold text-slate-800">
                    Estrutura de Equipe (Opcional)
                  </Label>
                  <Input
                    value={formData.estrutura_equipe_manual}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, estrutura_equipe_manual: e.target.value }))
                    }
                    placeholder={`Sugerida: ${executionEstimate.estruturaDescritiva}`}
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-slate-500">
                    Deixe em branco para usar a estrutura calculada automaticamente.
                  </p>
                </div>
              </div>

              {/* Prazo de Execução & Cronograma */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs sm:text-xs font-semibold text-slate-700">
                        {formData.prazos_por_grupo && formData.prazos_por_grupo.length > 0
                          ? 'Prazo Total de Execução (Soma Automática ou Livre)'
                          : 'Prazo de Execução (Dias / Texto)'}
                      </Label>
                      {formData.prazos_por_grupo && formData.prazos_por_grupo.length > 0 && (
                        <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.2 rounded">
                          Por {formData.prazos_agrupamento === 'sistema' ? 'Sistemas' : 'Ambientes'}
                        </span>
                      )}
                    </div>
                    <Input
                      value={formData.prazo_execucao}
                      onChange={(e) => setFormData({ ...formData, prazo_execucao: e.target.value })}
                      placeholder={
                        formData.prazos_por_grupo && formData.prazos_por_grupo.length > 0
                          ? 'Calculado pela soma dos grupos ou digite aqui'
                          : 'Ex: 30 dias corridos após a aprovação'
                      }
                      className="h-12 sm:h-9 text-sm sm:text-xs font-medium"
                    />
                    <p className="text-[11px] sm:text-[10px] text-slate-500">
                      Exibido no documento oficial e PDF. Se houver prazos por grupo abaixo, o total
                      é a soma deles.
                    </p>
                  </div>

                  <div className="space-y-1.5 bg-amber-50/70 border border-amber-200 p-3.5 sm:p-3 rounded-xl sm:rounded-md">
                    <Label className="text-xs sm:text-xs font-semibold text-amber-950 block">
                      Previsão de Início (Texto Fixo Oficial)
                    </Label>
                    <div className="text-sm sm:text-xs font-bold text-amber-900 flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 sm:h-2 sm:w-2 rounded-full bg-amber-500 inline-block" />
                      Início: A combinar
                    </div>
                    <p className="text-[11px] sm:text-[10px] text-amber-800/80">
                      Este texto é exibido automaticamente ao lado do prazo no documento oficial.
                    </p>
                  </div>
                </div>

                {/* Seção discreta e compacta: Prazo por Ambiente ou Sistema */}
                {(() => {
                  // Descobre os nomes únicos de ambientes e de sistemas a partir dos itens do formulário
                  const ambientesDisponiveis: string[] = []
                  const sistemasDisponiveis: string[] = []

                  environments.forEach((env) => {
                    const eNome = (env.nome || '').trim() || 'Geral'
                    if (!ambientesDisponiveis.includes(eNome)) ambientesDisponiveis.push(eNome)
                    ;(env.directItems || []).forEach((it) => {
                      const sNome = (it.sistema_nome || '').trim()
                      if (sNome && !sistemasDisponiveis.includes(sNome))
                        sistemasDisponiveis.push(sNome)
                    })
                    ;(env.systems || []).forEach((sys) => {
                      const sNome = (sys.sistemaNome || '').trim()
                      if (sNome && !sistemasDisponiveis.includes(sNome))
                        sistemasDisponiveis.push(sNome)
                    })
                  })

                  const tipoAgrup = formData.prazos_agrupamento || 'ambiente'
                  const listaNomes =
                    tipoAgrup === 'sistema' ? sistemasDisponiveis : ambientesDisponiveis
                  const gruposAtuais = Array.isArray(formData.prazos_por_grupo)
                    ? formData.prazos_por_grupo
                    : []

                  const handleMudarTipoAgrup = (novoTipo: 'ambiente' | 'sistema') => {
                    const novosNomes =
                      novoTipo === 'sistema' ? sistemasDisponiveis : ambientesDisponiveis
                    // Mantém valores existentes quando os nomes baterem
                    const mapeados = novosNomes.map((nome) => {
                      const anterior = gruposAtuais.find((g) => g.nome === nome)
                      return anterior || { nome, prazo: '', dias: 0 }
                    })

                    // Recalcula total com os grupos preservados para o novo agrupamento
                    const preenchidos = mapeados.filter((g) => g.prazo && g.prazo.trim() !== '')
                    let novoTotal = formData.prazo_execucao
                    if (preenchidos.length > 0) {
                      const temNum = preenchidos.every(
                        (g) => typeof g.dias === 'number' && g.dias > 0,
                      )
                      if (temNum) {
                        const soma = preenchidos.reduce((acc, g) => acc + (g.dias || 0), 0)
                        novoTotal = `${soma} ${soma === 1 ? 'dia útil' : 'dias úteis'}`
                      } else {
                        let somaExtraida = 0
                        let todosExtraidos = true
                        for (const g of preenchidos) {
                          const m = String(g.prazo || '').match(/(\d+)/)
                          if (m) somaExtraida += parseInt(m[1], 10)
                          else {
                            todosExtraidos = false
                            break
                          }
                        }
                        if (todosExtraidos && somaExtraida > 0) {
                          novoTotal = `${somaExtraida} ${somaExtraida === 1 ? 'dia útil' : 'dias úteis'}`
                        } else {
                          novoTotal = preenchidos.map((g) => g.prazo).join(' + ')
                        }
                      }
                    }

                    setFormData((prev) => ({
                      ...prev,
                      prazos_agrupamento: novoTipo,
                      prazos_por_grupo: mapeados,
                      prazo_execucao: novoTotal,
                    }))
                  }

                  const handleAtualizarPrazoGrupo = (nome: string, prazoTexto: string) => {
                    // Extrai número de dias se presente
                    const match = prazoTexto.match(/(\d+)/)
                    const diasNum = match ? parseInt(match[1], 10) : 0

                    const novosGrupos = listaNomes.map((n) => {
                      if (n === nome) {
                        return { nome: n, prazo: prazoTexto, dias: diasNum }
                      }
                      const existente = gruposAtuais.find((g) => g.nome === n)
                      return existente || { nome: n, prazo: '', dias: 0 }
                    })

                    // Recalcula o prazo total somando os grupos
                    const preenchidos = novosGrupos.filter((g) => g.prazo && g.prazo.trim() !== '')
                    let novoTotal = formData.prazo_execucao
                    if (preenchidos.length > 0) {
                      const temNum = preenchidos.every(
                        (g) => typeof g.dias === 'number' && g.dias > 0,
                      )
                      if (temNum) {
                        const soma = preenchidos.reduce((acc, g) => acc + (g.dias || 0), 0)
                        novoTotal = `${soma} ${soma === 1 ? 'dia útil' : 'dias úteis'}`
                      } else {
                        let somaExtraida = 0
                        let todosExtraidos = true
                        for (const g of preenchidos) {
                          const m = String(g.prazo || '').match(/(\d+)/)
                          if (m) somaExtraida += parseInt(m[1], 10)
                          else {
                            todosExtraidos = false
                            break
                          }
                        }
                        if (todosExtraidos && somaExtraida > 0) {
                          novoTotal = `${somaExtraida} ${somaExtraida === 1 ? 'dia útil' : 'dias úteis'}`
                        } else {
                          novoTotal = preenchidos.map((g) => g.prazo).join(' + ')
                        }
                      }
                    }

                    setFormData((prev) => ({
                      ...prev,
                      prazo_execucao: novoTotal,
                      prazos_por_grupo: novosGrupos,
                    }))
                  }

                  return (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Label className="text-xs font-bold text-slate-800">
                            Prazo por Etapas:
                          </Label>
                          <span className="text-[11px] text-slate-500">
                            (escolha agrupar por Ambiente ou por Sistema)
                          </span>
                        </div>

                        {/* Seletor simples e compacto Ambiente | Sistema */}
                        <div className="inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5 text-xs shadow-2xs">
                          <button
                            type="button"
                            onClick={() => handleMudarTipoAgrup('ambiente')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                              tipoAgrup === 'ambiente'
                                ? 'bg-blue-900 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                          >
                            Ambiente
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMudarTipoAgrup('sistema')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                              tipoAgrup === 'sistema'
                                ? 'bg-blue-900 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                          >
                            Sistema
                          </button>
                        </div>
                      </div>

                      {listaNomes.length === 0 ? (
                        <p className="text-[11px] text-slate-500 italic">
                          Nenhum {tipoAgrup === 'sistema' ? 'sistema' : 'ambiente'} identificado nos
                          itens da proposta.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                          {listaNomes.map((nome) => {
                            const grupoVal = gruposAtuais.find((g) => g.nome === nome)
                            const valPrazo = grupoVal?.prazo || ''
                            return (
                              <div
                                key={nome}
                                className="bg-white border border-slate-200 rounded-md p-2 flex flex-col gap-1 shadow-2xs"
                              >
                                <span
                                  className="text-[11px] font-bold text-slate-800 truncate"
                                  title={nome}
                                >
                                  {nome}
                                </span>
                                <Input
                                  value={valPrazo}
                                  onChange={(e) => handleAtualizarPrazoGrupo(nome, e.target.value)}
                                  placeholder="Ex: 5 dias úteis"
                                  className="h-7 text-xs bg-slate-50 font-medium"
                                />
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            </CardContent>
          </Card>
          {/* BLOCO 5: CONDIÇÕES COMERCIAIS (MEIOS E FORMAS DE PAGAMENTO) */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-slate-700" />
                5. Condições Comerciais (Meios e Formas de Pagamento)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Dois espaços distintos: selecione múltiplos meios de pagamento e uma opção de forma
                de pagamento.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-5">
              {/* ESPAÇO 1: MEIOS DE PAGAMENTO (SELEÇÃO MÚLTIPLA) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                    Meios de Pagamento (Seleção Múltipla)
                  </Label>
                  <Link
                    to="/configuracoes"
                    className="text-[11px] text-teal-700 hover:text-teal-900 underline"
                  >
                    Gerenciar meios em Configurações
                  </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 bg-slate-50 rounded-lg border border-slate-200">
                  {availableMeios.map((meio) => {
                    const isChecked = formData.meios_pagamento.includes(meio)
                    return (
                      <label
                        key={meio}
                        className={`flex items-center gap-2 p-2 rounded border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-blue-50 border-blue-300 text-blue-950 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                        }`}
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleMeioPagamento(meio)}
                        />
                        <span className="truncate">{meio}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* CONTROLES DO NOVO MODELO FINANCEIRO (FRENTE C) */}
              {/* Controle de Liquidação Fiscal: NF-e + NFS-e juntas ou separadas */}
              <div className="space-y-2.5 p-3.5 bg-indigo-50/60 rounded-lg border border-indigo-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <Label className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <FileSpreadsheet className="h-4 w-4 text-indigo-700" />
                      Liquidação Fiscal das Faturas (NF-e Materiais + NFS-e Serviços)
                    </Label>
                    <p className="text-[11px] text-indigo-800/80">
                      Defina como as faturas de produtos e serviços serão pagas pelo cliente no
                      fluxo financeiro.
                    </p>
                  </div>
                  <Select
                    value={formData.modo_pagamento_fiscal}
                    onValueChange={(val: 'juntas' | 'separadas') =>
                      setFormData({ ...formData, modo_pagamento_fiscal: val })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs bg-white border-indigo-300 w-full sm:w-64 font-semibold text-indigo-950">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="juntas">NF-e + NFS-e JUNTAS (Um só pagamento)</SelectItem>
                      <SelectItem value="separadas">
                        NF-e + NFS-e SEPARADAS (Registros individuais)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Opções específicas para Cartão de Crédito (se selecionado) */}
              {formData.meios_pagamento.includes('Cartão de Crédito') && (
                <div className="space-y-3 p-3.5 bg-amber-50/60 rounded-lg border border-amber-200">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-amber-700" />
                      Regras de Cartão de Crédito &amp; Antecipação
                    </Label>
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-white border-amber-300 text-amber-900 font-semibold"
                    >
                      Fluxo Financeiro
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-amber-900">
                        Modalidade de Recebimento
                      </Label>
                      <Select
                        value={formData.cartao_modalidade}
                        onValueChange={(val: 'parcelado' | 'antecipado') =>
                          setFormData({ ...formData, cartao_modalidade: val })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-white border-amber-300">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="parcelado">
                            Vencimentos Individuais por Parcela
                          </SelectItem>
                          <SelectItem value="antecipado">
                            Antecipação Total (Data Única com Taxa)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {formData.cartao_modalidade === 'antecipado' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold text-amber-900">
                            Taxa de Antecipação (%)
                          </Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            value={formData.taxa_antecipacao_percentual || ''}
                            onChange={(e) => {
                              const taxa = parseFloat(e.target.value) || 0
                              const tot = summary.totalGeral
                              const liq = Math.round(tot * (1 - taxa / 100) * 100) / 100
                              setFormData({
                                ...formData,
                                taxa_antecipacao_percentual: taxa,
                                valor_antecipado_liquido: liq,
                              })
                            }}
                            placeholder="Ex: 3.5"
                            className="h-8 text-xs bg-white font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold text-amber-900">
                            Valor Líquido
                          </Label>
                          <div className="h-8 px-2 flex items-center bg-white border border-amber-300 rounded text-xs font-bold font-mono text-emerald-800">
                            {formatCurrency(
                              formData.taxa_antecipacao_percentual > 0
                                ? Math.round(
                                    summary.totalGeral *
                                      (1 - formData.taxa_antecipacao_percentual / 100) *
                                      100,
                                  ) / 100
                                : summary.totalGeral,
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center text-xs text-amber-800 pt-5">
                        <span>
                          As parcelas serão alocadas no fluxo em suas datas de vencimento
                          individuais.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ESPAÇO 2: FORMAS DE PAGAMENTO (UMA OPÇÃO) */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <Label className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                  Formas de Pagamento (Uma Opção)
                </Label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-slate-700">Opção Selecionada</Label>
                    <Select
                      value={formData.forma_pagamento_tipo}
                      onValueChange={(val) =>
                        setFormData({
                          ...formData,
                          forma_pagamento_tipo: val,
                          forma_pagamento_detalhe: '',
                        })
                      }
                    >
                      <SelectTrigger className="h-12 sm:h-9 text-sm sm:text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="À Vista">À Vista</SelectItem>
                        <SelectItem value="Faturado _____ dias">Faturado em _____ dias</SelectItem>
                        <SelectItem value="Parcelas _____">Parcelas (a cada 30 dias)</SelectItem>
                        <SelectItem value="50% Sinal + 50% ao Término">
                          50% Sinal + 50% ao Término
                        </SelectItem>
                        <SelectItem value="Sinal (30% a 50%) + Parcelas (2 a 5)">
                          Sinal + Parcelas
                        </SelectItem>
                        <SelectItem value="Locação (12, 24, 36, 48, 60 meses)">
                          Locação ______ meses (CFTV)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Campos Dinâmicos da Forma de Pagamento */}
                  <div className="space-y-1.5">
                    {formData.forma_pagamento_tipo === 'Faturado _____ dias' && (
                      <div className="space-y-1.5 p-2.5 bg-amber-50/50 border border-amber-200 rounded-md">
                        <Label className="text-xs font-semibold text-slate-800">
                          Faturamento em _____ dias
                        </Label>
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min={1}
                            max={365}
                            value={formData.forma_pagamento_detalhe || '30'}
                            onChange={(e) =>
                              setFormData({ ...formData, forma_pagamento_detalhe: e.target.value })
                            }
                            placeholder="30"
                            className="h-9 text-xs font-mono font-bold w-28 bg-white"
                          />
                          <span className="text-xs text-slate-600 font-medium">
                            dias após aceite e NF
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Esta quantidade de dias será descrita na proposta impressa e gerará a
                          fatura com vencimento para {formData.forma_pagamento_detalhe || 30} dias.
                        </p>
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === 'Parcelas _____' && (
                      <div className="space-y-1.5 p-2.5 bg-amber-50/50 border border-amber-200 rounded-md">
                        <Label className="text-xs font-semibold text-slate-800">
                          Quantidade de Parcelas
                        </Label>
                        <Select
                          value={formData.forma_pagamento_detalhe || '3x'}
                          onValueChange={(val) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: val })
                          }
                        >
                          <SelectTrigger className="h-9 text-xs bg-white font-medium">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="2x">2 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="3x">3 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="4x">4 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="5x">5 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="6x">6 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="10x">10 parcelas (a cada 30 dias)</SelectItem>
                            <SelectItem value="12x">12 parcelas (a cada 30 dias)</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-[10px] text-slate-500">
                          O valor total será dividido em parcelas mensais iguais sucessivas.
                        </p>
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === 'Sinal (30% a 50%) + Parcelas (2 a 5)' && (
                      <div className="space-y-2.5 p-2.5 bg-amber-50/50 border border-amber-200 rounded-md">
                        <Label className="text-xs font-semibold text-slate-800">
                          Definir Sinal e Quantidade de Parcelas
                        </Label>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600 block">
                              Sinal (%)
                            </span>
                            <Select
                              value={(() => {
                                const match =
                                  formData.forma_pagamento_detalhe.match(/(\d{1,2})\s*%/)
                                return match ? `${match[1]}%` : '30%'
                              })()}
                              onValueChange={(pct) => {
                                const matchParc = formData.forma_pagamento_detalhe.match(
                                  /(\d+)\s*(?:x|vezes|parcelas?)/i,
                                )
                                const parc = matchParc ? matchParc[1] : '3'
                                setFormData({
                                  ...formData,
                                  forma_pagamento_detalhe: `Sinal de ${pct} + ${parc} parcelas mensais`,
                                })
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs bg-white font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="20%">20% de Sinal</SelectItem>
                                <SelectItem value="30%">30% de Sinal</SelectItem>
                                <SelectItem value="40%">40% de Sinal</SelectItem>
                                <SelectItem value="50%">50% de Sinal</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600 block">
                              Nº Parcelas
                            </span>
                            <Select
                              value={(() => {
                                const matchParc = formData.forma_pagamento_detalhe.match(
                                  /(\d+)\s*(?:x|vezes|parcelas?)/i,
                                )
                                return matchParc ? `${matchParc[1]}x` : '3x'
                              })()}
                              onValueChange={(parcStr) => {
                                const matchPct =
                                  formData.forma_pagamento_detalhe.match(/(\d{1,2})\s*%/)
                                const pct = matchPct ? matchPct[1] : '30'
                                const parc = parcStr.replace('x', '')
                                setFormData({
                                  ...formData,
                                  forma_pagamento_detalhe: `Sinal de ${pct}% + ${parc} parcelas mensais`,
                                })
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs bg-white font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="2x">2 parcelas</SelectItem>
                                <SelectItem value="3x">3 parcelas</SelectItem>
                                <SelectItem value="4x">4 parcelas</SelectItem>
                                <SelectItem value="5x">5 parcelas</SelectItem>
                                <SelectItem value="6x">6 parcelas</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="text-[11px] font-medium text-blue-950 bg-white p-2 rounded border border-slate-200">
                          {formData.forma_pagamento_detalhe || 'Sinal de 30% + 3 parcelas mensais'}
                        </div>
                      </div>
                    )}

                    {formData.forma_pagamento_tipo.startsWith('Locação') && (
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-slate-700">
                          Prazo de Locação (Meses)
                        </Label>
                        <Select
                          value={formData.forma_pagamento_detalhe || '36'}
                          onValueChange={(val) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: val })
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="12">12 meses</SelectItem>
                            <SelectItem value="24">24 meses</SelectItem>
                            <SelectItem value="36">36 meses</SelectItem>
                            <SelectItem value="48">48 meses</SelectItem>
                            <SelectItem value="60">60 meses</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === '50% Sinal + 50% ao Término' && (
                      <div className="pt-5 text-xs text-slate-500 italic">
                        50% de entrada no aceite e 50% na conclusão da obra.
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === 'À Vista' && (
                      <div className="pt-5 text-xs text-slate-500 italic">
                        Pagamento à vista na entrega do serviço.
                      </div>
                    )}
                  </div>
                </div>

                {/* Sub-bloco: Parcelas Editáveis (persistidas em parcelas_json) */}
                <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <CalendarDays className="h-4 w-4 text-slate-700" />
                        Cronograma / Tabela de Parcelas (Opcional)
                      </Label>
                      <p className="text-[11px] text-slate-500">
                        Informe as parcelas com número, vencimento e valor. Aparecerão na proposta e
                        no PDF.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          // Gerar 2 ou 3 parcelas automaticamente com base no total
                          const total = summary.totalGeral
                          const qtd = 3
                          const valorBase = Math.round((total / qtd) * 100) / 100
                          const hoje = new Date()
                          const geradas = Array.from({ length: qtd }, (_, i) => {
                            const d = new Date(hoje)
                            d.setDate(d.getDate() + (i + 1) * 30)
                            const val =
                              i === qtd - 1
                                ? Math.round((total - valorBase * (qtd - 1)) * 100) / 100
                                : valorBase
                            return {
                              numero: i + 1,
                              vencimento: d.toISOString().slice(0, 10),
                              valor: Math.max(0, val),
                            }
                          })
                          setFormData((prev) => ({ ...prev, parcelas_json: geradas }))
                        }}
                        className="h-7 text-xs border-slate-300"
                        title="Gerar 3 parcelas iguais automaticamente com vencimentos a cada 30 dias"
                      >
                        <Calculator className="h-3.5 w-3.5 mr-1 text-slate-600" />
                        Sugerir 3x
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const nextNum = (formData.parcelas_json?.length || 0) + 1
                          const lastDate = formData.parcelas_json?.length
                            ? new Date(
                                formData.parcelas_json[formData.parcelas_json.length - 1]
                                  .vencimento || new Date(),
                              )
                            : new Date()
                          lastDate.setDate(lastDate.getDate() + 30)
                          setFormData((prev) => ({
                            ...prev,
                            parcelas_json: [
                              ...(prev.parcelas_json || []),
                              {
                                numero: nextNum,
                                vencimento: lastDate.toISOString().slice(0, 10),
                                valor: 0,
                              },
                            ],
                          }))
                        }}
                        className="h-7 text-xs bg-slate-50 border-slate-300 font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Adicionar Parcela
                      </Button>
                    </div>
                  </div>

                  {formData.parcelas_json && formData.parcelas_json.length > 0 ? (
                    <div className="space-y-2">
                      <div className="overflow-x-auto border border-slate-200 rounded-md bg-white">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                              <th className="py-2 px-3 w-16 text-center">Nº</th>
                              <th className="py-2 px-3">Vencimento</th>
                              <th className="py-2 px-3 text-right">Valor (R$)</th>
                              <th className="py-2 px-3 w-12 text-center">Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {formData.parcelas_json.map((p, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/50">
                                <td className="py-1.5 px-3 text-center font-bold text-slate-700">
                                  {p.numero || idx + 1}ª
                                </td>
                                <td className="py-1.5 px-3">
                                  <Input
                                    type="date"
                                    value={p.vencimento ? p.vencimento.slice(0, 10) : ''}
                                    onChange={(e) => {
                                      const val = e.target.value
                                      setFormData((prev) => {
                                        const list = [...(prev.parcelas_json || [])]
                                        list[idx] = { ...list[idx], vencimento: val }
                                        return { ...prev, parcelas_json: list }
                                      })
                                    }}
                                    className="h-7 text-xs max-w-[150px]"
                                  />
                                </td>
                                <td className="py-1.5 px-3 text-right">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={p.valor || ''}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0
                                      setFormData((prev) => {
                                        const list = [...(prev.parcelas_json || [])]
                                        list[idx] = { ...list[idx], valor: val }
                                        return { ...prev, parcelas_json: list }
                                      })
                                    }}
                                    className="h-7 text-xs text-right max-w-[140px] ml-auto font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-3 text-center">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => {
                                      setFormData((prev) => {
                                        const list = (prev.parcelas_json || [])
                                          .filter((_, i) => i !== idx)
                                          .map((item, i) => ({ ...item, numero: i + 1 }))
                                        return { ...prev, parcelas_json: list }
                                      })
                                    }}
                                    className="h-7 w-7 text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Somatório das parcelas e aviso não bloqueante de divergência */}
                      {(() => {
                        const somaParcelas =
                          Math.round(
                            (formData.parcelas_json || []).reduce(
                              (acc, cur) => acc + (Number(cur.valor) || 0),
                              0,
                            ) * 100,
                          ) / 100
                        const totalGeral = Math.round(summary.totalGeral * 100) / 100
                        const diferenca =
                          Math.round(Math.abs(somaParcelas - totalGeral) * 100) / 100
                        const diverge = diferenca > 0.05

                        return (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-500">Soma das Parcelas:</span>
                              <span className="font-bold font-mono text-slate-800">
                                {formatCurrency(somaParcelas)}
                              </span>
                              <span className="text-slate-400">/ Total:</span>
                              <span className="font-bold font-mono text-slate-900">
                                {formatCurrency(totalGeral)}
                              </span>
                            </div>

                            {diverge && (
                              <div className="flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded text-[11px]">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                <span>
                                  Atenção: A soma das parcelas diverge do Total em{' '}
                                  {formatCurrency(diferenca)} (aviso informativo, gravação
                                  permitida).
                                </span>
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic bg-slate-50 p-2.5 rounded border border-dashed border-slate-200">
                      Nenhuma parcela individual configurada. A condição seguirá a forma selecionada
                      acima.
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          {/* BLOCO 6: GARANTIA */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-slate-700" />
                6. Condições de Garantia
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              <Input
                value={formData.condicoes_garantia_texto}
                onChange={(e) =>
                  setFormData({ ...formData, condicoes_garantia_texto: e.target.value })
                }
                placeholder="Deixe em branco para usar o padrão oficial (12 meses para equipamentos e 90 dias serviços)"
                className="h-12 sm:h-9 text-sm sm:text-xs"
              />
            </CardContent>
          </Card>{' '}
        </div>

        {/* Coluna Lateral: Resumo de Valores e Ações (1 coluna) */}
        <div className="space-y-6 sticky top-20">
          <Card className="border-slate-300 shadow-md bg-white">
            <CardHeader className="bg-slate-100 border-b border-slate-200 pb-3">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Resumo da Proposta
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Serviços / Mão de Obra:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalServicos)}
                </span>
              </div>
              {summary.descontoServicosCalculado > 0 && (
                <div className="flex items-center justify-between text-slate-500 text-[11px] pl-2 border-l-2 border-rose-300">
                  <span>
                    Desconto em Serviços (
                    {formData.desconto_servicos_tipo === 'percentual'
                      ? `${formData.desconto_servicos_valor}%`
                      : 'R$'}
                    ):
                  </span>
                  <span className="font-mono font-bold text-rose-600">
                    - {formatCurrency(summary.descontoServicosCalculado)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-slate-600">
                <span>Produtos & Materiais:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalProdutos)}
                </span>
              </div>
              {summary.descontoMateriaisCalculado > 0 && (
                <div className="flex items-center justify-between text-slate-500 text-[11px] pl-2 border-l-2 border-rose-300">
                  <span>
                    Desconto em Materiais (
                    {formData.desconto_materiais_tipo === 'percentual'
                      ? `${formData.desconto_materiais_valor}%`
                      : 'R$'}
                    ):
                  </span>
                  <span className="font-mono font-bold text-rose-600">
                    - {formatCurrency(summary.descontoMateriaisCalculado)}
                  </span>
                </div>
              )}

              {summary.totalDescontos > 0 && (
                <div className="flex items-center justify-between text-slate-600 pt-1 border-t border-slate-100">
                  <span className="font-medium">Total de Descontos:</span>
                  <span className="font-bold text-rose-600 font-mono">
                    - {formatCurrency(summary.totalDescontos)}
                  </span>
                </div>
              )}

              {/* Rótulo Subtotal (produtos + serviços) */}
              <div className="flex items-center justify-between text-slate-700 pt-2 border-t border-slate-200 font-medium">
                <span>Subtotal:</span>
                <span className="font-bold font-mono text-slate-900">
                  {formatCurrency(summary.subtotalGeral)}
                </span>
              </div>

              {/* Bloco 1.2: Badge da Tabela Resolvida e Percentuais com Ação de Override */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-1 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Condições Comerciais
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConditionsOverrideOpen(true)}
                    className="h-6 text-[11px] text-teal-800 hover:text-teal-900 hover:bg-teal-50 px-2 py-0 font-semibold"
                  >
                    Ajustar Condições
                  </Button>
                </div>

                <div className="bg-slate-50 border border-slate-200/90 rounded-lg p-2.5 text-xs space-y-1.5">
                  {/* Seletor rápido / explícito de tabela diretamente no resumo da proposta */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] uppercase font-bold text-slate-500">
                        Tabela Aplicada:
                      </Label>
                      {formData.condicoes_override && (
                        <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] px-1.5 py-0 font-semibold">
                          Override
                        </Badge>
                      )}
                    </div>
                    <select
                      value={formData.tabela_preco_id || ''}
                      onChange={(e) => {
                        const targetId = e.target.value
                        const tbl = priceTablesList.find((t) => t.id === targetId)
                        if (tbl) {
                          const sPerc = Number(tbl.percentual_servicos) || 0
                          const pPerc = Number(tbl.percentual_produtos) || 0

                          // Se for consultor, gera pendência de aprovação da troca da tabela
                          if (!isAdmin && !isGestor) {
                            setFormData((prev) => ({
                              ...prev,
                              tabela_preco_id: tbl.id,
                              tabela_preco_nome: tbl.nome,
                              ajuste_servicos_percentual: sPerc,
                              ajuste_produtos_percentual: pPerc,
                              condicoes_override: true,
                              status_aprovacao_condicoes: 'pendente',
                              data_solicitacao_aprovacao: new Date().toISOString(),
                              solicitante_aprovacao_id: user?.id,
                              solicitante_aprovacao_nome: user?.name || user?.email || 'Consultor',
                              detalhes_solicitacao_condicoes: {
                                tabela_anterior_id: prev.tabela_preco_id,
                                tabela_anterior_nome: prev.tabela_preco_nome,
                                ajuste_servicos_anterior: prev.ajuste_servicos_percentual,
                                ajuste_produtos_anterior: prev.ajuste_produtos_percentual,
                                motivo_solicitacao: `Troca direta da tabela para "${tbl.nome}" pelo consultor.`,
                              },
                            }))
                            toast({
                              title: 'Tabela alterada (Aprovação pendente)',
                              description:
                                'A troca da tabela foi registrada e aguarda autorização de um gestor.',
                            })
                          } else {
                            // Gestor/Admin aplica direto sem pendência
                            setFormData((prev) => ({
                              ...prev,
                              tabela_preco_id: tbl.id,
                              tabela_preco_nome: tbl.nome,
                              ajuste_servicos_percentual: sPerc,
                              ajuste_produtos_percentual: pPerc,
                              condicoes_override: true,
                              status_aprovacao_condicoes: 'aprovado',
                            }))
                            toast({
                              title: `Tabela "${tbl.nome}" aplicada!`,
                              description: 'Percentuais atualizados diretamente na proposta.',
                            })
                          }
                        }
                      }}
                      className="w-full h-7 rounded border border-slate-300 bg-white px-2 py-0 text-xs font-semibold text-slate-800 shadow-2xs focus:ring-1 focus:ring-teal-600"
                    >
                      <option value="">(Tabela Oficial Padrão)</option>
                      {priceTablesList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome} (Serv {t.percentual_servicos || 0}% / Prod{' '}
                          {t.percentual_produtos || 0}%)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="text-[11px] text-slate-600 flex items-center gap-3 font-mono">
                    <span>
                      Serviços:{' '}
                      <strong
                        className={
                          (formData.ajuste_servicos_percentual || 0) < 0
                            ? 'text-rose-600'
                            : (formData.ajuste_servicos_percentual || 0) > 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                        }
                      >
                        {(formData.ajuste_servicos_percentual || 0) > 0
                          ? `+${formData.ajuste_servicos_percentual}%`
                          : `${formData.ajuste_servicos_percentual || 0}%`}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Produtos:{' '}
                      <strong
                        className={
                          (formData.ajuste_produtos_percentual || 0) < 0
                            ? 'text-rose-600'
                            : (formData.ajuste_produtos_percentual || 0) > 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                        }
                      >
                        {(formData.ajuste_produtos_percentual || 0) > 0
                          ? `+${formData.ajuste_produtos_percentual}%`
                          : `${formData.ajuste_produtos_percentual || 0}%`}
                      </strong>
                    </span>
                  </div>

                  {formData.status_aprovacao_condicoes === 'pendente' && (
                    <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 p-1.5 rounded flex items-center gap-1.5 font-medium">
                      <AlertCircle className="h-3 w-3 shrink-0 text-amber-600" />
                      <span>Aguardando deliberação da gerência comercial</span>
                    </div>
                  )}
                  {formData.status_aprovacao_condicoes === 'contraproposta' && (
                    <div className="text-[10px] text-purple-900 bg-purple-50 border border-purple-200 p-1.5 rounded flex items-center justify-between font-medium">
                      <span>Contraproposta recebida do gestor</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="link"
                        onClick={() => setConditionsOverrideOpen(true)}
                        className="h-5 p-0 text-[10px] text-purple-800 font-bold underline"
                      >
                        Ver resposta
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Campo Frete (BRL, default 0, linha oculta se zero no documento) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-slate-700">
                  <span className="flex items-center gap-1 font-medium">
                    <Truck className="h-3.5 w-3.5 text-slate-600" />
                    Frete / Transporte:
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-slate-400">R$</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.frete || ''}
                      placeholder="0,00"
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          frete: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="h-7 w-24 text-right font-mono text-xs"
                    />
                  </div>
                </div>
                {summary.frete > 0 && (
                  <div className="flex items-center justify-between text-slate-600 text-[11px] pl-2 border-l-2 border-amber-300">
                    <span>Frete Adicionado:</span>
                    <span className="font-mono font-semibold text-amber-800">
                      + {formatCurrency(summary.frete)}
                    </span>
                  </div>
                )}
              </div>

              {/* Total destacado substituindo antigo Investimento Total */}
              <div className="pt-3 border-t-2 border-slate-900 flex items-center justify-between bg-slate-50 p-2.5 rounded-md">
                <div className="flex flex-col">
                  <span className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    Total
                  </span>
                  {summary.frete > 0 && (
                    <span className="text-[10px] text-slate-500">
                      Inclui frete ({formatCurrency(summary.frete)})
                    </span>
                  )}
                </div>
                <span className="text-xl font-black text-slate-900 font-mono">
                  {formatCurrency(summary.totalGeral)}
                </span>
              </div>

              {/* Opção do Item 3: Ocultar valores individuais dos serviços no documento impresso/PDF */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5 bg-slate-50 p-2.5 rounded-md border">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="toggle-hide-service-values"
                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Ocultar valores dos serviços no documento
                  </Label>
                  <Switch
                    id="toggle-hide-service-values"
                    checked={formData.ocultar_valores_servicos}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, ocultar_valores_servicos: checked }))
                    }
                  />
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  Exibe apenas quantidades no documento/impressão, mantendo somente o valor total
                  final dos serviços. Todos os valores continuam visíveis na tela de edição.
                </p>
              </div>

              <div className="pt-4 space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDiscountsDialogOpen(true)}
                  className={`w-full text-xs h-9 border font-semibold flex items-center justify-center gap-1.5 ${
                    summary.totalDescontosBloco > 0
                      ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5 text-rose-600" />
                  <span>
                    {summary.totalDescontosBloco > 0
                      ? `Descontos Aplicados (-${formatCurrency(summary.totalDescontosBloco)})`
                      : 'Aplicar Descontos (% ou R$)'}
                  </span>
                </Button>
                <Button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  variant="outline"
                  className="w-full text-xs h-9 border-slate-300 bg-white"
                >
                  <Eye className="mr-2 h-3.5 w-3.5" /> Ver Documento / Imprimir
                </Button>
                <Button
                  type="button"
                  disabled={saving || numberConflict}
                  onClick={() => initiateSave()}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs h-10 shadow"
                >
                  <Save className="mr-2 h-4 w-4" /> Salvar Proposta Comercial
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Confirmação de Versão ao Salvar Alteração (Salvar Proposta com modificações) */}
      <SaveVersionConfirmDialog
        open={versionConfirmOpen}
        onOpenChange={setVersionConfirmOpen}
        currentVersion={formData.versao || '1.0'}
        nextVersion={nextCalculatedVersion}
        proposalNumber={formData.numero}
        saving={saving}
        onSaveKeepVersion={() => executeSave(formData.versao || '1.0', false)}
        onSaveNewVersion={() => executeSave(nextCalculatedVersion, true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {/* Modal Exclusivo de Confirmação para Criação de Nova Variação (Botão "Nova Variação") */}
      <SaveVersionConfirmDialog
        open={variationConfirmOpen}
        onOpenChange={setVariationConfirmOpen}
        currentVersion={formData.versao || '1.0'}
        nextVersion={nextCalculatedVersion}
        proposalNumber={formData.numero}
        saving={saving}
        variationOnly={true}
        onSaveNewVersion={() => executeSave(nextCalculatedVersion, true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {/* Hall de Versões (Histórico completo com visualização e restauração) */}
      {loadedProposal && (
        <ProposalVersionHistoryDialog
          open={historyOpen}
          onOpenChange={(op) => {
            setHistoryOpen(op)
            if (!op && loadedProposal) {
              listProposalVersions(loadedProposal.id)
                .then((vl) => setVersionCount(Math.max(vl.length, 1)))
                .catch(() => {})
            }
          }}
          proposal={loadedProposal}
          customers={customers}
          onVersionRestored={(newProp) => {
            setFormData((prev) => ({
              ...prev,
              versao: newProp.versao,
            }))
            window.location.reload()
          }}
        />
      )}

      {/* Modal de Duplicação a partir do Formulário */}
      {loadedProposal && (
        <DuplicateProposalDialog
          open={duplicateOpen}
          onOpenChange={setDuplicateOpen}
          proposal={loadedProposal}
          customers={customers}
          onSuccess={(duplicated) => {
            navigate(`/propostas-contratos/${duplicated.id}/editar`)
          }}
        />
      )}

      {/* Modal de Envio por E-mail */}
      {loadedProposal && (
        <ProposalEmailDialog
          open={emailDialogOpen}
          onOpenChange={setEmailDialogOpen}
          proposal={{
            ...loadedProposal,
            ...formData,
            status_aprovacao_condicoes:
              formData.status_aprovacao_condicoes as StatusAprovacaoCondicoes,
            valor: summary.totalGeral,
          }}
          onSuccess={async () => {
            if (id) {
              const reloaded = await pb.collection('proposals').getOne<ProposalModel>(id, {
                expand: 'cliente,orcamento_origem,vendedor',
              })
              setLoadedProposal(reloaded)
              setFormData((prev) => ({
                ...prev,
                status: reloaded.status || prev.status,
              }))
            }
          }}
        />
      )}

      {/* Modal de Compartilhamento WhatsApp */}
      {loadedProposal && (
        <WhatsAppShareDialog
          open={whatsappShareOpen}
          onOpenChange={setWhatsappShareOpen}
          proposal={{
            ...loadedProposal,
            ...formData,
            status_aprovacao_condicoes:
              formData.status_aprovacao_condicoes as StatusAprovacaoCondicoes,
            valor: summary.totalGeral,
          }}
          client={selectedCustomer}
          onPrintPdf={() => setPreviewOpen(true)}
        />
      )}

      {/* Modal de Override de Condições Comerciais Pontuais */}
      <ProposalConditionsOverrideDialog
        open={conditionsOverrideOpen}
        onOpenChange={setConditionsOverrideOpen}
        tables={priceTablesList}
        currentTableId={formData.tabela_preco_id}
        currentServicosPercent={formData.ajuste_servicos_percentual}
        currentProdutosPercent={formData.ajuste_produtos_percentual}
        statusAprovacao={formData.status_aprovacao_condicoes}
        detalhesSolicitacao={formData.detalhes_solicitacao_condicoes}
        contrapropostaJson={formData.contraproposta_json}
        isGestor={isAdmin || isGestor}
        onApplyOverride={(data) => {
          setFormData((prev) => ({
            ...prev,
            tabela_preco_id: data.tabela_preco_id || prev.tabela_preco_id,
            tabela_preco_nome: data.tabela_preco_nome || prev.tabela_preco_nome,
            ajuste_servicos_percentual: data.ajuste_servicos_percentual,
            ajuste_produtos_percentual: data.ajuste_produtos_percentual,
            condicoes_override: true,
            status_aprovacao_condicoes: data.status_aprovacao_condicoes,
            solicitante_aprovacao_id:
              data.solicitante_aprovacao_id || prev.solicitante_aprovacao_id,
            solicitante_aprovacao_nome:
              data.solicitante_aprovacao_nome || prev.solicitante_aprovacao_nome,
            data_solicitacao_aprovacao:
              data.data_solicitacao_aprovacao || prev.data_solicitacao_aprovacao,
            detalhes_solicitacao_condicoes:
              data.detalhes_solicitacao_condicoes || prev.detalhes_solicitacao_condicoes,
          }))
          toast({
            title: 'Condições comerciais ajustadas!',
            description:
              isAdmin || isGestor
                ? 'Novos percentuais aplicados à proposta com autorização de gestor.'
                : 'Solicitação de aprovação de condições comerciais registrada.',
          })
        }}
        onResponderContraproposta={async (acao, novaJustificativa) => {
          if (!id) return
          const contra = formData.contraproposta_json || {}
          await responderContraproposta(id, acao, contra, novaJustificativa)
          // Recarregar proposta para atualizar status
          const updated = await pb.collection('proposals').getOne<ProposalModel>(id)
          setLoadedProposal(updated)
          setFormData((prev) => ({
            ...prev,
            status_aprovacao_condicoes: updated.status_aprovacao_condicoes || 'nenhuma',
            ajuste_servicos_percentual:
              updated.ajuste_servicos_percentual ?? prev.ajuste_servicos_percentual,
            ajuste_produtos_percentual:
              updated.ajuste_produtos_percentual ?? prev.ajuste_produtos_percentual,
            condicoes_override: updated.condicoes_override ?? prev.condicoes_override,
          }))
          toast({
            title: acao === 'aceitar' ? 'Contraproposta aceita!' : 'Contraproposta respondida!',
            description:
              acao === 'aceitar'
                ? 'Condições comerciais aprovadas e proposta liberada.'
                : 'Nova justificativa enviada para reavaliação do gestor.',
          })
        }}
      />

      {/* Modal de Descontos por Bloco (Serviços e Materiais) */}
      <ProposalDiscountsDialog
        open={discountsDialogOpen}
        onOpenChange={setDiscountsDialogOpen}
        subtotalServicos={summary.totalServicos}
        subtotalMateriais={summary.totalProdutos}
        initialDiscounts={{
          desconto_servicos_valor: formData.desconto_servicos_valor || 0,
          desconto_servicos_tipo: formData.desconto_servicos_tipo || 'percentual',
          desconto_materiais_valor: formData.desconto_materiais_valor || 0,
          desconto_materiais_tipo: formData.desconto_materiais_tipo || 'percentual',
        }}
        onApply={(appliedDiscounts) => {
          setFormData((prev) => ({
            ...prev,
            ...appliedDiscounts,
          }))
          toast({
            title: 'Descontos atualizados!',
            description:
              'Os valores de serviços, materiais e o total da proposta foram recalculados.',
          })
        }}
      />

      {/* Modal de Prévia / Impressão */}
      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        type="proposta"
        documentNumber={formData.numero}
        title={formData.descricao || 'Proposta Comercial'}
        client={selectedCustomer}
        items={flatItemsForPreview}
        proposal={
          {
            ...formData,
            valor: summary.totalGeral,
            expand: {
              ...(loadedProposal?.expand as any),
              endereco_execucao: selectedEnderecoExecucaoObj || undefined,
            },
          } as any
        }
        customPayment=""
        customWarranty={formData.condicoes_garantia_texto}
        customNotes={formData.observacoes_padrao_texto}
        selectedMeiosPagamento={formData.meios_pagamento}
        formaPagamentoTipo={formData.forma_pagamento_tipo}
        formaPagamentoDetalhe={formData.forma_pagamento_detalhe}
        contatoAosCuidados={formData.contato_aos_cuidados}
        prazoExecucao={formData.prazo_execucao}
        prazosAgrupamento={formData.prazos_agrupamento}
        prazosPorGrupo={formData.prazos_por_grupo}
        ocultarValoresServicos={formData.ocultar_valores_servicos}
        enderecoExecucao={selectedEnderecoExecucaoObj}
      />

      {/* Modal da Trilha de Auditoria da Aprovação */}
      <ProposalAuditTrailModal
        open={auditTrailOpen}
        onOpenChange={setAuditTrailOpen}
        proposalId={loadedProposal?.id || id}
        proposalNumero={formData.numero}
        fallbackAprovadorNome={loadedProposal?.aprovador_nome}
        fallbackAprovadorEmail={loadedProposal?.aprovador_email}
      />

      {/* DIÁLOGO DE ESCOLHA DO TÉCNICO AO MUDAR PARA EM ANDAMENTO (v0.0.93) */}
      <SelectTechnicianEmAndamentoDialog
        open={techEmAndamentoOpen}
        onOpenChange={(open) => {
          setTechEmAndamentoOpen(open)
          if (!open) {
            navigate('/propostas-contratos')
          }
        }}
        proposal={pendingSavedProposal || loadedProposal}
        onSuccess={() => {
          navigate('/propostas-contratos')
        }}
      />

      {/* BOTÃO FIXO NO RODAPÉ NO MOBILE ("Salvar Proposta" sempre visível com altura generosa 48px) */}
      <MobileStickyBottomBar>
        <Button
          type="button"
          disabled={saving || numberConflict}
          onClick={() => initiateSave()}
          className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-md rounded-xl flex items-center justify-center gap-2"
        >
          {saving ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Salvando Proposta...</span>
            </>
          ) : (
            <>
              <Save className="h-5 w-5" />
              <span>Salvar Proposta</span>
            </>
          )}
        </Button>
      </MobileStickyBottomBar>
    </div>
  )
}
