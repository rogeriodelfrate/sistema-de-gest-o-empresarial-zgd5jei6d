import React, { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProposalModel,
  ProposalStatus,
  ContractModel,
  CustomerModel,
  QuoteModel,
  getNextSequence,
} from '@/types/erp'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { generateProjectForAcceptedProposal } from '@/services/projectCostService'
import { handleProposalMovedToEmAndamento } from '@/services/stockLocationService'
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
  CheckCircle2,
  RefreshCw,
  Eye,
  Copy,
  GitBranch,
  Filter,
  X,
  ChevronDown,
  Check,
  User,
  ArchiveX,
  Share2,
  Mail,
  Receipt,
  MoreVertical,
  LayoutGrid,
  Table as TableIcon,
} from 'lucide-react'
import { WhatsAppShareDialog } from '@/components/proposals/WhatsAppShareDialog'
import { ProposalEmailDialog } from '@/components/proposals/ProposalEmailDialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { normalizeSearchText } from '@/lib/productSearch'
import { DuplicateProposalDialog } from '@/components/proposals/DuplicateProposalDialog'
import { parseProposalNumber } from '@/services/proposalNumberService'
import { discardProposalVersion } from '@/services/proposalVersionService'
import { ProposalAuditTrailModal } from '@/components/proposals/ProposalAuditTrailModal'
import {
  MobileStickyBottomBar,
  MOBILE_PAGE_CONTAINER_CLASS,
  MOBILE_CARD_CLASS,
} from '@/components/mobile/MobileErgonomics'

