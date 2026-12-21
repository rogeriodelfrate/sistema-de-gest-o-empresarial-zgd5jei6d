import React, { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProposalModel, ProposalStatus, ContractModel, CustomerModel } from '@/types/erp'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { generateProjectForAcceptedProposal } from '@/services/projectCostService'
import { SelectTechnicianEmAndamentoDialog } from '@/components/proposals/SelectTechnicianEmAndamentoDialog'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  FileText,
  RefreshCw,
  Copy,
  Filter,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  User,
  ArchiveX,
  Share2,
  Mail,
  Receipt,
  MoreVertical,
  Printer,
  Package,
  Calendar,
  Building2,
  FileCheck2,
} from 'lucide-react'
import { WhatsAppShareDialog } from '@/components/proposals/WhatsAppShareDialog'
import { ProposalEmailDialog } from '@/components/proposals/ProposalEmailDialog'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { normalizeSearchText } from '@/lib/productSearch'
import { nomeFantasiaCliente } from './nomeFantasiaCliente'
import { DuplicateProposalDialog } from '@/components/proposals/DuplicateProposalDialog'
import { GerarCoberturaModal } from '@/components/proposals/GerarCoberturaModal'
import { AtualizarPropostaButton } from '@/components/proposals/AtualizarPropostaButton'
import { parseProposalNumber } from '@/services/proposalNumberService'
import { discardProposalVersion } from '@/services/proposalVersionService'
import { generateProposalMaterialsPdfBlob } from '@/services/proposalMaterialsPdfExport'
import { ProposalAuditTrailModal } from '@/components/proposals/ProposalAuditTrailModal'
import {
  MobileStickyBottomBar,
  MOBILE_PAGE_CONTAINER_CLASS,
} from '@/components/mobile/MobileErgonomics'