export default function ProposalsList() {
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [contracts, setContracts] = useState<ContractModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [minValueFilter, setMinValueFilter] = useState('')
  const [maxValueFilter, setMaxValueFilter] = useState('')
  // Modo de visualização: padrão Cards (pedido 6: "Alterar a visualização das propostas para Cards, igual no celular, para facilitar a leitura")
  const [desktopViewMode, setDesktopViewMode] = useState<'cards' | 'table'>('cards')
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

  const navigate = useNavigate()
  const { user, isAdmin, isGestor, isSupervisor, isConsultor, hasPermission } = useAuth()
  const { toast } = useToast()
  const [checkingInvoiceId, setCheckingInvoiceId] = useState<string | null>(null)

  const canCreateInvoice = hasPermission('financeiro', 'create') || isAdmin || isGestor

  const handleGerarFatura = async (prop: ProposalModel) => {
    try {
      setCheckingInvoiceId(prop.id)
      const existing = await pb.collection('invoices').getList(1, 1, {
        filter: `link_proposta = "${prop.id}"`,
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

  const handleUpdateStatus = async (prop: ProposalModel, newStatus: ProposalStatus) => {
    if (prop.status === newStatus) return
    setUpdatingStatusId(prop.id)
    try {
      const updated = await pb.collection('proposals').update<ProposalModel>(prop.id, {
        status: newStatus,
      })

      // Se mudou para Aceita, gerar financeiro automático e projeto de controle de custos
      if (newStatus === 'Aceita') {
        let finMsg = ''
        try {
          const finResult = await generateReceivablesForProposal(updated)
          finMsg = finResult.message || ''
        } catch (e: any) {
          console.warn('Erro ao gerar financeiro para proposta:', e)
        }

        // Geração automática do Projeto de Controle de Custos (Item 1 & 2)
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
        // Regra do Usuário (v0.0.93): ao mudar para "Em Andamento", abrir diálogo solicitando a indicação do técnico responsável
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

  // Configuração visual dos status idêntica aos badges e ao formulário de proposta
  const STATUS_CONFIG: Record<string, { label: string; badgeClasses: string; dotColor: string }> = {
    Rascunho: {
      label: 'Rascunho',
      badgeClasses: 'bg-slate-100 border-slate-300 text-slate-700',
      dotColor: 'bg-slate-500',
    },
    Enviada: {
      label: 'Enviada',
      badgeClasses: 'bg-amber-100 border-amber-300 text-amber-900',
      dotColor: 'bg-amber-500',
    },
    Aceita: {
      label: 'Aceita',
      badgeClasses: 'bg-emerald-100 border-emerald-300 text-emerald-900',
      dotColor: 'bg-emerald-500',
    },
    'Em Andamento': {
      label: 'Em Andamento',
      badgeClasses: 'bg-sky-100 border-sky-300 text-sky-900',
      dotColor: 'bg-sky-500',
    },
    Concluída: {
      label: 'Concluída',
      badgeClasses: 'bg-indigo-100 border-indigo-300 text-indigo-900',
      dotColor: 'bg-indigo-500',
    },
    Rejeitada: {
      label: 'Rejeitada',
      badgeClasses: 'bg-rose-100 border-rose-300 text-rose-900',
      dotColor: 'bg-rose-500',
    },
    'Contrato Gerado': {
      label: 'Contrato Gerado',
      badgeClasses: 'bg-blue-100 border-blue-300 text-blue-900',
      dotColor: 'bg-blue-500',
    },
    Descartada: {
      label: 'Descartada',
      badgeClasses: 'bg-slate-100 border-slate-300 text-slate-400 line-through',
      dotColor: 'bg-slate-400',
    },
  }

  const STATUS_OPTIONS = [
    'Rascunho',
    'Enviada',
    'Aceita',
    'Em Andamento',
    'Concluída',
    'Rejeitada',
    // Preservar 'Contrato Gerado' para filtrar registros históricos existentes
    'Contrato Gerado',
  ]

  // Contagem de propostas por status (respeitando regra de acesso do usuário e descarte)
  const accessibleProposals = proposals.filter((p) => {
    if (!isAdmin && !isGestor && !isSupervisor && isConsultor) {
      if (p.vendedor && p.vendedor !== user?.id) {
        return false
      }
    }
    // Descartadas só aparecem se showDiscarded for true ou se o filtro de status estiver explicitamente em Descartada
    if (p.status === 'Descartada' && !showDiscarded && statusFilter !== 'Descartada') {
      return false
    }
    return true
  })

  const [whatsappShareTarget, setWhatsappShareTarget] = useState<ProposalModel | null>(null)
  const [emailShareTarget, setEmailShareTarget] = useState<ProposalModel | null>(null)

  // Agrupamento por número para identificar variações do mesmo projeto e a versão mais recente
  // Mapeia numero -> lista de propostas com esse numero (ordenadas por versão asc/desc)
  const proposalsByNumber = accessibleProposals.reduce<Record<string, ProposalModel[]>>(
    (acc, p) => {
      const num = p.numero || ''
      if (!acc[num]) acc[num] = []
      acc[num].push(p)
      return acc
    },
    {},
  )

  // Para cada número, encontrar o ID da versão viva mais recente
  const newestVersionIdByNumber: Record<string, string> = {}
  Object.entries(proposalsByNumber).forEach(([num, list]) => {
    // Ordena pela versão numérica decrescente
    const sorted = [...list].sort((a, b) => {
      const vA = parseFloat(a.versao || '1.0') || 0
      const vB = parseFloat(b.versao || '1.0') || 0
      return vB - vA
    })
    if (sorted[0]) {
      newestVersionIdByNumber[num] = sorted[0].id
    }
  })

  // Contagem de propostas ativas por número (excluindo descartadas) para saber se pode descartar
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

  // Filtro
  const rawFiltered = accessibleProposals.filter((p) => {
    // 1. Filtro por status
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter

    // 2. Filtro geral de busca (número, cliente ou descrição)
    const normalizedGlobalSearch = normalizeSearchText(search)
    let matchesSearch = true
    if (normalizedGlobalSearch) {
      const targetStr = normalizeSearchText(
        `${p.numero} ${p.expand?.cliente?.nome_razao || ''} ${p.descricao || ''}`,
      )
      matchesSearch = targetStr.includes(normalizedGlobalSearch)
    }

    // 3. Filtro específico por nome do cliente (com normalização e insensibilidade a acentos)
    const normalizedCustomerSearch = normalizeSearchText(customerSearch)
    let matchesCustomerSearch = true
    if (normalizedCustomerSearch) {
      const clientName = normalizeSearchText(p.expand?.cliente?.nome_razao || '')
      matchesCustomerSearch = clientName.includes(normalizedCustomerSearch)
    }

    // 4. Filtro por valor (mínimo e máximo) — Item 4
    const propVal = p.valor || 0
    const minVal = minValueFilter ? parseFloat(minValueFilter.replace(',', '.')) : null
    const maxVal = maxValueFilter ? parseFloat(maxValueFilter.replace(',', '.')) : null
    const matchesMin = minVal === null || isNaN(minVal) || propVal >= minVal
    const matchesMax = maxVal === null || isNaN(maxVal) || propVal <= maxVal

    return matchesStatus && matchesSearch && matchesCustomerSearch && matchesMin && matchesMax
  })

  // ORDENAÇÃO AGRUPADA: As versões de um mesmo número devem aparecer agrupadas/adjacentes na listagem
  // Ordenadas primariamente por número do projeto (sequência decrescente para os mais recentes primeiro)
  // e secundariamente por versão desc (ex: 1.2 -> 1.1 -> 1.0)
  const filtered = [...rawFiltered].sort((a, b) => {
    const parsedA = parseProposalNumber(a.numero || '')
    const parsedB = parseProposalNumber(b.numero || '')

    // Se tiverem mesmo número e ano: ordenar por versão (descendente: 1.6 -> 1.1 -> 1.0)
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

    // Se anos diferentes: ano mais recente primeiro
    if (parsedA && parsedB && parsedA.year !== parsedB.year) {
      return parsedB.year - parsedA.year
    }

    // Sequência mais recente primeiro
    if (parsedA && parsedB && parsedA.seq !== parsedB.seq) {
      return parsedB.seq - parsedA.seq
    }

    // Fallback: se número for idêntico como string
    if (a.numero === b.numero) {
      const verA = parseFloat(a.versao || '1.0') || 0
      const verB = parseFloat(b.versao || '1.0') || 0
      if (verA !== verB) return verB - verA
    }

    // Fallback por data de criação
    return new Date(b.created || '').getTime() - new Date(a.created || '').getTime()
  })

  const hasActiveFilters =
    statusFilter !== 'all' ||
    search.trim() !== '' ||
    customerSearch.trim() !== '' ||
    minValueFilter !== '' ||
    maxValueFilter !== ''

  const handleClearFilters = () => {
    setStatusFilter('all')
    setCustomerSearch('')
    setSearch('')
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

      {/* Filter Bar: Alvos de toque grandes no mobile, alinhamento compacto no desktop */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-center">
            {/* 1. Botão com Caixa de Seleção / Dropdown para Filtrar por Status */}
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
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              STATUS_CONFIG[statusFilter]?.dotColor || 'bg-slate-400'
                            }`}
                          />
                          <span>{statusFilter}</span>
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

            {/* 2. Campo para Filtrar pelo Nome do Cliente */}
            <div className="md:col-span-4 relative">
              <User className="absolute left-3 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Filtrar por nome do cliente..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className={`pl-9 text-xs sm:text-xs h-11 sm:h-9 pr-9 transition-colors ${
                  customerSearch.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                }`}
              />
              {customerSearch.trim() && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  className="absolute right-3 top-3.5 sm:top-2.5 text-slate-400 hover:text-slate-600"
                  title="Limpar busca de cliente"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 3. Busca Geral (número ou descrição) */}
            <div className="md:col-span-4 relative">
              <Search className="absolute left-3 top-3.5 sm:top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Buscar por número ou descrição..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`pl-9 text-xs sm:text-xs h-11 sm:h-9 pr-9 transition-colors ${
                  search.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                }`}
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-3.5 sm:top-2.5 text-slate-400 hover:text-slate-600"
                  title="Limpar busca geral"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 4. Filtro por Faixa de Valor (Item 4) */}
            <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-500 text-[11px] uppercase tracking-wider">
                  Valor R$:
                </span>
                <Input
                  type="number"
                  step="any"
                  placeholder="Mínimo"
                  value={minValueFilter}
                  onChange={(e) => setMinValueFilter(e.target.value)}
                  className="w-24 sm:w-28 text-xs h-8"
                />
                <span className="text-slate-400">até</span>
                <Input
                  type="number"
                  step="any"
                  placeholder="Máximo"
                  value={maxValueFilter}
                  onChange={(e) => setMaxValueFilter(e.target.value)}
                  className="w-24 sm:w-28 text-xs h-8"
                />
                {(minValueFilter || maxValueFilter) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setMinValueFilter('')
                      setMaxValueFilter('')
                    }}
                    className="h-8 px-2 text-[10px] text-slate-400 hover:text-rose-600"
                    title="Limpar filtro de valor"
                  >
                    ✕ Limpar valor
                  </Button>
                )}
              </div>

              {/* Seletor de Modo de Visualização no Desktop (Cards vs Tabela) — Item 6 */}
              <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setDesktopViewMode('cards')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all ${
                    desktopViewMode === 'cards'
                      ? 'bg-white text-teal-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Visualização em Cards (igual no celular)"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-teal-700" />
                  <span>Cards (Padrão)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopViewMode('table')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all ${
                    desktopViewMode === 'table'
                      ? 'bg-white text-teal-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Visualização em Tabela clássica"
                >
                  <TableIcon className="h-3.5 w-3.5 text-slate-500" />
                  <span>Tabela</span>
                </button>
              </div>
            </div>
          </div>

          {/* Chips de filtros ativos e resumo de contagem */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Filtros ativos:</span>
              {statusFilter === 'all' && !customerSearch.trim() && !search.trim() && (
                <span className="text-[11px] text-slate-400 italic">Nenhum (exibindo todas)</span>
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

              {customerSearch.trim() && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 sm:py-0.5 rounded-full text-[11px] font-medium bg-teal-50 border border-teal-200 text-teal-800">
                  <span>Cliente: &ldquo;{customerSearch.trim()}&rdquo;</span>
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

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-6 px-2 text-[11px] sm:text-[10px] text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                >
                  Limpar todos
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
                {accessibleProposals.length === 1 ? 'variação' : 'variações'}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* 1. VISÃO MOBILE (<1024px): CARDS VERTICAIS EM COLUNA ÚNICA               */}
      {/* Elimina 100% da rolagem lateral em telas móveis e oferece alvos 44-48px   */}
      {/* ========================================================================= */}
      <div className="lg:hidden space-y-3">
        {filtered.map((p) => {
          const num = p.numero || ''
          const isNewest = newestVersionIdByNumber[num] === p.id
          const siblings = proposalsByNumber[num] || []
          const hasMultipleVersions = siblings.length > 1
          const activeCount = activeCountByNumber[num] || 0
          const isDiscarded = p.status === 'Descartada'
          const canDiscard = !isDiscarded && activeCount > 1
          const isPendenteAprovacao =
            p.status_aprovacao_condicoes === 'pendente' ||
            p.status_aprovacao_condicoes === 'contraproposta' ||
            p.status_aprovacao_condicoes === 'negociacao'

          return (
            <Card
              key={`mobile-${p.id}`}
              className={`${MOBILE_CARD_CLASS} ${
                isDiscarded ? 'bg-slate-50/70 opacity-60 border-dashed' : ''
              }`}
            >
              <CardContent className="p-0 space-y-3">
                {/* Linha 1: Número / Versão + Badges + Data */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-base font-extrabold text-teal-950">
                      {formatProposalNumberDisplay(p.numero)}
                    </span>
                    <span
                      className={`text-[11px] font-sans font-bold px-2 py-0.5 rounded border ${
                        isNewest
                          ? 'bg-teal-100 border-teal-300 text-teal-950'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      ver {p.versao || '1.0'}
                    </span>
                    {isNewest && hasMultipleVersions && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 border-teal-400 bg-teal-50 text-teal-900 font-bold"
                      >
                        Mais recente
                      </Badge>
                    )}
                    {isDiscarded && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 border-rose-300 bg-rose-50 text-rose-700 font-bold"
                      >
                        Descartada
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-slate-500 font-medium shrink-0 pt-0.5">
                    {formatDate(p.data)}
                  </span>
                </div>

                {/* Linha 2: Cliente */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Cliente
                  </span>
                  <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                    {p.expand?.cliente?.nome_razao || '-'}
                  </div>
                </div>

                {/* Linha 3: Descrição */}
                {p.descricao && (
                  <div className="text-xs text-slate-600 line-clamp-2 leading-relaxed bg-slate-50 p-2 rounded-md border border-slate-100">
                    {p.descricao}
                  </div>
                )}

                {/* Linha 4: Valor em Destaque Grande + Seletor/Badge de Status */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Valor
                    </span>
                    <div className="text-xl font-black font-mono text-slate-900 tracking-tight">
                      {formatCurrency(p.valor)}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    {isDiscarded ? (
                      <span className="text-xs font-semibold px-2.5 py-1.5 rounded-md bg-slate-100 border border-slate-300 text-slate-400 line-through">
                        Descartada
                      </span>
                    ) : (
                      <select
                        value={p.status || 'Rascunho'}
                        disabled={updatingStatusId === p.id}
                        onChange={(e) => handleUpdateStatus(p, e.target.value as ProposalStatus)}
                        className={`text-xs font-bold px-3 py-2 rounded-lg border cursor-pointer min-h-[44px] transition-colors shadow-2xs ${
                          p.status === 'Aceita'
                            ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                            : p.status === 'Em Andamento'
                              ? 'bg-sky-100 border-sky-300 text-sky-900'
                              : p.status === 'Concluída'
                                ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                : p.status === 'Enviada'
                                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                                  : p.status === 'Contrato Gerado'
                                    ? 'bg-blue-100 border-blue-300 text-blue-900'
                                    : p.status === 'Rejeitada'
                                      ? 'bg-rose-100 border-rose-300 text-rose-900'
                                      : 'bg-slate-100 border-slate-300 text-slate-700'
                        }`}
                        title="Alterar status desta versão"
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

                    {/* Aprovação validada (v0.0.327): Nome do aprovador abaixo do status */}
                    {p.aprovador_nome && (
                      <button
                        type="button"
                        onClick={() => setAuditTrailTarget(p)}
                        className="group inline-flex flex-col items-end text-[11px] text-teal-700 font-semibold pt-0.5"
                        title={`Ver trilha de auditoria (${p.aprovador_email || 'identidade validada'})`}
                      >
                        <span className="underline decoration-dotted truncate max-w-[180px]">
                          {p.aprovador_nome}
                        </span>
                        {p.origem_aprovacao === 'link_publico_validado' && (
                          <span className="text-[10px] text-emerald-700 font-normal">
                            ✓ e-mail validado
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Linha 5: Barra de Ações com Alvos Grandes (mín. 44px) */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!isDiscarded && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPendenteAprovacao}
                          onClick={async () => {
                            if (isPendenteAprovacao) return
                            let targetProposal = p
                            if (!p.public_token) {
                              const generatedToken =
                                typeof crypto !== 'undefined' && crypto.randomUUID
                                  ? crypto.randomUUID().replace(/-/g, '')
                                  : Math.random().toString(36).substring(2) +
                                    Date.now().toString(36)
                              try {
                                targetProposal = await pb
                                  .collection('proposals')
                                  .update<ProposalModel>(p.id, {
                                    public_token: generatedToken,
                                  })
                              } catch (err) {
                                console.warn('Erro ao atualizar public_token:', err)
                              }
                            }
                            setEmailShareTarget(targetProposal)
                          }}
                          className={`h-11 px-3 text-xs font-semibold gap-1.5 text-teal-700 border-teal-200 bg-teal-50/50 hover:bg-teal-100 ${
                            isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                          }`}
                          title="Enviar por E-mail"
                        >
                          <Mail className="h-4 w-4 text-teal-600" />
                          <span>E-mail</span>
                        </Button>

                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPendenteAprovacao}
                          onClick={async () => {
                            if (isPendenteAprovacao) return
                            let targetProposal = p
                            if (!p.public_token) {
                              const generatedToken =
                                typeof crypto !== 'undefined' && crypto.randomUUID
                                  ? crypto.randomUUID().replace(/-/g, '')
                                  : Math.random().toString(36).substring(2) +
                                    Date.now().toString(36)
                              try {
                                targetProposal = await pb
                                  .collection('proposals')
                                  .update<ProposalModel>(p.id, {
                                    public_token: generatedToken,
                                  })
                              } catch (err) {
                                console.warn('Erro ao atualizar public_token:', err)
                              }
                            }
                            setWhatsappShareTarget(targetProposal)
                          }}
                          className={`h-11 px-3 text-xs font-semibold gap-1.5 text-emerald-700 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100 ${
                            isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                          }`}
                          title="Compartilhar WhatsApp"
                        >
                          <Share2 className="h-4 w-4 text-emerald-600" />
                          <span>WhatsApp</span>
                        </Button>
                      </>
                    )}

                    {hasPermission('propostas_contratos', 'editar') && (
                      <Link to={`/propostas-contratos/${p.id}/editar`}>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-11 px-3 text-xs font-semibold gap-1.5 text-slate-700 border-slate-300 bg-white hover:bg-slate-50"
                          title="Editar proposta"
                        >
                          <Edit2 className="h-4 w-4 text-slate-600" />
                          <span>Editar</span>
                        </Button>
                      </Link>
                    )}
                  </div>

                  {/* Ações secundárias / overflow no menu ⋮ */}
                  <div className="flex items-center gap-1">
                    {!isDiscarded && hasPermission('propostas_contratos', 'incluir') && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDuplicateTarget(p)}
                        className="h-11 w-11 text-slate-500 hover:text-teal-700 hover:bg-slate-100"
                        title="Duplicar proposta"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    )}

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-11 w-11 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                          title="Mais opções"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52 p-1.5 space-y-1">
                        {!isDiscarded && canCreateInvoice && (
                          <DropdownMenuItem
                            onClick={() => handleGerarFatura(p)}
                            disabled={checkingInvoiceId === p.id}
                            className="text-xs py-2.5 cursor-pointer flex items-center gap-2.5 text-teal-800 font-semibold"
                          >
                            <Receipt className="h-4 w-4 text-teal-700" />
                            <span>
                              {checkingInvoiceId === p.id ? 'Verificando...' : 'Gerar Fatura'}
                            </span>
                          </DropdownMenuItem>
                        )}
                        {canDiscard && hasPermission('propostas_contratos', 'editar') && (
                          <DropdownMenuItem
                            onClick={() => setDiscardTarget(p)}
                            className="text-xs py-2.5 cursor-pointer flex items-center gap-2.5 text-amber-800 font-semibold"
                          >
                            <ArchiveX className="h-4 w-4 text-amber-600" />
                            <span>Descartar Variação</span>
                          </DropdownMenuItem>
                        )}
                        {hasPermission('propostas_contratos', 'excluir') && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => setDeleteId(p.id)}
                              className="text-xs py-2.5 cursor-pointer flex items-center gap-2.5 text-rose-600 font-semibold"
                            >
                              <Trash2 className="h-4 w-4 text-rose-600" />
                              <span>Excluir Permanentemente</span>
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}

        {!loading && filtered.length === 0 && (
          <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50">
            <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
            <h4 className="text-sm font-semibold text-slate-800">Nenhuma proposta encontrada</h4>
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
      {/* 2. VISÃO DESKTOP (≥1024px): CARDS (PADRÃO IGUAL AO CELULAR) OU TABELA     */}
      {/* Pedido 6 do Usuário: "Alterar a visualização das propostas para Cards,    */}
      {/* igual no celular, para facilitar a leitura."                              */}
      {/* ========================================================================= */}
      {desktopViewMode === 'cards' ? (
        <div className="hidden lg:grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => {
            const num = p.numero || ''
            const isNewest = newestVersionIdByNumber[num] === p.id
            const siblings = proposalsByNumber[num] || []
            const hasMultipleVersions = siblings.length > 1
            const activeCount = activeCountByNumber[num] || 0
            const isDiscarded = p.status === 'Descartada'
            const canDiscard = !isDiscarded && activeCount > 1
            const isPendenteAprovacao =
              p.status_aprovacao_condicoes === 'pendente' ||
              p.status_aprovacao_condicoes === 'contraproposta' ||
              p.status_aprovacao_condicoes === 'negociacao'

            return (
              <Card
                key={`desktop-card-${p.id}`}
                className={`border-slate-200 shadow-sm hover:shadow-md transition-shadow bg-white ${
                  isDiscarded ? 'bg-slate-50/70 opacity-60 border-dashed' : ''
                }`}
              >
                <CardContent className="p-4 space-y-3 flex flex-col justify-between h-full">
                  <div className="space-y-2.5">
                    {/* Linha 1: Número / Versão + Data */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-base font-extrabold text-teal-950">
                          {formatProposalNumberDisplay(p.numero)}
                        </span>
                        <span
                          className={`text-[11px] font-sans font-bold px-2 py-0.5 rounded border ${
                            isNewest
                              ? 'bg-teal-100 border-teal-300 text-teal-950'
                              : 'bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          ver {p.versao || '1.0'}
                        </span>
                        {isNewest && hasMultipleVersions && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 border-teal-400 bg-teal-50 text-teal-900 font-bold"
                          >
                            Mais recente
                          </Badge>
                        )}
                        {isDiscarded && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 border-rose-300 bg-rose-50 text-rose-700 font-bold"
                          >
                            Descartada
                          </Badge>
                        )}
                      </div>
                      <span className="text-xs text-slate-500 font-medium shrink-0 pt-0.5">
                        {formatDate(p.data)}
                      </span>
                    </div>

                    {/* Linha 2: Cliente */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Cliente
                      </span>
                      <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                        {p.expand?.cliente?.nome_razao || '-'}
                      </div>
                    </div>

                    {/* Linha 3: Descrição */}
                    {p.descricao && (
                      <div className="text-xs text-slate-600 line-clamp-2 leading-relaxed bg-slate-50 p-2 rounded-md border border-slate-100">
                        {p.descricao}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 pt-2">
                    {/* Linha 4: Valor em Destaque + Status */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Valor Total
                        </span>
                        <div className="text-lg font-black font-mono text-slate-900 tracking-tight">
                          {formatCurrency(p.valor)}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {isDiscarded ? (
                          <span className="text-xs font-semibold px-2 py-1 rounded-md bg-slate-100 border border-slate-300 text-slate-400 line-through">
                            Descartada
                          </span>
                        ) : (
                          <select
                            value={p.status || 'Rascunho'}
                            disabled={updatingStatusId === p.id}
                            onChange={(e) =>
                              handleUpdateStatus(p, e.target.value as ProposalStatus)
                            }
                            className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors shadow-2xs ${
                              p.status === 'Aceita'
                                ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                                : p.status === 'Em Andamento'
                                  ? 'bg-sky-100 border-sky-300 text-sky-900'
                                  : p.status === 'Concluída'
                                    ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                    : p.status === 'Enviada'
                                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                                      : p.status === 'Contrato Gerado'
                                        ? 'bg-blue-100 border-blue-300 text-blue-900'
                                        : p.status === 'Rejeitada'
                                          ? 'bg-rose-100 border-rose-300 text-rose-900'
                                          : 'bg-slate-100 border-slate-300 text-slate-700'
                            }`}
                            title="Alterar status desta versão"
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

                        {p.aprovador_nome && (
                          <button
                            type="button"
                            onClick={() => setAuditTrailTarget(p)}
                            className="group inline-flex flex-col items-end text-[10px] text-teal-700 font-semibold pt-0.5"
                            title={`Ver trilha de auditoria (${p.aprovador_email || 'identidade validada'})`}
                          >
                            <span className="underline decoration-dotted truncate max-w-[150px]">
                              {p.aprovador_nome}
                            </span>
                            {p.origem_aprovacao === 'link_publico_validado' && (
                              <span className="text-[9px] text-emerald-700 font-normal">
                                ✓ e-mail validado
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Linha 5: Ações do Card */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1 flex-wrap">
                      <div className="flex items-center gap-1">
                        {!isDiscarded && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isPendenteAprovacao}
                              onClick={async () => {
                                if (isPendenteAprovacao) return
                                let targetProposal = p
                                if (!p.public_token) {
                                  const generatedToken =
                                    typeof crypto !== 'undefined' && crypto.randomUUID
                                      ? crypto.randomUUID().replace(/-/g, '')
                                      : Math.random().toString(36).substring(2) +
                                        Date.now().toString(36)
                                  try {
                                    targetProposal = await pb
                                      .collection('proposals')
                                      .update<ProposalModel>(p.id, {
                                        public_token: generatedToken,
                                      })
                                  } catch (err) {
                                    console.warn('Erro ao atualizar public_token:', err)
                                  }
                                }
                                setEmailShareTarget(targetProposal)
                              }}
                              className="h-8 px-2 text-xs font-semibold gap-1 text-teal-700 border-teal-200 bg-teal-50/50 hover:bg-teal-100"
                              title="Enviar por E-mail"
                            >
                              <Mail className="h-3.5 w-3.5 text-teal-600" />
                              <span>E-mail</span>
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isPendenteAprovacao}
                              onClick={async () => {
                                if (isPendenteAprovacao) return
                                let targetProposal = p
                                if (!p.public_token) {
                                  const generatedToken =
                                    typeof crypto !== 'undefined' && crypto.randomUUID
                                      ? crypto.randomUUID().replace(/-/g, '')
                                      : Math.random().toString(36).substring(2) +
                                        Date.now().toString(36)
                                  try {
                                    targetProposal = await pb
                                      .collection('proposals')
                                      .update<ProposalModel>(p.id, {
                                        public_token: generatedToken,
                                      })
                                  } catch (err) {
                                    console.warn('Erro ao atualizar public_token:', err)
                                  }
                                }
                                setWhatsappShareTarget(targetProposal)
                              }}
                              className="h-8 px-2 text-xs font-semibold gap-1 text-emerald-700 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100"
                              title="Compartilhar WhatsApp"
                            >
                              <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                              <span>WhatsApp</span>
                            </Button>
                          </>
                        )}

                        {hasPermission('propostas_contratos', 'editar') && (
                          <Link to={`/propostas-contratos/${p.id}/editar`}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs font-semibold gap-1 text-slate-700 border-slate-300 bg-white hover:bg-slate-50"
                              title="Editar proposta"
                            >
                              <Edit2 className="h-3.5 w-3.5 text-slate-600" />
                              <span>Editar</span>
                            </Button>
                          </Link>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5">
                        {!isDiscarded && hasPermission('propostas_contratos', 'incluir') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDuplicateTarget(p)}
                            className="h-8 w-8 text-slate-500 hover:text-teal-700"
                            title="Duplicar proposta"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-600 hover:text-slate-900"
                              title="Mais opções"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52 p-1.5 space-y-1">
                            {!isDiscarded && canCreateInvoice && (
                              <DropdownMenuItem
                                onClick={() => handleGerarFatura(p)}
                                disabled={checkingInvoiceId === p.id}
                                className="text-xs py-2 cursor-pointer flex items-center gap-2 text-teal-800 font-semibold"
                              >
                                <Receipt className="h-4 w-4 text-teal-700" />
                                <span>
                                  {checkingInvoiceId === p.id ? 'Verificando...' : 'Gerar Fatura'}
                                </span>
                              </DropdownMenuItem>
                            )}
                            {canDiscard && hasPermission('propostas_contratos', 'editar') && (
                              <DropdownMenuItem
                                onClick={() => setDiscardTarget(p)}
                                className="text-xs py-2 cursor-pointer flex items-center gap-2 text-amber-800 font-semibold"
                              >
                                <ArchiveX className="h-4 w-4 text-amber-600" />
                                <span>Descartar Variação</span>
                              </DropdownMenuItem>
                            )}
                            {hasPermission('propostas_contratos', 'excluir') && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setDeleteId(p.id)}
                                  className="text-xs py-2 cursor-pointer flex items-center gap-2 text-rose-600 font-semibold"
                                >
                                  <Trash2 className="h-4 w-4 text-rose-600" />
                                  <span>Excluir Permanentemente</span>
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}

          {!loading && filtered.length === 0 && (
            <div className="col-span-full">
              <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50">
                <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                <h4 className="text-sm font-semibold text-slate-800">
                  Nenhuma proposta encontrada
                </h4>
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
            </div>
          )}
        </div>
      ) : (
        <Card className="border-slate-200 shadow-sm hidden lg:block">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Número / Versão</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Descrição da Proposta</th>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => {
                    const num = p.numero || ''
                    const isNewest = newestVersionIdByNumber[num] === p.id
                    const siblings = proposalsByNumber[num] || []
                    const hasMultipleVersions = siblings.length > 1
                    const activeCount = activeCountByNumber[num] || 0
                    const isDiscarded = p.status === 'Descartada'
                    const canDiscard = !isDiscarded && activeCount > 1

                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isDiscarded ? 'bg-slate-50/60 opacity-60' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{formatProposalNumberDisplay(p.numero)}</span>
                            <span
                              className={`text-[10px] font-sans font-bold px-1.5 py-0.5 rounded border ${
                                isNewest
                                  ? 'bg-teal-100 border-teal-300 text-teal-950'
                                  : 'bg-slate-100 border-slate-200 text-slate-700'
                              }`}
                            >
                              ver {p.versao || '1.0'}
                            </span>
                            {isNewest && hasMultipleVersions && (
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1 py-0 border-teal-400 bg-teal-50 text-teal-800 font-semibold"
                              >
                                Mais recente
                              </Badge>
                            )}
                            {isDiscarded && (
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1 py-0 border-rose-300 bg-rose-50 text-rose-700 font-semibold"
                              >
                                Descartada
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800">
                          {p.expand?.cliente?.nome_razao || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 truncate max-w-[220px]">
                          {p.descricao || 'Proposta padrão'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">{formatDate(p.data)}</td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                          {formatCurrency(p.valor)}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {isDiscarded ? (
                            <span className="text-[11px] font-semibold px-2 py-1 rounded-md bg-slate-100 border border-slate-300 text-slate-400 line-through">
                              Descartada
                            </span>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <select
                                value={p.status || 'Rascunho'}
                                disabled={updatingStatusId === p.id}
                                onChange={(e) =>
                                  handleUpdateStatus(p, e.target.value as ProposalStatus)
                                }
                                className={`text-[11px] font-semibold px-2 py-1 rounded-md border cursor-pointer transition-colors ${
                                  p.status === 'Aceita'
                                    ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                                    : p.status === 'Em Andamento'
                                      ? 'bg-sky-100 border-sky-300 text-sky-900'
                                      : p.status === 'Concluída'
                                        ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                        : p.status === 'Enviada'
                                          ? 'bg-amber-100 border-amber-300 text-amber-900'
                                          : p.status === 'Contrato Gerado'
                                            ? 'bg-blue-100 border-blue-300 text-blue-900'
                                            : p.status === 'Rejeitada'
                                              ? 'bg-rose-100 border-rose-300 text-rose-900'
                                              : 'bg-slate-100 border-slate-300 text-slate-700'
                                }`}
                                title="Alterar status desta versão de forma independente"
                              >
                                <option value="Rascunho">Rascunho</option>
                                <option value="Enviada">Enviada</option>
                                <option value="Aceita">Aceita</option>
                                <option value="Em Andamento">Em Andamento</option>
                                <option value="Concluída">Concluída</option>
                                <option value="Rejeitada">Rejeitada</option>
                                <option value="Contrato Gerado">Contrato Gerado</option>
                              </select>

                              {/* Se tiver aprovador registrado, exibir botão clicável da trilha */}
                              {p.aprovador_nome && (
                                <button
                                  type="button"
                                  onClick={() => setAuditTrailTarget(p)}
                                  className="group inline-flex flex-col items-center text-[10px] text-teal-700 hover:text-teal-900 font-semibold"
                                  title={`Ver trilha de auditoria (${p.aprovador_email || 'identidade validada'})`}
                                >
                                  <span className="underline decoration-dotted truncate max-w-[140px]">
                                    {p.aprovador_nome}
                                  </span>
                                  {p.origem_aprovacao === 'link_publico_validado' && (
                                    <span className="text-[9px] text-emerald-700 font-normal">
                                      ✓ e-mail validado
                                    </span>
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right space-x-1">
                          {!isDiscarded &&
                            (() => {
                              const isPendenteAprovacao =
                                p.status_aprovacao_condicoes === 'pendente' ||
                                p.status_aprovacao_condicoes === 'contraproposta' ||
                                p.status_aprovacao_condicoes === 'negociacao'

                              return (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    disabled={isPendenteAprovacao}
                                    onClick={async () => {
                                      if (isPendenteAprovacao) return
                                      let targetProposal = p
                                      if (!p.public_token) {
                                        const generatedToken =
                                          typeof crypto !== 'undefined' && crypto.randomUUID
                                            ? crypto.randomUUID().replace(/-/g, '')
                                            : Math.random().toString(36).substring(2) +
                                              Date.now().toString(36)
                                        try {
                                          targetProposal = await pb
                                            .collection('proposals')
                                            .update<ProposalModel>(p.id, {
                                              public_token: generatedToken,
                                            })
                                        } catch (err) {
                                          console.warn('Erro ao atualizar public_token:', err)
                                        }
                                      }
                                      setEmailShareTarget(targetProposal)
                                    }}
                                    title={
                                      isPendenteAprovacao
                                        ? 'Pendência de aprovação de condições pelo gestor'
                                        : 'Enviar por E-mail (com histórico e link seguro de aprovação)'
                                    }
                                    className={`h-8 w-8 text-teal-600 hover:text-teal-700 hover:bg-teal-50 ${
                                      isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                                    }`}
                                  >
                                    <Mail className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    disabled={isPendenteAprovacao}
                                    onClick={async () => {
                                      if (isPendenteAprovacao) return
                                      let targetProposal = p
                                      if (!p.public_token) {
                                        const generatedToken =
                                          typeof crypto !== 'undefined' && crypto.randomUUID
                                            ? crypto.randomUUID().replace(/-/g, '')
                                            : Math.random().toString(36).substring(2) +
                                              Date.now().toString(36)
                                        try {
                                          targetProposal = await pb
                                            .collection('proposals')
                                            .update<ProposalModel>(p.id, {
                                              public_token: generatedToken,
                                            })
                                        } catch (err) {
                                          console.warn('Erro ao atualizar public_token:', err)
                                        }
                                      }
                                      setWhatsappShareTarget(targetProposal)
                                    }}
                                    title={
                                      isPendenteAprovacao
                                        ? 'Pendência de aprovação de condições pelo gestor'
                                        : 'Compartilhar por WhatsApp (PDF e link com aprovação online)'
                                    }
                                    className={`h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 ${
                                      isPendenteAprovacao ? 'opacity-40 cursor-not-allowed' : ''
                                    }`}
                                  >
                                    <Share2 className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )
                            })()}
                          {hasPermission('propostas_contratos', 'editar') && (
                            <Link
                              to={`/propostas-contratos/${p.id}/editar`}
                              title="Editar esta variação"
                            >
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-600 hover:text-teal-700"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                          )}
                          {!isDiscarded && hasPermission('propostas_contratos', 'incluir') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDuplicateTarget(p)}
                              title="Duplicar como novo projeto (Novo número e cliente)"
                              className="h-8 w-8 text-slate-500 hover:text-teal-700"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {/* AÇÃO NOVA: DESCARTAR VARIAÇÃO NÃO APROVADA */}
                          {canDiscard && hasPermission('propostas_contratos', 'editar') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDiscardTarget(p)}
                              title="Descartar esta versão (outras variações permanecem intactas)"
                              className="h-8 w-8 text-amber-600 hover:text-amber-800 hover:bg-amber-50"
                            >
                              <ArchiveX className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {hasPermission('propostas_contratos', 'excluir') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteId(p.id)}
                              title="Excluir Registro Permanentemente"
                              className="h-8 w-8 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          {/* Menu de Ações Extras (Dropdown da Linha: Gerar Fatura) */}
                          {!isDiscarded && canCreateInvoice && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-slate-500 hover:text-slate-800"
                                  title="Mais ações"
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuItem
                                  onClick={() => handleGerarFatura(p)}
                                  disabled={checkingInvoiceId === p.id}
                                  className="text-xs cursor-pointer flex items-center gap-2 text-teal-800 font-medium"
                                >
                                  <Receipt className="h-3.5 w-3.5 text-teal-700" />
                                  <span>
                                    {checkingInvoiceId === p.id ? 'Verificando...' : 'Gerar Fatura'}
                                  </span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {!loading && filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <FileText className="h-8 w-8 text-slate-300" />
                          <p className="text-sm font-medium text-slate-600">
                            {hasActiveFilters
                              ? 'Nenhuma proposta encontrada para os filtros aplicados.'
                              : 'Nenhuma proposta cadastrada.'}
                          </p>
                          {hasActiveFilters && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleClearFilters}
                              className="mt-1 text-xs border-slate-300"
                            >
                              Limpar filtros
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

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

      {/* WhatsApp Share Dialog */}
      {whatsappShareTarget && (
        <WhatsAppShareDialog
          open={Boolean(whatsappShareTarget)}
          onOpenChange={(open) => !open && setWhatsappShareTarget(null)}
          proposal={whatsappShareTarget}
          client={whatsappShareTarget.expand?.cliente}
          onPrintPdf={() => {
            // Abrir formulário ou janela de impressão
            window.open(`/propostas-contratos/${whatsappShareTarget.id}/editar`, '_blank')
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