export default function ProposalsList() {
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [, setContracts] = useState<ContractModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  // Persistência de filtros na sessão (sessionStorage)
  const FILTER_STORAGE_KEY = 'erp_proposals_list_filters_v1'
  const loadStoredFilters = () => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem(FILTER_STORAGE_KEY)
        if (raw) return JSON.parse(raw)
      }
    } catch (e) {
      console.warn('Erro ao carregar filtros de propostas do sessionStorage:', e)
    }
    return null
  }

  const initialFilters = loadStoredFilters() || {}

  const [search, setSearch] = useState<string>(initialFilters.search || '')
  const [customerSearch, setCustomerSearch] = useState<string>(initialFilters.customerSearch || '')
  const [unitFilter, setUnitFilter] = useState<string>(initialFilters.unitFilter || 'all')
  const [statusFilter, setStatusFilter] = useState<string>(initialFilters.statusFilter || 'all')
  const [dateFromFilter, setDateFromFilter] = useState<string>(initialFilters.dateFromFilter || '')
  const [dateToFilter, setDateToFilter] = useState<string>(initialFilters.dateToFilter || '')
  const [minValueFilter, setMinValueFilter] = useState<string>(initialFilters.minValueFilter || '')
  const [maxValueFilter, setMaxValueFilter] = useState<string>(initialFilters.maxValueFilter || '')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null)
  const [techEmAndamentoProposal, setTechEmAndamentoProposal] = useState<ProposalModel | null>(null)
  const [techEmAndamentoOpen, setTechEmAndamentoOpen] = useState(false)
  const [duplicateTarget, setDuplicateTarget] = useState<ProposalModel | null>(null)
  const [discardTarget, setDiscardTarget] = useState<ProposalModel | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [showDiscarded, setShowDiscarded] = useState(false)
  const [auditTrailTarget, setAuditTrailTarget] = useState<ProposalModel | null>(null)

  // Modal de Proposta de Cobertura (espelho para parceira — Protege/Ready)
  const [coberturaTarget, setCoberturaTarget] = useState<ProposalModel | null>(null)
  const [coberturaOpen, setCoberturaOpen] = useState(false)

  // Modal de Detalhes da Proposta (aberto ao clicar no card grande)
  const [selectedProposalForDetail, setSelectedProposalForDetail] = useState<ProposalModel | null>(
    null,
  )
  const [detailModalOpen, setDetailModalOpen] = useState(false)

  // Prévia e impressão de PDF
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewProposal, setPreviewProposal] = useState<ProposalModel | null>(null)
  const [previewItems, setPreviewItems] = useState<any[]>([])

  const [whatsappShareTarget, setWhatsappShareTarget] = useState<ProposalModel | null>(null)
  const [emailShareTarget, setEmailShareTarget] = useState<ProposalModel | null>(null)

  const navigate = useNavigate()
  const { user, isAdmin, isGestor, isSupervisor, isConsultor, hasPermission } = useAuth()
  const { toast } = useToast()
  const [checkingInvoiceId, setCheckingInvoiceId] = useState<string | null>(null)

  const canCreateInvoice = hasPermission('financeiro', 'create') || isAdmin || isGestor

  const handleGerarFatura = async (prop: ProposalModel) => {
    try {
      setCheckingInvoiceId(prop.id)
      // Anti-duplicata considera APENAS faturas ativas: fatura Cancelada não
      // bloqueia nem redireciona (REC-161 cancelada não trava a proposta 436/26).
      const existing = await pb.collection('invoices').getList(1, 1, {
        filter: `link_proposta = "${prop.id}" && status != "Cancelada"`,
      })
      if (existing.items.length > 0) {
        const inv = existing.items[0]
        toast({
          title: 'Fatura já existente',
          description: `Esta proposta já possui a fatura ${inv.numero || inv.id} gerada. Redirecionando para faturas...`,
        })
        navigate('/financeiro/faturas')
        return
      }
      navigate(`/financeiro/faturas/novo?origem=proposta&propostaId=${prop.id}`)
    } catch (err: any) {
      console.warn('Erro ao verificar faturas vinculadas:', err)
      navigate(`/financeiro/faturas/novo?origem=proposta&propostaId=${prop.id}`)
    } finally {
      setCheckingInvoiceId(null)
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const [propsRes, custsRes, contsRes] = await Promise.all([
        pb.collection('proposals').getFullList<ProposalModel>({
          sort: '-created',
          expand: 'cliente,orcamento_origem,vendedor,endereco_execucao',
        }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('contracts').getFullList<ContractModel>({
          expand: 'vendedor',
        }),
      ])
      setProposals(propsRes)
      setCustomers(custsRes)
      setContracts(contsRes)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar propostas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Sincronizar estado dos filtros com sessionStorage
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const payload = {
          search,
          customerSearch,
          unitFilter,
          statusFilter,
          dateFromFilter,
          dateToFilter,
          minValueFilter,
          maxValueFilter,
        }
        window.sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(payload))
      }
    } catch (e) {
      console.warn('Erro ao salvar filtros no sessionStorage:', e)
    }
  }, [
    search,
    customerSearch,
    unitFilter,
    statusFilter,
    dateFromFilter,
    dateToFilter,
    minValueFilter,
    maxValueFilter,
  ])

  const handleUpdateStatus = async (prop: ProposalModel, newStatus: ProposalStatus) => {
    if (prop.status === newStatus) return
    setUpdatingStatusId(prop.id)
    try {
      const updated = await pb.collection('proposals').update<ProposalModel>(prop.id, {
        status: newStatus,
      })

      // Se o modal de detalhes estiver aberto nesta proposta, atualizar o estado local
      if (selectedProposalForDetail?.id === prop.id) {
        setSelectedProposalForDetail((prev) => (prev ? { ...prev, status: newStatus } : null))
      }

      // Se mudou para Aceita, gerar financeiro automático e projeto de controle de custos
      if (newStatus === 'Aceita') {
        let finMsg = ''
        try {
          const finResult = await generateReceivablesForProposal(updated)
          finMsg = finResult.message || ''
        } catch (e: any) {
          console.warn('Erro ao gerar financeiro para proposta:', e)
        }

        try {
          const projResult = await generateProjectForAcceptedProposal(updated, user?.id)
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
          console.warn('Erro ao gerar projeto automático:', projErr)
          toast({
            title: 'Proposta Aceita!',
            description: finMsg || 'Status atualizado com sucesso.',
          })
        }
      } else if (newStatus === 'Em Andamento') {
        setTechEmAndamentoProposal(updated)
        setTechEmAndamentoOpen(true)
        loadData()
        return
      } else {
        toast({
          title: `Status atualizado para "${newStatus}"`,
        })
      }

      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar status',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('proposals').delete(deleteId)
      toast({ title: 'Proposta excluída.' })
      if (selectedProposalForDetail?.id === deleteId) {
        setDetailModalOpen(false)
        setSelectedProposalForDetail(null)
      }
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDiscard = async () => {
    if (!discardTarget) return
    try {
      setDiscarding(true)
      await discardProposalVersion(discardTarget.id)
      toast({
        title: 'Versão descartada com sucesso.',
        description: `A versão ${discardTarget.versao || '1.0'} da proposta ${formatProposalNumberDisplay(discardTarget.numero)} foi descartada e removida da listagem ativa.`,
      })
      if (selectedProposalForDetail?.id === discardTarget.id) {
        setDetailModalOpen(false)
        setSelectedProposalForDetail(null)
      }
      setDiscardTarget(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao descartar versão',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setDiscarding(false)
    }
  }

  // Abertura do modal de detalhes ao clicar no card grande
  const handleOpenDetail = (prop: ProposalModel) => {
    setSelectedProposalForDetail(prop)
    setDetailModalOpen(true)
  }

  // Carregar itens da proposta para prévia/PDF
  const handleOpenPdfPreview = async (prop: ProposalModel) => {
    try {
      let items: any[] = []
      const quoteId = prop.orcamento_origem || prop.id
      if (quoteId) {
        const res = await pb.collection('quote_items').getFullList({
          filter: `orcamento = "${quoteId}"`,
          sort: 'created',
          expand: 'produto',
        })
        items = res
      }
      setPreviewItems(items)
      setPreviewProposal(prop)
      setPreviewOpen(true)
    } catch (err) {
      console.warn('Erro ao carregar itens da proposta para PDF:', err)
      setPreviewItems([])
      setPreviewProposal(prop)
      setPreviewOpen(true)
    }
  }

  // Gerar PDF "Lista de Materiais" (somente itens + quantidades, sem preços)
  const [materialsPdfLoadingId, setMaterialsPdfLoadingId] = useState<string | null>(null)
  const handleGerarListaMateriais = async (prop: ProposalModel) => {
    setMaterialsPdfLoadingId(prop.id)
    try {
      const blob = await generateProposalMaterialsPdfBlob(prop.id)
      const url = URL.createObjectURL(blob)
      const numeroSeguro = (prop.numero || prop.id).replace(/[^\w.-]+/g, '_')
      const a = document.createElement('a')
      a.href = url
      a.download = `Lista-de-Materiais-${numeroSeguro}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast({
        title: 'Lista de Materiais gerada',
        description: `PDF com os itens da proposta ${prop.numero || ''} foi gerado (sem valores).`,
      })
    } catch (err) {
      console.error('Erro ao gerar Lista de Materiais:', err)
      toast({
        title: 'Erro ao gerar Lista de Materiais',
        description: 'Não foi possível gerar o PDF. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setMaterialsPdfLoadingId(null)
    }
  }

  // Garantir public_token antes de disparar compartilhamento
  const ensurePublicToken = async (prop: ProposalModel): Promise<ProposalModel> => {
    if (prop.public_token) return prop
    const generatedToken =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).substring(2) + Date.now().toString(36)
    try {
      const updated = await pb.collection('proposals').update<ProposalModel>(prop.id, {
        public_token: generatedToken,
      })
      return updated
    } catch (err) {
      console.warn('Erro ao atualizar public_token:', err)
      return prop
    }
  }

  // Configuração visual dos status
  const STATUS_CONFIG: Record<
    string,
    {
      label: string
      badgeClasses: string
      dotColor: string
      textColor: string
      ringClass: string
      darkBg: string
    }
  > = {
    Rascunho: {
      label: 'Rascunho',
      badgeClasses: 'bg-slate-100 border-slate-300 text-slate-700',
      dotColor: 'bg-slate-400',
      textColor: 'text-slate-300',
      ringClass: 'ring-slate-400/20',
      darkBg: 'bg-slate-800/80 border-slate-600/40 text-slate-300',
    },
    Enviada: {
      label: 'Enviada',
      badgeClasses: 'bg-amber-100 border-amber-300 text-amber-900',
      dotColor: 'bg-amber-400',
      textColor: 'text-amber-300',
      ringClass: 'ring-amber-400/20',
      darkBg: 'bg-amber-950/60 border-amber-500/40 text-amber-200',
    },
    Aceita: {
      label: 'Aceita',
      badgeClasses: 'bg-emerald-100 border-emerald-300 text-emerald-900',
      dotColor: 'bg-emerald-400',
      textColor: 'text-emerald-300',
      ringClass: 'ring-emerald-400/20',
      darkBg: 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200',
    },
    'Em Andamento': {
      label: 'Em Andamento',
      badgeClasses: 'bg-sky-100 border-sky-300 text-sky-900',
      dotColor: 'bg-sky-400',
      textColor: 'text-sky-300',
      ringClass: 'ring-sky-400/20',
      darkBg: 'bg-sky-950/60 border-sky-500/40 text-sky-200',
    },
    Concluída: {
      label: 'Concluída',
      badgeClasses: 'bg-indigo-100 border-indigo-300 text-indigo-900',
      dotColor: 'bg-indigo-400',
      textColor: 'text-indigo-300',
      ringClass: 'ring-indigo-400/20',
      darkBg: 'bg-indigo-950/60 border-indigo-500/40 text-indigo-200',
    },
    Rejeitada: {
      label: 'Rejeitada',
      badgeClasses: 'bg-rose-100 border-rose-300 text-rose-900',
      dotColor: 'bg-rose-400',
      textColor: 'text-rose-300',
      ringClass: 'ring-rose-400/20',
      darkBg: 'bg-rose-950/60 border-rose-500/40 text-rose-200',
    },
    'Contrato Gerado': {
      label: 'Contrato Gerado',
      badgeClasses: 'bg-blue-100 border-blue-300 text-blue-900',
      dotColor: 'bg-blue-400',
      textColor: 'text-blue-300',
      ringClass: 'ring-blue-400/20',
      darkBg: 'bg-blue-950/60 border-blue-500/40 text-blue-200',
    },
    Descartada: {
      label: 'Descartada',
      badgeClasses: 'bg-slate-100 border-slate-300 text-slate-400 line-through',
      dotColor: 'bg-slate-500',
      textColor: 'text-slate-400',
      ringClass: 'ring-slate-500/20',
      darkBg: 'bg-slate-900/60 border-slate-700/40 text-slate-400 line-through',
    },
  }

  const STATUS_OPTIONS = [
    'Rascunho',
    'Enviada',
    'Aceita',
    'Em Andamento',
    'Concluída',
    'Rejeitada',
    'Contrato Gerado',
  ]

  const accessibleProposals = proposals.filter((p) => {
    if (!isAdmin && !isGestor && !isSupervisor && isConsultor) {
      if (p.vendedor && p.vendedor !== user?.id) {
        return false
      }
    }
    if (p.status === 'Descartada' && !showDiscarded && statusFilter !== 'Descartada') {
      return false
    }
    return true
  })

  const proposalsByNumber = accessibleProposals.reduce<Record<string, ProposalModel[]>>(
    (acc, p) => {
      const num = p.numero || ''
      if (!acc[num]) acc[num] = []
      acc[num].push(p)
      return acc
    },
    {},
  )

  const newestVersionIdByNumber: Record<string, string> = {}
  Object.entries(proposalsByNumber).forEach(([num, list]) => {
    const sorted = [...list].sort((a, b) => {
      const vA = parseFloat(a.versao || '1.0') || 0
      const vB = parseFloat(b.versao || '1.0') || 0
      return vB - vA
    })
    if (sorted[0]) {
      newestVersionIdByNumber[num] = sorted[0].id
    }
  })

  const activeCountByNumber = proposals.reduce<Record<string, number>>((acc, p) => {
    if (p.status !== 'Descartada') {
      const num = p.numero || ''
      acc[num] = (acc[num] || 0) + 1
    }
    return acc
  }, {})

  const statusCounts = accessibleProposals.reduce<Record<string, number>>((acc, p) => {
    const st = p.status || 'Rascunho'
    acc[st] = (acc[st] || 0) + 1
    return acc
  }, {})

  // Lista única de clientes presentes nas propostas para filtro rápido
  const clientOptions = useMemo(() => {
    const map = new Map<string, string>()
    accessibleProposals.forEach((p) => {
      const id = p.cliente || p.expand?.cliente?.id
      const name = nomeFantasiaCliente(p.expand?.cliente)
      if (id && name !== 'Cliente não informado') {
        map.set(id, name)
      }
    })
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }, [accessibleProposals])

  // Lista única de unidades presentes nas propostas para filtro rápido
  const unitOptions = useMemo(() => {
    const set = new Set<string>()
    accessibleProposals.forEach((p) => {
      const u = p.expand?.endereco_execucao?.nome_unidade?.trim()
      if (u) set.add(u)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [accessibleProposals])

  // Filtros
  const rawFiltered = accessibleProposals.filter((p) => {
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter

    // Busca textual ampla: cliente, número da proposta, unidade ou descrição
    const normalizedGlobalSearch = normalizeSearchText(search)
    let matchesSearch = true
    if (normalizedGlobalSearch) {
      // Busca por cliente aceita nome fantasia OU razão social
      const cliente = p.expand?.cliente
      const clientName = cliente
        ? `${nomeFantasiaCliente(cliente)} ${cliente.nome_razao || ''}`
        : ''
      const unitName = p.expand?.endereco_execucao?.nome_unidade || ''
      const targetStr = normalizeSearchText(
        `${p.numero} ${clientName} ${unitName} ${p.descricao || ''}`,
      )
      matchesSearch = targetStr.includes(normalizedGlobalSearch)
    }

    // Filtro por cliente
    let matchesCustomer = true
    if (customerSearch) {
      // Pode ser ID do cliente ou texto digitado
      const cliente = p.expand?.cliente
      const clientName = normalizeSearchText(cliente ? nomeFantasiaCliente(cliente) : '')
      const clientRazao = normalizeSearchText(cliente?.nome_razao || '')
      const clientId = p.cliente || p.expand?.cliente?.id || ''
      const isExactId = clientOptions.some((c) => c.id === customerSearch)
      if (isExactId) {
        matchesCustomer = clientId === customerSearch
      } else {
        const normalizedCustomerFilter = normalizeSearchText(customerSearch)
        matchesCustomer =
          clientName.includes(normalizedCustomerFilter) ||
          clientRazao.includes(normalizedCustomerFilter)
      }
    }

    // Filtro por unidade
    let matchesUnit = true
    if (unitFilter !== 'all') {
      const uName = (p.expand?.endereco_execucao?.nome_unidade || '').trim().toLowerCase()
      matchesUnit = uName === unitFilter.trim().toLowerCase()
    }

    // Filtro por período de data (baseado na data da proposta ou created no formato YYYY-MM-DD)
    let matchesDate = true
    const propDateRaw = p.data || p.created || ''
    const propDateYmd = propDateRaw ? propDateRaw.substring(0, 10) : ''
    if (dateFromFilter) {
      if (!propDateYmd || propDateYmd < dateFromFilter) {
        matchesDate = false
      }
    }
    if (dateToFilter && matchesDate) {
      if (!propDateYmd || propDateYmd > dateToFilter) {
        matchesDate = false
      }
    }

    const propVal = p.valor || 0
    const minVal = minValueFilter ? parseFloat(minValueFilter.replace(',', '.')) : null
    const maxVal = maxValueFilter ? parseFloat(maxValueFilter.replace(',', '.')) : null
    const matchesMin = minVal === null || isNaN(minVal) || propVal >= minVal
    const matchesMax = maxVal === null || isNaN(maxVal) || propVal <= maxVal

    return (
      matchesStatus &&
      matchesSearch &&
      matchesCustomer &&
      matchesUnit &&
      matchesDate &&
      matchesMin &&
      matchesMax
    )
  })

  // Ordenação agrupada por projeto e versão
  const filtered = [...rawFiltered].sort((a, b) => {
    const parsedA = parseProposalNumber(a.numero || '')
    const parsedB = parseProposalNumber(b.numero || '')

    if (parsedA && parsedB && parsedA.seq === parsedB.seq && parsedA.year === parsedB.year) {
      const cleanVerA = (a.versao || '1.0').replace(/^v(er)?\s*/i, '')
      const cleanVerB = (b.versao || '1.0').replace(/^v(er)?\s*/i, '')
      const partsA = cleanVerA.split('.').map((p) => parseInt(p, 10) || 0)
      const partsB = cleanVerB.split('.').map((p) => parseInt(p, 10) || 0)
      const majorA = partsA[0] || 1
      const majorB = partsB[0] || 1
      if (majorA !== majorB) return majorB - majorA
      const minorA = partsA[1] || 0
      const minorB = partsB[1] || 0
      if (minorA !== minorB) return minorB - minorA
      return new Date(b.created || '').getTime() - new Date(a.created || '').getTime()
    }

    if (parsedA && parsedB && parsedA.year !== parsedB.year) {
      return parsedB.year - parsedA.year
    }

    if (parsedA && parsedB && parsedA.seq !== parsedB.seq) {
      return parsedB.seq - parsedA.seq
    }

    if (a.numero === b.numero) {
      const verA = parseFloat(a.versao || '1.0') || 0
      const verB = parseFloat(b.versao || '1.0') || 0
      if (verA !== verB) return verB - verA
    }

    return new Date(b.created || '').getTime() - new Date(a.created || '').getTime()
  })

  const hasActiveFilters =
    statusFilter !== 'all' ||
    search.trim() !== '' ||
    customerSearch.trim() !== '' ||
    unitFilter !== 'all' ||
    dateFromFilter !== '' ||
    dateToFilter !== '' ||
    minValueFilter !== '' ||
    maxValueFilter !== ''

  const handleClearFilters = () => {
    setStatusFilter('all')
    setCustomerSearch('')
    setSearch('')
    setUnitFilter('all')
    setDateFromFilter('')
    setDateToFilter('')
    setMinValueFilter('')
    setMaxValueFilter('')
  }

  return (
    <div className={MOBILE_PAGE_CONTAINER_CLASS}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Propostas Comerciais
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Módulo unificado de Propostas e Orçamentos com ambientes, itens, serviços e condições
            comerciais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/propostas-contratos/contratos" className="w-full sm:w-auto">
            <Button
              size="sm"
              variant="outline"
              className="text-xs sm:text-xs h-10 sm:h-9 border-slate-300 w-full sm:w-auto"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Ver Contratos Ativos
            </Button>
          </Link>
          {hasPermission('propostas', 'create') && (
            <Link to="/propostas-contratos/novo" className="hidden lg:inline-flex">
              <Button
                size="sm"
                className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-xs h-9"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Proposta
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3 sm:p-4 space-y-3">
          {/* Linha principal: Busca por texto (cliente/número/unidade) + Status + Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5 sm:gap-3 items-center">
            {/* 1. Busca Geral por Texto (número da proposta, cliente, unidade, descrição) */}
            <div className="md:col-span-4 relative">
              <Search className="absolute left-3 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Buscar por cliente, nº ou unidade..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`pl-9 text-xs h-11 sm:h-9 pr-9 transition-colors ${
                  search.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                }`}
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-3.5 sm:top-2.5 text-slate-400 hover:text-slate-600"
                  title="Limpar busca"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 2. Filtro por Status da Proposta */}
            <div className="md:col-span-4 flex items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className={`h-11 sm:h-9 w-full justify-between text-xs font-medium border transition-colors ${
                      statusFilter !== 'all'
                        ? 'border-teal-500 bg-teal-50/60 text-teal-900 shadow-2xs'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Filter
                        className={`h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 ${
                          statusFilter !== 'all' ? 'text-teal-700' : 'text-slate-400'
                        }`}
                      />
                      <span className="text-slate-500 font-normal">Status:</span>
                      {statusFilter === 'all' ? (
                        <span className="font-semibold text-slate-800">Todos os Status</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              STATUS_CONFIG[statusFilter]?.dotColor || 'bg-slate-400'
                            }`}
                          />
                          <span className="truncate">{statusFilter}</span>
                        </span>
                      )}
                    </div>
                    <ChevronDown className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-slate-400 ml-1 shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56 p-1">
                  <DropdownMenuItem
                    onClick={() => setStatusFilter('all')}
                    className="text-xs cursor-pointer flex items-center justify-between py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-slate-300" />
                      <span className={statusFilter === 'all' ? 'font-bold text-slate-900' : ''}>
                        Todos os Status
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                        {accessibleProposals.length}
                      </span>
                      {statusFilter === 'all' && <Check className="h-3.5 w-3.5 text-teal-700" />}
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {STATUS_OPTIONS.map((st) => {
                    const cfg = STATUS_CONFIG[st]
                    const count = statusCounts[st] || 0
                    const isSelected = statusFilter === st
                    return (
                      <DropdownMenuItem
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        className="text-xs cursor-pointer flex items-center justify-between py-2 sm:py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${cfg?.dotColor || 'bg-slate-400'}`}
                          />
                          <span
                            className={isSelected ? 'font-bold text-slate-900' : 'text-slate-700'}
                          >
                            {st}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {count}
                          </span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-teal-700" />}
                        </div>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {statusFilter !== 'all' && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setStatusFilter('all')}
                  className="h-11 w-11 sm:h-9 sm:w-9 shrink-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  title="Limpar filtro de status"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* 3. Filtro por Cliente (combobox / select reutilizando os clientes) */}
            <div className="md:col-span-4 relative">
              <User className="absolute left-3 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              {clientOptions.length > 0 ? (
                <div className="relative">
                  <select
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className={`h-11 sm:h-9 w-full rounded-md border pl-9 pr-8 text-xs font-medium transition-colors appearance-none bg-white ${
                      customerSearch
                        ? 'border-teal-500 bg-teal-50/40 text-teal-900 font-semibold'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <option value="">Todos os Clientes</option>
                    {clientOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {customerSearch ? (
                    <button
                      type="button"
                      onClick={() => setCustomerSearch('')}
                      className="absolute right-2.5 top-3.5 sm:top-2.5 text-slate-400 hover:text-slate-600"
                      title="Limpar filtro de cliente"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : (
                    <ChevronDown className="absolute right-2.5 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
                  )}
                </div>
              ) : (
                <Input
                  placeholder="Filtrar por cliente..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className={`pl-9 text-xs h-11 sm:h-9 pr-9 transition-colors ${
                    customerSearch.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                  }`}
                />
              )}
            </div>
          </div>

          {/* Segunda linha: Filtro por Período de Data + Unidade + Faixa de Valor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5 sm:gap-3 items-center pt-2 border-t border-slate-100">
            {/* Filtro por Período de Data (criação / emissão) */}
            <div className="md:col-span-5 flex flex-wrap sm:flex-nowrap items-center gap-1.5 text-xs text-slate-600">
              <span className="font-semibold text-slate-500 text-[11px] uppercase tracking-wider shrink-0 flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Data:
              </span>
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <Input
                  type="date"
                  value={dateFromFilter}
                  onChange={(e) => setDateFromFilter(e.target.value)}
                  className={`text-xs h-11 sm:h-9 flex-1 min-w-0 ${
                    dateFromFilter
                      ? 'border-teal-500 bg-teal-50/30 font-medium'
                      : 'border-slate-200'
                  }`}
                  title="Data de início"
                />
                <span className="text-slate-400 text-xs shrink-0">até</span>
                <Input
                  type="date"
                  value={dateToFilter}
                  onChange={(e) => setDateToFilter(e.target.value)}
                  className={`text-xs h-11 sm:h-9 flex-1 min-w-0 ${
                    dateToFilter ? 'border-teal-500 bg-teal-50/30 font-medium' : 'border-slate-200'
                  }`}
                  title="Data de fim"
                />
                {(dateFromFilter || dateToFilter) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      setDateFromFilter('')
                      setDateToFilter('')
                    }}
                    className="h-11 w-11 sm:h-9 sm:w-9 shrink-0 text-slate-400 hover:text-slate-700"
                    title="Limpar período"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {/* Filtro por Unidade */}
            <div className="md:col-span-4 relative">
              <div className="relative">
                <select
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className={`h-11 sm:h-9 w-full rounded-md border px-3 pr-8 text-xs font-medium transition-colors appearance-none bg-white ${
                    unitFilter !== 'all'
                      ? 'border-teal-500 bg-teal-50/40 text-teal-900 font-semibold'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <option value="all">Todas as Unidades</option>
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      Unidade: {u}
                    </option>
                  ))}
                </select>
                {unitFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setUnitFilter('all')}
                    className="absolute right-2.5 top-3.5 sm:top-2.5 text-slate-400 hover:text-slate-600"
                    title="Limpar filtro de unidade"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <ChevronDown className="absolute right-2.5 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
                )}
              </div>
            </div>

            {/* Filtro por Faixa de Valor */}
            <div className="md:col-span-3 flex items-center gap-1.5 text-xs text-slate-600 justify-end">
              <span className="font-semibold text-slate-500 text-[11px] uppercase tracking-wider shrink-0">
                R$:
              </span>
              <Input
                type="number"
                step="any"
                placeholder="Mín"
                value={minValueFilter}
                onChange={(e) => setMinValueFilter(e.target.value)}
                className="w-20 text-xs h-11 sm:h-9"
              />
              <span className="text-slate-400 text-xs">a</span>
              <Input
                type="number"
                step="any"
                placeholder="Máx"
                value={maxValueFilter}
                onChange={(e) => setMaxValueFilter(e.target.value)}
                className="w-20 text-xs h-11 sm:h-9"
              />
              {(minValueFilter || maxValueFilter) && (
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    setMinValueFilter('')
                    setMaxValueFilter('')
                  }}
                  className="h-11 w-11 sm:h-9 sm:w-9 shrink-0 text-slate-400 hover:text-rose-600"
                  title="Limpar faixa de valor"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>

          {/* Chips de filtros ativos e resumo de contagem */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Filtros ativos:</span>
              {!hasActiveFilters && (
                <span className="text-[11px] text-slate-400 italic">Nenhum (exibindo todas)</span>
              )}

              {search.trim() && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-slate-100 border border-slate-200 text-slate-700">
                  <span>Busca: &ldquo;{search.trim()}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover busca geral"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {statusFilter !== 'all' && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-semibold border ${
                    STATUS_CONFIG[statusFilter]?.badgeClasses ||
                    'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      STATUS_CONFIG[statusFilter]?.dotColor || 'bg-slate-500'
                    }`}
                  />
                  <span>Status: {statusFilter}</span>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover filtro de status"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {customerSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-teal-50 border border-teal-200 text-teal-800">
                  <span>
                    Cliente:{' '}
                    {clientOptions.find((c) => c.id === customerSearch)?.name ||
                      `"${customerSearch}"`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomerSearch('')}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover filtro de cliente"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {unitFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-blue-50 border border-blue-200 text-blue-800">
                  <span>Unidade: {unitFilter}</span>
                  <button
                    type="button"
                    onClick={() => setUnitFilter('all')}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover filtro de unidade"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {(dateFromFilter || dateToFilter) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 border border-indigo-200 text-indigo-800">
                  <span>
                    Período: {dateFromFilter ? formatDate(dateFromFilter) : 'Início'} até{' '}
                    {dateToFilter ? formatDate(dateToFilter) : 'Fim'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDateFromFilter('')
                      setDateToFilter('')
                    }}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover filtro de período"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {(minValueFilter || maxValueFilter) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 border border-emerald-200 text-emerald-800">
                  <span>
                    Valor: {minValueFilter ? formatCurrency(parseFloat(minValueFilter)) : 'R$ 0'} a{' '}
                    {maxValueFilter ? formatCurrency(parseFloat(maxValueFilter)) : '∞'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMinValueFilter('')
                      setMaxValueFilter('')
                    }}
                    className="hover:opacity-75 focus:outline-hidden ml-0.5"
                    title="Remover filtro de valor"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-6 px-2 text-[11px] sm:text-[10px] text-slate-500 hover:text-rose-600 hover:bg-rose-50 font-semibold"
                >
                  ✕ Limpar todos os filtros
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px] font-medium text-slate-600 pt-1 sm:pt-0">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-600 hover:text-slate-900 py-1">
                <input
                  type="checkbox"
                  checked={showDiscarded}
                  onChange={(e) => setShowDiscarded(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 h-4 w-4 sm:h-3.5 sm:w-3.5"
                />
                <span>Mostrar descartadas</span>
              </label>

              <span>
                Mostrando{' '}
                <strong className="font-semibold text-slate-900">{filtered.length}</strong> de{' '}
                <strong className="font-semibold text-slate-900">
                  {accessibleProposals.length}
                </strong>{' '}
                {accessibleProposals.length === 1 ? 'proposta' : 'propostas'}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* LISTAGEM UNIFICADA EM CARDS GRANDES E CLICÁVEIS (PADRÃO SERVICEORDERSLIST) */}
      {/* Alvos de linha inteira, tipografia ampliada, quebra de texto, sem corte   */}
      {/* Desktop: largura limitada (max-w-2xl) centralizada. Mobile: 100% largura  */}
      {/* ========================================================================= */}
      <div className="w-full max-w-full overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 max-w-7xl mx-auto w-full items-stretch">
          {filtered.map((p) => {
            const num = p.numero || ''
            const isNewest = newestVersionIdByNumber[num] === p.id
            const siblings = proposalsByNumber[num] || []
            const hasMultipleVersions = siblings.length > 1
            const isDiscarded = p.status === 'Descartada'
            const nomeCliente = nomeFantasiaCliente(p.expand?.cliente)
            const nomeClienteSecundario = p.expand?.cliente?.nome_razao?.trim()
            const nomeUnidade = p.expand?.endereco_execucao?.nome_unidade || null
            const st = p.status || 'Rascunho'
            const cfg = STATUS_CONFIG[st] || STATUS_CONFIG.Rascunho

            return (
              <button
                type="button"
                key={`proposal-card-${p.id}`}
                onClick={() => handleOpenDetail(p)}
                className={`w-full max-w-md mx-auto sm:max-w-none text-left p-4 rounded-xl border border-slate-700/80 bg-slate-800/90 hover:bg-slate-850 hover:border-teal-500/50 active:scale-[0.99] text-white flex flex-col justify-between gap-3 shadow-md transition-all cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-teal-500/50 box-border min-h-[220px] ${
                  isDiscarded ? 'opacity-60 border-dashed' : ''
                }`}
              >
                {/* Bloco Superior e Intermediário empilhados e alinhados à esquerda */}
                <div className="flex flex-col items-start gap-2.5 w-full min-w-0 text-left">
                  {/* Linha 1: Número, Versão, Badges de Versão e Chevron sutil no canto */}
                  <div className="flex items-center justify-between w-full min-w-0 gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <div className="h-7 w-7 rounded-md bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center shrink-0">
                        <FileText className="h-3.5 w-3.5" />
                      </div>
                      <Badge
                        variant="outline"
                        className="font-mono text-xs px-2.5 py-0.5 border-teal-400/50 text-teal-200 bg-teal-950/70 font-bold shrink-0 shadow-xs"
                        title={`Proposta Nº ${formatProposalNumberDisplay(p.numero)}`}
                      >
                        {formatProposalNumberDisplay(p.numero)}
                      </Badge>
                      <span
                        className="text-[11px] font-sans font-bold px-2 py-0.5 rounded border border-slate-600 bg-slate-900/80 text-teal-200 shrink-0"
                        title={`Versão ${p.versao || '1.0'}`}
                      >
                        v{p.versao || '1.0'}
                      </span>
                      {isNewest && hasMultipleVersions && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-900/50 text-teal-300 border border-teal-500/30 shrink-0">
                          Mais recente
                        </span>
                      )}
                      {isDiscarded && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-900/50 text-rose-300 border border-rose-500/30 shrink-0">
                          Descartada
                        </span>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  </div>

                  {/* Linha 2: Status como Badge destacado alinhado à esquerda */}
                  <div className="flex items-center justify-start w-full min-w-0">
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${cfg.darkBg}`}
                      title={`Status: ${cfg.label}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${cfg.dotColor} ring-2 ${cfg.ringClass} shrink-0`}
                        aria-hidden="true"
                      />
                      <span className="leading-none">{cfg.label}</span>
                    </div>
                  </div>

                  {/* Linha 3: Valor destacado alinhado à esquerda */}
                  <div className="flex flex-col items-start w-full min-w-0 pt-0.5">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                      VALOR DA PROPOSTA
                    </span>
                    <span className="text-lg sm:text-xl font-black font-mono text-emerald-300 tracking-tight break-words">
                      {formatCurrency(p.valor)}
                    </span>
                  </div>

                  {/* Linha 4: Cliente alinhado à esquerda */}
                  <div className="flex flex-col items-start w-full min-w-0">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                      CLIENTE
                    </span>
                    <h3
                      className="text-sm sm:text-base font-bold text-white tracking-tight leading-snug break-words text-left line-clamp-2"
                      title={
                        nomeClienteSecundario && nomeClienteSecundario !== nomeCliente
                          ? `Razão social: ${nomeClienteSecundario}`
                          : nomeCliente
                      }
                    >
                      {nomeCliente}
                    </h3>
                  </div>

                  {/* Linha 5: Unidade alinhada à esquerda (se houver) */}
                  {nomeUnidade && (
                    <div className="flex flex-col items-start w-full min-w-0">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                        UNIDADE
                      </span>
                      <p
                        className="text-xs text-teal-300/90 font-medium break-words text-left line-clamp-2"
                        title={`Unidade: ${nomeUnidade}`}
                      >
                        {nomeUnidade}
                      </p>
                    </div>
                  )}

                  {/* Linha 6: Descrição / Escopo resumido (se houver) */}
                  {p.descricao && (
                    <p className="text-xs text-slate-300/80 line-clamp-2 break-words text-left pt-0.5">
                      {p.descricao}
                    </p>
                  )}
                </div>

                {/* Rodapé do card: Data da Proposta e indicação de detalhes */}
                <div className="pt-2 border-t border-slate-700/70 w-full min-w-0 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-medium">Data: {formatDate(p.data)}</span>
                  <span className="text-[10px] text-teal-300/70 hover:text-teal-300">
                    Toque para ver detalhes
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        {!loading && filtered.length === 0 && (
          <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50 mt-2 max-w-2xl mx-auto">
            <FileText className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <h4 className="text-sm font-semibold text-slate-700">Nenhuma proposta encontrada</h4>
            <p className="text-xs text-slate-500 mt-1">
              {hasActiveFilters
                ? 'Nenhuma proposta corresponde aos filtros aplicados.'
                : 'Nenhuma proposta cadastrada ainda.'}
            </p>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                className="mt-3 text-xs border-slate-300"
              >
                Limpar filtros
              </Button>
            )}
          </Card>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL DE DETALHES DA PROPOSTA (ABERTO APÓS CLICAR NO CARD GRANDE)         */}
      {/* Onde ficam disponíveis as opções de ENVIO, PDF, EDIÇÃO, STATUS E FATURA  */}
      {/* ========================================================================= */}
      <Dialog
        open={detailModalOpen}
        onOpenChange={(op) => {
          setDetailModalOpen(op)
          if (!op) setSelectedProposalForDetail(null)
        }}
      >
        <DialogContent className="max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          {selectedProposalForDetail &&
            (() => {
              const p = selectedProposalForDetail
              const num = p.numero || ''
              const activeCount = activeCountByNumber[num] || 0
              const isDiscarded = p.status === 'Descartada'
              const canDiscard = !isDiscarded && activeCount > 1
              const isPendenteAprovacao =
                p.status_aprovacao_condicoes === 'pendente' ||
                p.status_aprovacao_condicoes === 'contraproposta' ||
                p.status_aprovacao_condicoes === 'negociacao'
              const st = p.status || 'Rascunho'
              const cfg = STATUS_CONFIG[st] || STATUS_CONFIG.Rascunho
              const nomeCliente = nomeFantasiaCliente(p.expand?.cliente)
              const nomeUnidade = p.expand?.endereco_execucao?.nome_unidade || null

              return (
                <div className="space-y-4">
                  <DialogHeader className="space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                        <FileText className="h-5 w-5 text-teal-700 shrink-0" />
                        <span>Proposta {formatProposalNumberDisplay(p.numero)}</span>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-900">
                          v{p.versao || '1.0'}
                        </span>
                      </DialogTitle>
                    </div>
                    <DialogDescription className="text-xs text-slate-500">
                      Detalhes e ações comerciais da proposta.
                    </DialogDescription>
                  </DialogHeader>

                  {/* Bloco de Informações Principais */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5 text-xs text-slate-700">
                    {/* Cliente e Unidade */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Cliente
                      </span>
                      <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                        {nomeCliente}
                      </div>
                      {nomeUnidade && (
                        <div className="text-xs text-teal-800 font-medium flex items-center gap-1 mt-0.5">
                          <Building2 className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span>Unidade: {nomeUnidade}</span>
                        </div>
                      )}
                    </div>

                    {/* Descrição */}
                    {p.descricao && (
                      <div className="pt-2 border-t border-slate-200/80">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Descrição do Projeto / Serviço
                        </span>
                        <p className="text-xs text-slate-800 leading-relaxed mt-0.5 break-words">
                          {p.descricao}
                        </p>
                      </div>
                    )}

                    {/* Valores e Data */}
                    <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Valor Total
                        </span>
                        <div className="text-lg font-black font-mono text-emerald-700 tracking-tight">
                          {formatCurrency(p.valor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Data de Emissão
                        </span>
                        <div className="text-xs font-semibold text-slate-700 flex items-center gap-1 mt-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          <span>{formatDate(p.data)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Seletor de Status dentro do Modal */}
                    <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Status da Proposta
                        </span>
                        <span className="text-xs text-slate-500">
                          Altere conforme a negociação avançar
                        </span>
                      </div>

                      {isDiscarded ? (
                        <span className="text-xs font-semibold px-2.5 py-1.5 rounded-md bg-slate-200 border border-slate-300 text-slate-500 line-through">
                          Descartada
                        </span>
                      ) : (
                        <select
                          value={p.status || 'Rascunho'}
                          disabled={updatingStatusId === p.id}
                          onChange={(e) => handleUpdateStatus(p, e.target.value as ProposalStatus)}
                          className={`text-xs font-bold px-3 py-1.5 rounded-lg border cursor-pointer min-h-[38px] transition-colors shadow-2xs ${cfg.badgeClasses}`}
                          title="Alterar status desta proposta"
                        >
                          <option value="Rascunho">Rascunho</option>
                          <option value="Enviada">Enviada</option>
                          <option value="Aceita">Aceita</option>
                          <option value="Em Andamento">Em Andamento</option>
                          <option value="Concluída">Concluída</option>
                          <option value="Rejeitada">Rejeitada</option>
                          <option value="Contrato Gerado">Contrato Gerado</option>
                        </select>
                      )}
                    </div>

                    {/* Auditoria de aprovação se houver */}
                    {p.aprovador_nome && (
                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">Aprovador registrado:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuditTrailTarget(p)
                          }}
                          className="inline-flex items-center gap-1 text-teal-700 font-semibold underline decoration-dotted"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" />
                          <span>{p.aprovador_nome}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* BLOCO DE OPÇÕES DE ENVIO E VISUALIZAÇÃO DE PDF (EXCLUSIVO DO MODAL / APÓS O CLIQUE) */}
                  <div className="space-y-2 pt-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Envio e Documento (PDF)
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {/* Botão Ver / Imprimir PDF */}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleOpenPdfPreview(p)}
                        className="h-11 text-xs font-semibold gap-2 border-slate-300 text-slate-800 hover:bg-slate-100"
                      >
                        <Printer className="h-4 w-4 text-slate-600" />
                        <span>Visualizar PDF</span>
                      </Button>

                      {/* Botão Enviar por E-mail */}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isPendenteAprovacao || isDiscarded}
                        onClick={async () => {
                          if (isPendenteAprovacao || isDiscarded) return
                          const updated = await ensurePublicToken(p)
                          setEmailShareTarget(updated)
                        }}
                        className={`h-11 text-xs font-semibold gap-2 text-teal-800 border-teal-300 bg-teal-50/60 hover:bg-teal-100 ${
                          isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                        }`}
                        title={
                          isPendenteAprovacao
                            ? 'Aprovação de condições pendente'
                            : 'Enviar Proposta por E-mail'
                        }
                      >
                        <Mail className="h-4 w-4 text-teal-700" />
                        <span>Enviar E-mail</span>
                      </Button>

                      {/* Botão WhatsApp */}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isPendenteAprovacao || isDiscarded}
                        onClick={async () => {
                          if (isPendenteAprovacao || isDiscarded) return
                          const updated = await ensurePublicToken(p)
                          setWhatsappShareTarget(updated)
                        }}
                        className={`h-11 text-xs font-semibold gap-2 text-emerald-800 border-emerald-300 bg-emerald-50/60 hover:bg-emerald-100 ${
                          isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                        }`}
                        title={
                          isPendenteAprovacao
                            ? 'Aprovação de condições pendente'
                            : 'Compartilhar no WhatsApp'
                        }
                      >
                        <Share2 className="h-4 w-4 text-emerald-700" />
                        <span>WhatsApp</span>
                      </Button>

                      {/* Botão Gerar Lista de Materiais (PDF somente itens, sem preços) */}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={materialsPdfLoadingId === p.id}
                        onClick={() => handleGerarListaMateriais(p)}
                        className="h-11 text-xs font-semibold gap-2 border-indigo-300 text-indigo-800 bg-indigo-50/60 hover:bg-indigo-100"
                        title="Gera um PDF com somente os itens (produtos e serviços) e quantidades, sem valores"
                      >
                        <Package className="h-4 w-4 text-indigo-700" />
                        <span>
                          {materialsPdfLoadingId === p.id
                            ? 'Gerando...'
                            : 'Gerar Lista de Materiais'}
                        </span>
                      </Button>
                    </div>
                  </div>

                  {/* AÇÕES DE GESTÃO DA PROPOSTA (Editar, Duplicar, Fatura, Descartar, Excluir) */}
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Gestão da Proposta
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasPermission('propostas_contratos', 'editar') && (
                        <Link
                          to={`/propostas-contratos/${p.id}/editar`}
                          className="flex-1 sm:flex-initial"
                        >
                          <Button
                            variant="default"
                            className="h-10 w-full sm:w-auto text-xs font-semibold gap-2 bg-slate-900 hover:bg-slate-800 text-white"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Editar Proposta</span>
                          </Button>
                        </Link>
                      )}

                      {/* Atualizar Proposta: somente Rascunho ou Enviada — oculto nos demais status */}
                      {!isDiscarded && (st === 'Rascunho' || st === 'Enviada') && (
                        <AtualizarPropostaButton
                          proposal={p}
                          onApplied={(res) => {
                            loadData()
                            setSelectedProposalForDetail((prev) =>
                              prev
                                ? { ...prev, valor: res.newTotal, versao: res.newVersion }
                                : prev,
                            )
                          }}
                        />
                      )}

                      {!isDiscarded && hasPermission('propostas_contratos', 'incluir') && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setDuplicateTarget(p)
                          }}
                          className="h-10 text-xs font-semibold gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                          <span>Duplicar</span>
                        </Button>
                      )}

                      {!isDiscarded && hasPermission('propostas_contratos', 'editar') && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setCoberturaTarget(p)
                            setCoberturaOpen(true)
                          }}
                          className="h-10 text-xs font-semibold gap-1.5 border-teal-300 text-teal-900 bg-teal-50/80 hover:bg-teal-100"
                          title="Gerar espelho da proposta para empresa parceira (Protege, Ready)"
                        >
                          <FileText className="h-3.5 w-3.5 text-teal-700" />
                          <span>Gerar Cobertura</span>
                        </Button>
                      )}

                      {!isDiscarded && canCreateInvoice && (
                        <Button
                          variant="outline"
                          disabled={checkingInvoiceId === p.id}
                          onClick={() => handleGerarFatura(p)}
                          className="h-10 text-xs font-semibold gap-1.5 border-teal-300 text-teal-800 bg-teal-50/40 hover:bg-teal-100"
                        >
                          <Receipt className="h-3.5 w-3.5 text-teal-700" />
                          <span>
                            {checkingInvoiceId === p.id ? 'Verificando...' : 'Gerar Fatura'}
                          </span>
                        </Button>
                      )}

                      {canDiscard && hasPermission('propostas_contratos', 'editar') && (
                        <Button
                          variant="outline"
                          onClick={() => setDiscardTarget(p)}
                          className="h-10 text-xs font-semibold gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
                        >
                          <ArchiveX className="h-3.5 w-3.5 text-amber-600" />
                          <span>Descartar Variação</span>
                        </Button>
                      )}

                      {hasPermission('propostas_contratos', 'excluir') && (
                        <Button
                          variant="ghost"
                          onClick={() => setDeleteId(p.id)}
                          className="h-10 text-xs font-semibold gap-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 ml-auto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Excluir</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  <DialogFooter className="pt-2 border-t border-slate-100">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setDetailModalOpen(false)
                        setSelectedProposalForDetail(null)
                      }}
                      className="w-full sm:w-auto text-xs"
                    >
                      Fechar
                    </Button>
                  </DialogFooter>
                </div>
              )
            })()}
        </DialogContent>
      </Dialog>

      {/* BOTÃO FIXO NO RODAPÉ NO MOBILE ("Nova Proposta" como ação principal, sempre visível ao rolar) */}
      {hasPermission('propostas', 'create') && (
        <MobileStickyBottomBar>
          <Link to="/propostas-contratos/novo" className="w-full block">
            <Button
              size="lg"
              className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-md rounded-xl flex items-center justify-center gap-2"
            >
              <Plus className="h-5 w-5" /> Nova Proposta
            </Button>
          </Link>
        </MobileStickyBottomBar>
      )}

      {/* Modal de Prévia e Impressão de PDF da Proposta */}
      {previewProposal && (
        <DocumentPreviewDialog
          open={previewOpen}
          onOpenChange={(op) => {
            setPreviewOpen(op)
            if (!op) setPreviewProposal(null)
          }}
          type="proposta"
          documentNumber={previewProposal.numero || ''}
          title={previewProposal.descricao || 'Proposta Comercial'}
          client={previewProposal.expand?.cliente || null}
          items={previewItems}
          proposal={previewProposal}
          customNotes={previewProposal.observacoes_padrao_texto}
          customWarranty={previewProposal.condicoes_garantia_texto}
          selectedMeiosPagamento={previewProposal.meios_pagamento}
          formaPagamentoTipo={previewProposal.forma_pagamento_tipo}
          formaPagamentoDetalhe={previewProposal.forma_pagamento_detalhe}
          contatoAosCuidados={previewProposal.contato_aos_cuidados}
          prazoExecucao={previewProposal.prazo_execucao}
          prazosAgrupamento={previewProposal.prazos_agrupamento}
          prazosPorGrupo={previewProposal.prazos_por_grupo}
          ocultarValoresServicos={previewProposal.ocultar_valores_servicos}
          enderecoExecucao={previewProposal.expand?.endereco_execucao || null}
        />
      )}

      {/* WhatsApp Share Dialog */}
      {whatsappShareTarget && (
        <WhatsAppShareDialog
          open={Boolean(whatsappShareTarget)}
          onOpenChange={(open) => !open && setWhatsappShareTarget(null)}
          proposal={whatsappShareTarget}
          client={whatsappShareTarget.expand?.cliente}
          onPrintPdf={() => {
            handleOpenPdfPreview(whatsappShareTarget)
          }}
        />
      )}

      {/* Email Proposal Dialog */}
      {emailShareTarget && (
        <ProposalEmailDialog
          open={Boolean(emailShareTarget)}
          onOpenChange={(open) => !open && setEmailShareTarget(null)}
          proposal={emailShareTarget}
          onSuccess={() => {
            loadData()
          }}
        />
      )}

      {/* Modal de Proposta de Cobertura (espelho para parceira) */}
      {coberturaTarget && (
        <GerarCoberturaModal
          open={coberturaOpen}
          onOpenChange={setCoberturaOpen}
          proposal={coberturaTarget}
        />
      )}

      {/* Duplicate Dialog */}
      <DuplicateProposalDialog
        open={Boolean(duplicateTarget)}
        onOpenChange={(open) => !open && setDuplicateTarget(null)}
        proposal={duplicateTarget}
        customers={customers}
        onSuccess={() => {
          loadData()
        }}
      />

      {/* Discard Version Dialog */}
      <Dialog open={!!discardTarget} onOpenChange={(open) => !open && setDiscardTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700">
              <ArchiveX className="h-5 w-5" />
              Descartar Variação {discardTarget ? `ver ${discardTarget.versao || '1.0'}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-xs text-slate-600">
            <p>
              Tem certeza de que deseja descartar a versão{' '}
              <strong className="text-slate-900 font-bold">{discardTarget?.versao || '1.0'}</strong>{' '}
              da proposta{' '}
              <strong className="font-mono text-slate-900 font-bold">
                {discardTarget ? formatProposalNumberDisplay(discardTarget.numero) : ''}
              </strong>
              ?
            </p>
            <div className="bg-amber-50 border border-amber-200 rounded p-2.5 text-amber-900 text-[11px] space-y-1">
              <p className="font-semibold">O que acontece ao descartar:</p>
              <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                <li>Esta variação sai da listagem ativa permanente.</li>
                <li>
                  As <strong>outras versões</strong> do mesmo projeto permanecem intactas e ativas.
                </li>
                <li>Os dados históricos continuam preservados no banco de dados.</li>
              </ul>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              disabled={discarding}
              onClick={() => setDiscardTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={discarding}
              onClick={handleDiscard}
              className="bg-amber-600 hover:bg-amber-700 text-white font-medium"
            >
              {discarding ? 'Descartando...' : 'Confirmar Descarte'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja realmente excluir esta proposta comercial?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal da Trilha de Auditoria da Aprovação */}
      {auditTrailTarget && (
        <ProposalAuditTrailModal
          open={Boolean(auditTrailTarget)}
          onOpenChange={(open) => !open && setAuditTrailTarget(null)}
          proposalId={auditTrailTarget.id}
          proposalNumero={auditTrailTarget.numero}
          fallbackAprovadorNome={auditTrailTarget.aprovador_nome}
          fallbackAprovadorEmail={auditTrailTarget.aprovador_email}
        />
      )}

      {/* DIÁLOGO DE ESCOLHA DO TÉCNICO AO MUDAR PARA EM ANDAMENTO (v0.0.93) */}
      <SelectTechnicianEmAndamentoDialog
        open={techEmAndamentoOpen}
        onOpenChange={setTechEmAndamentoOpen}
        proposal={techEmAndamentoProposal}
        onSuccess={() => {
          loadData()
        }}
      />
    </div>
  )
}
