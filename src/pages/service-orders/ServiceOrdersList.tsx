import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ServiceOrderModel, CustomerModel, getNextSequence } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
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
  Wrench,
  Eye,
  UserCheck,
  Loader2,
  Receipt,
  FileSpreadsheet,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Cpu,
  User,
  ArrowRight,
  Filter,
  Calendar,
  AlertTriangle,
  MoreVertical,
  Share2,
  Mail,
  MessageSquare,
  ChevronRight,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import ServiceOrderPreviewDialog from '@/components/documents/ServiceOrderPreviewDialog'
import { ServiceOrderWhatsAppDialog } from '@/components/service-orders/ServiceOrderWhatsAppDialog'
import { ServiceOrderEmailDialog } from '@/components/service-orders/ServiceOrderEmailDialog'
import { SolicitarOrcamentoModal } from '@/components/service-orders/SolicitarOrcamentoModal'
import { NegociarOrcamentoQuadroDialog } from '@/components/service-orders/NegociarOrcamentoQuadroDialog'
import { GenerateInvoiceFromOsModal } from '@/components/financial/GenerateInvoiceFromOsModal'
import { ServiceQuoteRequestModel, listServiceQuoteRequests } from '@/services/serviceQuoteService'
import { formatCurrency } from '@/lib/formatters'
import {
  MobileStickyBottomBar,
  MOBILE_PAGE_CONTAINER_CLASS,
  MOBILE_CARD_CLASS,
} from '@/components/mobile/MobileErgonomics'

export default function ServiceOrdersList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [orders, setOrders] = useState<ServiceOrderModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [usersList, setUsersList] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || 'all')
  const [priorityFilter, setPriorityFilter] = useState(
    () => searchParams.get('prioridade') || 'all',
  )
  const [prazoFilter, setPrazoFilter] = useState(() => searchParams.get('prazo') || 'all')
  const [assignFilter, setAssignFilter] = useState(() => searchParams.get('atribuicao') || 'all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  // Sincronizar estados dos filtros com searchParams da URL quando a URL mudar
  useEffect(() => {
    const s = searchParams.get('status') || 'all'
    const p = searchParams.get('prioridade') || 'all'
    const prz = searchParams.get('prazo') || 'all'
    const at = searchParams.get('atribuicao') || 'all'
    setStatusFilter(s)
    setPriorityFilter(p)
    setPrazoFilter(prz)
    setAssignFilter(at)
  }, [searchParams])

  const updateParamFilter = (paramKey: string, val: string, setter: (v: string) => void) => {
    setter(val)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!val || val === 'all') {
          next.delete(paramKey)
        } else {
          next.set(paramKey, val)
        }
        return next
      },
      { replace: true },
    )
  }

  const isOrderDelayed = (o: ServiceOrderModel) => {
    if (o.status === 'Concluida' || o.status === 'Cancelada') return false
    const prazoStr = o.data_conclusao_prevista || o.data_fim_prevista
    if (!prazoStr) return false
    const dPrazo = new Date(prazoStr)
    if (isNaN(dPrazo.getTime())) return false
    const now = new Date()
    return dPrazo < now
  }

  // Modal para atribuir a um técnico diretamente pela lista
  const [quickAssignModalOpen, setQuickAssignModalOpen] = useState(false)
  const [selectedOrderForAssign, setSelectedOrderForAssign] = useState<ServiceOrderModel | null>(
    null,
  )
  const [selectedTecnicoId, setSelectedTecnicoId] = useState('')
  const [savingAssign, setSavingAssign] = useState(false)

  // Estados para prévia rápida de documento na lista
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selectedOrderForPreview, setSelectedOrderForPreview] = useState<ServiceOrderModel | null>(
    null,
  )
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewItems, setPreviewItems] = useState<any[]>([])

  // Estados para compartilhamento (WhatsApp e E-mail) restrito a gestores
  const [whatsappShareTarget, setWhatsappShareTarget] = useState<ServiceOrderModel | null>(null)
  const [emailShareTarget, setEmailShareTarget] = useState<ServiceOrderModel | null>(null)
  const [shareItems, setShareItems] = useState<any[]>([])

  // Modal e estado para geração rápida de fatura da lista
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const [selectedOrderForInvoice, setSelectedOrderForInvoice] = useState<ServiceOrderModel | null>(
    null,
  )
  const [generatingInvoiceId, setGeneratingInvoiceId] = useState<string | null>(null)
  const [invoicesLinkedMap, setInvoicesLinkedMap] = useState<Record<string, string>>({})

  // Estados da Negociação de Orçamentos de Serviços
  const [activeTab, setActiveTab] = useState<'os' | 'orcamentos'>('os')
  const [quoteRequests, setQuoteRequests] = useState<ServiceQuoteRequestModel[]>([])
  const [loadingQuotes, setLoadingQuotes] = useState(false)
  const [solicitarModalOpen, setSolicitarModalOpen] = useState(false)
  const [selectedQuoteForNegotiation, setSelectedQuoteForNegotiation] =
    useState<ServiceQuoteRequestModel | null>(null)
  const [negotiationDialogOpen, setNegotiationDialogOpen] = useState(false)
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('all')

  const {
    user,
    isAdmin,
    isGestor,
    isSupervisor,
    isTecnico,
    isContratado,
    isTecnicoContratado,
    loggedEmployee,
    hasPermission,
    canGenerateInvoiceFromOS,
    canMoveStock,
  } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const loadData = async () => {
    setLoading(true)
    try {
      const [soRes, custRes, usersRes, rolesRes, invRes] = await Promise.all([
        pb.collection('service_orders').getFullList<ServiceOrderModel>({
          sort: '-created',
          expand: 'cliente,responsavel,endereco_execucao',
        }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('users').getFullList(),
        pb.collection('user_roles').getFullList(),
        pb
          .collection('invoices')
          .getFullList<{ id: string; numero: string; link_os?: string }>({
            filter: 'link_os != ""',
            fields: 'id,numero,link_os',
          })
          .catch(() => []),
      ])
      setOrders(soRes)
      setCustomers(custRes)

      const linkMap: Record<string, string> = {}
      invRes.forEach((inv) => {
        if (inv.link_os) {
          linkMap[inv.link_os] = inv.numero
        }
      })
      setInvoicesLinkedMap(linkMap)

      // Filtrar usuários técnicos
      const tecnicos = usersRes.filter((u: any) => {
        const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
        const roles = Array.isArray(r?.roles) ? r.roles : []
        return (
          u.email === 'rogeriodelfrate@gmail.com' ||
          r?.role === 'Admin' ||
          r?.nivel_acesso === 'Técnico' ||
          roles.includes('Técnico') ||
          roles.includes('Administrador')
        )
      })
      setUsersList(tecnicos.length > 0 ? tecnicos : usersRes)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar Ordens de Serviço', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleOpenQuickAssign = (o: ServiceOrderModel) => {
    setSelectedOrderForAssign(o)
    setSelectedTecnicoId(o.responsavel || '')
    setQuickAssignModalOpen(true)
  }

  const handleSaveQuickAssign = async () => {
    if (!selectedOrderForAssign) return
    setSavingAssign(true)
    try {
      await pb.collection('service_orders').update(selectedOrderForAssign.id, {
        responsavel: selectedTecnicoId || null,
      })
      toast({
        title: selectedTecnicoId ? 'OS atribuída ao técnico com sucesso!' : 'Atribuição removida.',
      })
      setQuickAssignModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao atribuir técnico',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSavingAssign(false)
    }
  }

  const isGestaoOS = Boolean(isAdmin || isGestor || isSupervisor)
  // Requisito 1: Botão Compartilhar acessível APENAS para gestores (mesmo padrão de canMoveStock)
  const canShareOS = Boolean(canMoveStock)

  // Handler assíncrono único de prévia (carrega itens e abre modal)
  const handleOpenPreview = async (o: ServiceOrderModel) => {
    setSelectedOrderForPreview(o)
    setPreviewLoading(true)
    try {
      const itemsRes = await pb.collection('service_order_items').getFullList({
        filter: `os = "${o.id}"`,
        expand: 'produto',
      })
      setPreviewItems(
        itemsRes.map((i: any) => ({
          id: i.id,
          produtoId: i.produto || '',
          tipo: i.tipo_item || 'produto',
          nome: i.nome_item || '',
          quantidade: i.quantidade || 1,
          unidade: i.expand?.produto?.unidade_medida || (i.tipo_item === 'produto' ? 'UN' : 'SV'),
          preco: i.preco_unitario || 0,
          subtotal: i.subtotal || 0,
        })),
      )
      setPreviewOpen(true)
    } catch (err) {
      console.error('Erro ao carregar itens da OS para preview:', err)
      setPreviewItems([])
      setPreviewOpen(true)
    } finally {
      setPreviewLoading(false)
    }
  }

  const loadQuotes = async () => {
    try {
      setLoadingQuotes(true)
      const list = await listServiceQuoteRequests({
        employeeId: isContratado || isTecnicoContratado ? loggedEmployee?.id : undefined,
      })
      setQuoteRequests(list)
    } catch (err) {
      console.warn('[ServiceOrdersList] Erro ao carregar orçamentos:', err)
    } finally {
      setLoadingQuotes(false)
    }
  }

  useEffect(() => {
    loadData()
    loadQuotes()

    // Inscrição em tempo real para atualizações de orçamentos de serviços
    let isSubscribed = true
    try {
      pb.collection('service_quote_requests')
        .subscribe('*', () => {
          if (isSubscribed) {
            loadQuotes()
          }
        })
        .catch(() => {})
    } catch {
      /* intentionally ignored */
    }

    return () => {
      isSubscribed = false
      try {
        pb.collection('service_quote_requests')
          .unsubscribe('*')
          .catch(() => {})
      } catch {
        /* intentionally ignored */
      }
    }
  }, [loggedEmployee?.id, isContratado, isTecnicoContratado])

  // Abre o modal de faturamento interativo para a OS (estritamente somente leitura sobre a OS)
  const handleOpenInvoiceModalForOrder = (order: ServiceOrderModel) => {
    setSelectedOrderForInvoice(order)
    setInvoiceModalOpen(true)
  }

  // Prepara itens e abre diálogo de compartilhamento WhatsApp
  const handleOpenWhatsAppShare = async (o: ServiceOrderModel) => {
    setWhatsappShareTarget(o)
    try {
      const itemsRes = await pb.collection('service_order_items').getFullList({
        filter: `os = "${o.id}"`,
        expand: 'produto',
      })
      setShareItems(
        itemsRes.map((i: any) => ({
          id: i.id,
          produtoId: i.produto || '',
          tipo: i.tipo_item || 'produto',
          nome: i.nome_item || '',
          quantidade: i.quantidade || 1,
          unidade: i.expand?.produto?.unidade_medida || (i.tipo_item === 'produto' ? 'UN' : 'SV'),
          preco: i.preco_unitario || 0,
          subtotal: i.subtotal || 0,
        })),
      )
    } catch {
      setShareItems([])
    }
  }

  // Prepara itens e abre diálogo de compartilhamento E-mail
  const handleOpenEmailShare = async (o: ServiceOrderModel) => {
    setEmailShareTarget(o)
    try {
      const itemsRes = await pb.collection('service_order_items').getFullList({
        filter: `os = "${o.id}"`,
        expand: 'produto',
      })
      setShareItems(
        itemsRes.map((i: any) => ({
          id: i.id,
          produtoId: i.produto || '',
          tipo: i.tipo_item || 'produto',
          nome: i.nome_item || '',
          quantidade: i.quantidade || 1,
          unidade: i.expand?.produto?.unidade_medida || (i.tipo_item === 'produto' ? 'UN' : 'SV'),
          preco: i.preco_unitario || 0,
          subtotal: i.subtotal || 0,
        })),
      )
    } catch {
      setShareItems([])
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('service_orders').delete(deleteId)
      toast({ title: 'Ordem de serviço removida.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao remover', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = orders.filter((o) => {
    // Regra de Acesso Personalizado:
    // - Técnicos e consultores veem SOMENTE as OSs atribuídas a eles.
    // - Ordens não atribuídas ficam acessíveis SOMENTE a supervisores e gestores (e administradores).
    // Pedidos do usuário (itens 3 e 4):
    // 3. "Para o técnico só devem aparecer as ordens de serviço em aberto em andamento ou pendentes."
    // 4. "Ordens já concluídas não devem aparecer para o técnico."
    if (!isAdmin && !isGestor && !isSupervisor) {
      // Se for apenas técnico / consultor / operacional sem cargo de gestão:
      if (!o.responsavel || o.responsavel !== user?.id) {
        return false
      }

      // Filtrar estritamente apenas status abertos, em andamento ou pendentes:
      // Status 'Concluida' e 'Cancelada' não aparecem para o técnico.
      const statusPermitidosParaTecnico = ['Aberta', 'Em Andamento', 'Aguardando Pecas']
      if (!statusPermitidosParaTecnico.includes(o.status || '')) {
        return false
      }
    }

    const matchesSearch =
      o.numero.toLowerCase().includes(search.toLowerCase()) ||
      (o.descricao || '').toLowerCase().includes(search.toLowerCase()) ||
      (o.motivo_abertura || '').toLowerCase().includes(search.toLowerCase()) ||
      (o.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter
    const matchesPriority = priorityFilter === 'all' || o.prioridade === priorityFilter
    const matchesAssign =
      assignFilter === 'all'
        ? true
        : assignFilter === 'unassigned'
          ? !o.responsavel
          : assignFilter === 'my'
            ? o.responsavel === user?.id
            : true

    let matchesPrazo = true
    if (prazoFilter === 'atrasadas') {
      matchesPrazo = isOrderDelayed(o)
    } else if (prazoFilter === 'no_prazo') {
      matchesPrazo = !isOrderDelayed(o)
    }

    return matchesSearch && matchesStatus && matchesPriority && matchesAssign && matchesPrazo
  })

  const getPriorityBadge = (p?: string) => {
    switch (p) {
      case 'Urgente':
        return <Badge className="bg-rose-100 text-rose-800 border-rose-300">Urgente</Badge>
      case 'Alta':
        return <Badge className="bg-amber-100 text-amber-800 border-amber-300">Alta</Badge>
      case 'Media':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-300">Média</Badge>
      default:
        return <Badge className="bg-slate-100 text-slate-700">Baixa</Badge>
    }
  }

  const getStatusBadge = (s?: string) => {
    switch (s) {
      case 'Concluida':
        return <Badge className="bg-emerald-100 text-emerald-800">Concluída</Badge>
      case 'Em Andamento':
        return <Badge className="bg-blue-100 text-blue-800">Em Andamento</Badge>
      case 'Aguardando Pecas':
        return <Badge className="bg-amber-100 text-amber-800">Aguardando Peças</Badge>
      case 'Cancelada':
        return <Badge className="bg-slate-100 text-slate-600">Cancelada</Badge>
      default:
        return <Badge className="bg-teal-100 text-teal-800">Aberta</Badge>
    }
  }

  // Definição da bolinha de status operacional para a listagem
  // - VERMELHA: OS concluída COM PENDÊNCIAS (status 'Concluida' && status_conclusao 'Concluído com pendências')
  // - ROXA: OS atrasada (isOrderDelayed(o))
  // - DEMAIS: paleta operacional padrão do app (Aberta: teal/ciano, Em Andamento: azul, Aguardando Peças: âmbar, Concluída: verde, Cancelada: cinza)
  const getOrderStatusDotInfo = (o: ServiceOrderModel) => {
    if (o.status === 'Concluida' && o.status_conclusao === 'Concluído com pendências') {
      return {
        colorClass: 'bg-rose-500 shadow-rose-500/50',
        ringClass: 'ring-rose-500/20',
        borderClass: 'border-rose-300',
        label: 'Concluída com pendências',
        priorityTag: 'Pendente',
      }
    }
    if (isOrderDelayed(o)) {
      return {
        colorClass: 'bg-purple-600 shadow-purple-600/50',
        ringClass: 'ring-purple-500/20',
        borderClass: 'border-purple-300',
        label: 'Atrasada',
        priorityTag: 'Atrasada',
      }
    }
    switch (o.status) {
      case 'Concluida':
        return {
          colorClass: 'bg-emerald-500 shadow-emerald-500/50',
          ringClass: 'ring-emerald-500/20',
          borderClass: 'border-emerald-300',
          label: 'Concluída',
        }
      case 'Em Andamento':
        return {
          colorClass: 'bg-blue-500 shadow-blue-500/50',
          ringClass: 'ring-blue-500/20',
          borderClass: 'border-blue-300',
          label: 'Em Andamento',
        }
      case 'Aguardando Pecas':
        return {
          colorClass: 'bg-amber-500 shadow-amber-500/50',
          ringClass: 'ring-amber-500/20',
          borderClass: 'border-amber-300',
          label: 'Aguardando Peças',
        }
      case 'Cancelada':
        return {
          colorClass: 'bg-slate-400 shadow-slate-400/50',
          ringClass: 'ring-slate-400/20',
          borderClass: 'border-slate-300',
          label: 'Cancelada',
        }
      default:
        return {
          colorClass: 'bg-teal-500 shadow-teal-500/50',
          ringClass: 'ring-teal-500/20',
          borderClass: 'border-teal-300',
          label: 'Aberta',
        }
    }
  }

  return (
    <div className={MOBILE_PAGE_CONTAINER_CLASS}>
      {/* Header com Botão "Solicitar Orçamento" */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Ordens de Serviço (OS)
          </h2>
          <p className="text-xs text-slate-500">
            Controle de serviços em campo, requisição e baixa de peças, apontamentos e negociação de
            orçamentos com técnicos contratados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botão "Solicitar Orçamento" - visível para quem gerencia OS (Admin/Gestor/Supervisor/Coordenador) */}
          {isGestaoOS && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSolicitarModalOpen(true)}
              className="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 font-semibold text-xs shadow-2xs gap-1.5 min-h-[44px] sm:min-h-9"
            >
              <FileSpreadsheet className="h-4 w-4 text-amber-700" />
              Solicitar Orçamento
            </Button>
          )}

          {hasPermission('ordens_servico', 'create') && (
            <Link to="/ordens-servico/novo" className="hidden lg:inline-flex">
              <Button
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Ordem de Serviço
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Tabs de Alternância: Ordens de Serviço vs Orçamentos de Serviços (Negociação) */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('os')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'os'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          Ordens de Serviço ({orders.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orcamentos')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'orcamentos'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Orçamentos &amp; Negociações ({quoteRequests.length})
          {quoteRequests.some(
            (q) =>
              (q.status === 'pendente_tecnico' && (isContratado || isTecnicoContratado)) ||
              (q.status === 'pendente_gestor' && isGestaoOS),
          ) && <span className="flex h-2 w-2 rounded-full bg-rose-500 animate-ping" />}
        </button>
      </div>

      {activeTab === 'orcamentos' ? (
        /* =================== ABA ORÇAMENTOS & NEGOCIAÇÕES =================== */
        <div className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700">Filtrar por Status:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {['all', 'pendente_tecnico', 'pendente_gestor', 'aceito', 'recusado'].map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setQuoteStatusFilter(st)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border ${
                            quoteStatusFilter === st
                              ? 'bg-amber-600 text-white border-amber-700'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {st === 'all'
                            ? 'Todos'
                            : st === 'pendente_tecnico'
                              ? 'Pendente Técnico'
                              : st === 'pendente_gestor'
                                ? 'Pendente Gestão'
                                : st === 'aceito'
                                  ? 'Aceitos'
                                  : 'Recusados'}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                {isGestaoOS && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setSolicitarModalOpen(true)}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold gap-1.5 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nova Solicitação de Orçamento
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ========================================================================= */}
          {/* VISÃO MOBILE (<1024px): CARDS VERTICAIS DE ORÇAMENTOS DE SERVIÇO           */}
          {/* ========================================================================= */}
          <div className="lg:hidden space-y-3">
            {quoteRequests
              .filter((q) => (quoteStatusFilter === 'all' ? true : q.status === quoteStatusFilter))
              .map((q) => {
                const valorAtual = q.valor_final ?? q.valor_proposto
                const isPendenteAcaoAtual =
                  (q.status === 'pendente_tecnico' && (isContratado || isTecnicoContratado)) ||
                  (q.status === 'pendente_gestor' && isGestaoOS)

                return (
                  <Card
                    key={`mobile-quote-${q.id}`}
                    className={`${MOBILE_CARD_CLASS} ${
                      isPendenteAcaoAtual ? 'border-amber-300 bg-amber-50/20' : ''
                    }`}
                  >
                    <CardContent className="p-0 space-y-3">
                      {/* Linha 1: Número + Status + Última Ação */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-base font-extrabold text-amber-900">
                            {q.numero}
                          </span>
                          {q.status === 'aceito' ? (
                            <Badge className="bg-emerald-600 text-white text-[10px]">Aceito</Badge>
                          ) : q.status === 'recusado' ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Recusado
                            </Badge>
                          ) : q.status === 'pendente_gestor' ? (
                            <Badge className="bg-amber-500 text-white text-[10px] animate-pulse">
                              Pendente Gestão
                            </Badge>
                          ) : (
                            <Badge className="bg-sky-600 text-white text-[10px] animate-pulse">
                              Pendente Técnico
                            </Badge>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 font-medium shrink-0 pt-0.5">
                          Última ação:{' '}
                          <strong className="capitalize">
                            {q.ultima_acao_por === 'gestor' ? 'Gestão' : 'Técnico'}
                          </strong>
                        </span>
                      </div>

                      {/* Linha 2: Técnico Contratado */}
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Técnico Contratado
                        </span>
                        <div className="text-sm font-bold text-slate-900 leading-snug break-words flex items-center gap-1.5 pt-0.5">
                          <User className="h-4 w-4 text-slate-400 shrink-0" />
                          <span>{q.expand?.tecnico_contratado?.nome || 'Técnico Contratado'}</span>
                        </div>
                      </div>

                      {/* Linha 3: Escopo do Serviço */}
                      {q.descricao_escopo && (
                        <div className="text-xs text-slate-600 line-clamp-2 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                          {q.descricao_escopo}
                        </div>
                      )}

                      {/* Linha 4: Quantidade de Equipamentos e Valor Atual */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Equipamentos
                          </span>
                          <span className="text-xs font-semibold text-slate-700">
                            {q.quantidade_equipamentos} un.
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Valor Proposto / Final
                          </span>
                          <span className="text-lg font-black font-mono text-slate-900 tracking-tight">
                            {formatCurrency(valorAtual)}
                          </span>
                        </div>
                      </div>

                      {/* Linha 5: Ação com alvo de toque grande (≥44px) */}
                      <div className="pt-2 border-t border-slate-100 flex justify-end">
                        <Button
                          type="button"
                          onClick={() => {
                            setSelectedQuoteForNegotiation(q)
                            setNegotiationDialogOpen(true)
                          }}
                          className={`w-full min-h-[44px] text-xs font-semibold gap-1.5 shadow-2xs ${
                            isPendenteAcaoAtual
                              ? 'bg-amber-600 hover:bg-amber-700 text-white'
                              : 'text-slate-700 border border-slate-300 bg-white hover:bg-slate-50'
                          }`}
                        >
                          {isPendenteAcaoAtual ? (
                            <>
                              <Clock className="h-4 w-4" />
                              Responder Negociação
                            </>
                          ) : (
                            <>
                              <Eye className="h-4 w-4" />
                              Abrir Quadro de Negociação
                            </>
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}

            {!loadingQuotes && quoteRequests.length === 0 && (
              <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50">
                <FileSpreadsheet className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                <h4 className="text-sm font-semibold text-slate-800">
                  Nenhuma solicitação de orçamento registrada
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Clique em &quot;Solicitar Orçamento&quot; para iniciar uma negociação com um
                  técnico contratado.
                </p>
              </Card>
            )}
          </div>

          {/* ========================================================================= */}
          {/* VISÃO DESKTOP (≥1024px): TABELA ATUAL RIGOROSAMENTE INTACTA               */}
          {/* ========================================================================= */}
          <Card className="border-slate-200 shadow-sm hidden lg:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Número</th>
                      <th className="px-4 py-3">Técnico Contratado</th>
                      <th className="px-4 py-3">Escopo do Serviço</th>
                      <th className="px-4 py-3 text-center">Qtd. Equip.</th>
                      <th className="px-4 py-3 text-right">Valor Atual</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-center">Última Ação</th>
                      <th className="px-4 py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {quoteRequests
                      .filter((q) =>
                        quoteStatusFilter === 'all' ? true : q.status === quoteStatusFilter,
                      )
                      .map((q) => {
                        const valorAtual = q.valor_final ?? q.valor_proposto
                        const isPendenteAcaoAtual =
                          (q.status === 'pendente_tecnico' &&
                            (isContratado || isTecnicoContratado)) ||
                          (q.status === 'pendente_gestor' && isGestaoOS)

                        return (
                          <tr
                            key={q.id}
                            className={`hover:bg-slate-50/80 transition-colors ${
                              isPendenteAcaoAtual ? 'bg-amber-50/40' : ''
                            }`}
                          >
                            <td className="px-4 py-3.5 font-mono font-bold text-amber-900">
                              {q.numero}
                            </td>
                            <td className="px-4 py-3.5 font-medium text-slate-800">
                              <div className="flex items-center gap-1.5">
                                <User className="h-3.5 w-3.5 text-slate-400" />
                                <span>
                                  {q.expand?.tecnico_contratado?.nome || 'Técnico Contratado'}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-slate-600 truncate max-w-[220px]">
                              {q.descricao_escopo}
                            </td>
                            <td className="px-4 py-3.5 text-center font-semibold text-slate-700">
                              {q.quantidade_equipamentos} un.
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                              {formatCurrency(valorAtual)}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              {q.status === 'aceito' ? (
                                <Badge className="bg-emerald-600 text-white text-[10px]">
                                  Aceito
                                </Badge>
                              ) : q.status === 'recusado' ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Recusado
                                </Badge>
                              ) : q.status === 'pendente_gestor' ? (
                                <Badge className="bg-amber-500 text-white text-[10px] animate-pulse">
                                  Pendente Gestão
                                </Badge>
                              ) : (
                                <Badge className="bg-sky-600 text-white text-[10px] animate-pulse">
                                  Pendente Técnico
                                </Badge>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center text-[11px] text-slate-500">
                              <span className="font-semibold capitalize">
                                {q.ultima_acao_por === 'gestor' ? 'Gestão' : 'Técnico'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant={isPendenteAcaoAtual ? 'default' : 'outline'}
                                onClick={() => {
                                  setSelectedQuoteForNegotiation(q)
                                  setNegotiationDialogOpen(true)
                                }}
                                className={`h-7 px-2.5 text-xs font-semibold gap-1 ${
                                  isPendenteAcaoAtual
                                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                    : 'text-slate-700 border-slate-300'
                                }`}
                              >
                                {isPendenteAcaoAtual ? (
                                  <>
                                    <Clock className="h-3 w-3" />
                                    Responder
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    Abrir Quadro
                                  </>
                                )}
                              </Button>
                            </td>
                          </tr>
                        )
                      })}

                    {!loadingQuotes && quoteRequests.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-400">
                          <FileSpreadsheet className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                          <p className="font-medium text-slate-600">
                            Nenhuma solicitação de orçamento registrada.
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Clique em &quot;Solicitar Orçamento&quot; para iniciar uma negociação
                            com um técnico contratado.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        /* =================== ABA ORDENS DE SERVIÇO (PADRÃO) =================== */
        <>
          {/* Filter Bar */}
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Buscar por número, cliente ou serviço..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 text-xs h-9"
                  />
                </div>
                <div>
                  <select
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                    value={statusFilter}
                    onChange={(e) => updateParamFilter('status', e.target.value, setStatusFilter)}
                  >
                    <option value="all">Todos os Status</option>
                    <option value="Aberta">Aberta</option>
                    <option value="Em Andamento">Em Andamento</option>
                    <option value="Aguardando Pecas">Aguardando Peças</option>
                    <option value="Concluida">Concluída</option>
                    <option value="Cancelada">Cancelada</option>
                  </select>
                </div>
                <div>
                  <select
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                    value={priorityFilter}
                    onChange={(e) =>
                      updateParamFilter('prioridade', e.target.value, setPriorityFilter)
                    }
                  >
                    <option value="all">Todas as Prioridades</option>
                    <option value="Urgente">Urgente</option>
                    <option value="Alta">Alta</option>
                    <option value="Media">Média</option>
                    <option value="Baixa">Baixa</option>
                  </select>
                </div>
                <div>
                  <select
                    className={`h-9 w-full rounded-md border px-3 text-xs font-medium ${
                      prazoFilter === 'atrasadas'
                        ? 'border-rose-400 bg-rose-50 text-rose-900'
                        : 'border-slate-200 bg-white text-slate-800'
                    }`}
                    value={prazoFilter}
                    onChange={(e) => updateParamFilter('prazo', e.target.value, setPrazoFilter)}
                  >
                    <option value="all">Todos os Prazos</option>
                    <option value="atrasadas">⚠️ Em Atraso (SLA Estourado)</option>
                    <option value="no_prazo">No Prazo</option>
                  </select>
                </div>
                {(isAdmin || isGestor || isSupervisor) && (
                  <div className="sm:col-span-2 md:col-span-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Filtro de Atribuição:
                      </span>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => updateParamFilter('atribuicao', 'all', setAssignFilter)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border ${
                            assignFilter === 'all'
                              ? 'bg-teal-700 text-white border-teal-800'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          Todas as OSs
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateParamFilter('atribuicao', 'unassigned', setAssignFilter)
                          }
                          className={`px-2.5 py-1 rounded text-xs font-medium border ${
                            assignFilter === 'unassigned'
                              ? 'bg-amber-600 text-white border-amber-700'
                              : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                          }`}
                        >
                          Não Atribuídas (Pendente de Técnico)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateParamFilter('atribuicao', 'my', setAssignFilter)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border ${
                            assignFilter === 'my'
                              ? 'bg-blue-700 text-white border-blue-800'
                              : 'bg-white text-blue-800 border-blue-200 hover:bg-blue-50'
                          }`}
                        >
                          Minhas OSs
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {/* Banner de filtro ativo quando vindo do dashboard */}
                {(statusFilter !== 'all' ||
                  priorityFilter !== 'all' ||
                  prazoFilter !== 'all' ||
                  assignFilter !== 'all') && (
                  <div className="sm:col-span-2 md:col-span-4 flex flex-wrap items-center justify-between gap-2 p-2 bg-slate-50 border border-slate-200 rounded text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                      <span className="font-semibold">Filtros aplicados:</span>
                      {prazoFilter === 'atrasadas' && (
                        <Badge className="bg-rose-100 text-rose-800 border-rose-300 gap-1 text-[11px]">
                          ⚠️ Apenas OSs em Atraso
                        </Badge>
                      )}
                      {prazoFilter === 'no_prazo' && (
                        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[11px]">
                          No Prazo
                        </Badge>
                      )}
                      {statusFilter !== 'all' && (
                        <Badge className="bg-blue-100 text-blue-800 border-blue-300 text-[11px]">
                          Status: {statusFilter}
                        </Badge>
                      )}
                      {priorityFilter !== 'all' && (
                        <Badge className="bg-purple-100 text-purple-800 border-purple-300 text-[11px]">
                          Prioridade: {priorityFilter}
                        </Badge>
                      )}
                      {assignFilter === 'unassigned' && (
                        <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[11px]">
                          Não Atribuídas
                        </Badge>
                      )}
                      {assignFilter === 'my' && (
                        <Badge className="bg-sky-100 text-sky-800 border-sky-300 text-[11px]">
                          Minhas OSs
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setStatusFilter('all')
                        setPriorityFilter('all')
                        setPrazoFilter('all')
                        setAssignFilter('all')
                        setSearchParams({}, { replace: true })
                      }}
                      className="h-7 text-xs text-slate-500 hover:text-slate-800"
                    >
                      Limpar filtros
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ========================================================================= */}
          {/* VISÃO MOBILE (<1024px): CARDS DE LINHA INTEIRA COM BOLINHA DE STATUS      */}
          {/* ========================================================================= */}
          {/* Legenda operacional de Status das bolinhas coloridas */}
          <div className="lg:hidden p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs uppercase tracking-wider text-slate-400">
                Status Operacional
              </span>
              <span className="text-[11px] text-slate-400">Toque no card para abrir a OS</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-rose-500 shadow-sm shrink-0" />
                <span className="truncate">Vermelha: Pendências</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-purple-600 shadow-sm shrink-0" />
                <span className="truncate">Roxa: Atrasada</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-teal-500 shadow-sm shrink-0" />
                <span className="truncate">Teal: Aberta</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-blue-500 shadow-sm shrink-0" />
                <span className="truncate">Azul: Em Andamento</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-amber-500 shadow-sm shrink-0" />
                <span className="truncate">Âmbar: Aguardando Peças</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-emerald-500 shadow-sm shrink-0" />
                <span className="truncate">Verde: Concluída OK</span>
              </div>
            </div>
          </div>

          <div className="lg:hidden flex flex-col gap-3">
            {filtered.map((o) => {
              const prazo = o.data_conclusao_prevista || o.data_fim_prevista
              const delayed = isOrderDelayed(o)
              const hasLinkedInvoice = Boolean(invoicesLinkedMap[o.id])
              const dotInfo = getOrderStatusDotInfo(o)
              const nomeCliente = o.expand?.cliente?.nome_razao || 'Cliente não identificado'
              const nomeUnidade = o.expand?.endereco_execucao?.nome_unidade
              const resumoChamado =
                o.descricao?.trim() ||
                o.motivo_abertura?.trim() ||
                o.observacoes?.trim() ||
                'Sem descrição informada'

              return (
                <div
                  key={`mobile-os-${o.id}`}
                  className="w-full rounded-xl border border-slate-200 bg-white hover:border-slate-300 shadow-sm hover:shadow-md transition-all overflow-hidden"
                >
                  {/* Botão/Área de toque principal de linha inteira que abre a OS */}
                  <button
                    type="button"
                    onClick={() => navigate(`/ordens-servico/${o.id}/editar`)}
                    className="w-full text-left p-4 flex flex-col gap-2.5 active:bg-slate-50 transition-colors cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-teal-500/50"
                  >
                    {/* Linha superior: Nome do Cliente + Unidade (se houver) + Bolinha de Status */}
                    <div className="flex items-start justify-between gap-3 w-full">
                      <div className="min-w-0 flex-1">
                        <h3
                          className="text-base font-bold text-slate-900 tracking-tight leading-snug line-clamp-2"
                          title={nomeCliente}
                        >
                          {nomeCliente}
                        </h3>
                        {nomeUnidade && (
                          <div
                            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md mt-1 border border-teal-200/70 max-w-full truncate"
                            title={`Unidade: ${nomeUnidade}`}
                          >
                            <span className="text-teal-600 font-medium">Unidade:</span>
                            <span className="truncate">{nomeUnidade}</span>
                          </div>
                        )}
                      </div>

                      {/* Bolinha do status colorida (com halo e identificação) */}
                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                        <span
                          className={`h-4 w-4 rounded-full ${dotInfo.colorClass} ring-4 ${dotInfo.ringClass} inline-block`}
                          title={dotInfo.label}
                          aria-label={dotInfo.label}
                        />
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      </div>
                    </div>

                    {/* Linha do Número da OS + Badges contextuais */}
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-extrabold text-teal-900 bg-teal-50/80 px-2 py-0.5 rounded border border-teal-200">
                          {o.numero}
                        </span>
                        {getStatusBadge(o.status)}
                        {delayed && (
                          <Badge className="bg-purple-100 text-purple-900 border-purple-300 text-[10px] px-1.5 py-0 font-bold">
                            Atrasada
                          </Badge>
                        )}
                        {o.status === 'Concluida' &&
                          o.status_conclusao === 'Concluído com pendências' && (
                            <Badge className="bg-rose-100 text-rose-900 border-rose-300 text-[10px] px-1.5 py-0 font-bold">
                              Com Pendências
                            </Badge>
                          )}
                        {getPriorityBadge(o.prioridade)}
                      </div>

                      {hasLinkedInvoice && (
                        <span
                          title={`Fatura ${invoicesLinkedMap[o.id]} já vinculada`}
                          className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0"
                        >
                          <Receipt className="h-3 w-3 mr-1" />
                          {invoicesLinkedMap[o.id]}
                        </span>
                      )}
                    </div>

                    {/* Resumo do chamado (uma linha: descrição do serviço/demanda, truncada) */}
                    <div className="w-full bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Resumo do Chamado
                      </span>
                      <p
                        className="text-xs text-slate-700 font-medium truncate leading-relaxed"
                        title={resumoChamado}
                      >
                        {resumoChamado}
                      </p>
                    </div>

                    {/* Dados complementares em texto legível: Técnico + Datas */}
                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {o.expand?.responsavel?.name ||
                            o.expand?.responsavel?.email ||
                            'Sem técnico'}
                        </span>
                      </div>
                      <div className="text-right truncate">
                        {prazo ? (
                          <span
                            className={delayed ? 'text-purple-700 font-bold' : 'text-slate-600'}
                          >
                            Prazo: {formatDate(prazo)}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            Abertura: {formatDate(o.data_abertura)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Ações operacionais rápidas no rodapé do card (altura >=48px) */}
                  <div className="p-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    {/* (a) Ver PDF com estado explícito de carregamento */}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={previewLoading && selectedOrderForPreview?.id === o.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleOpenPreview(o)
                      }}
                      className="flex-1 min-h-[48px] px-3 text-blue-900 border-blue-200 bg-white hover:bg-blue-50 text-xs font-bold gap-1.5 disabled:opacity-70"
                      title="Ver Documento / PDF da OS"
                    >
                      {previewLoading && selectedOrderForPreview?.id === o.id ? (
                        <>
                          <Loader2 className="h-4 w-4 text-blue-800 animate-spin" />
                          <span className="truncate">Carregando itens...</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4 text-blue-800" />
                          <span>Ver PDF</span>
                        </>
                      )}
                    </Button>

                    {/* (b) Atribuir Técnico (gestores/admin) */}
                    {(isAdmin || isGestor || isSupervisor) && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenQuickAssign(o)
                        }}
                        className="min-h-[48px] px-3 text-teal-800 border-teal-200 bg-white hover:bg-teal-50 text-xs font-bold gap-1.5"
                        title="Atribuir Técnico"
                      >
                        <UserCheck className="h-4 w-4 text-teal-700" />
                        <span className="hidden xs:inline">Atribuir</span>
                      </Button>
                    )}

                    {/* (c) Gerar Fatura / Fatura Vinculada */}
                    {canGenerateInvoiceFromOS &&
                      (hasLinkedInvoice ? (
                        <div
                          title={`Fatura ${invoicesLinkedMap[o.id]} já vinculada`}
                          onClick={(e) => e.stopPropagation()}
                          className="min-h-[48px] px-3 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 flex items-center justify-center gap-1.5 text-xs font-bold font-mono"
                        >
                          <Receipt className="h-4 w-4 text-emerald-700" />
                          <span>Fat. {invoicesLinkedMap[o.id]}</span>
                        </div>
                      ) : o.status === 'Concluida' ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleOpenInvoiceModalForOrder(o)
                          }}
                          className="min-h-[48px] px-3 text-emerald-800 border-emerald-300 bg-white hover:bg-emerald-50 text-xs font-bold gap-1.5"
                          title="Gerar Fatura Financeira"
                        >
                          <Receipt className="h-4 w-4 text-emerald-700" />
                          <span>Faturar</span>
                        </Button>
                      ) : null)}

                    {/* (d) Compartilhar (visível para Admin/Gestor/Coordenador/Supervisor) */}
                    {canShareOS && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation()
                            }}
                            className="min-h-[48px] px-3 text-teal-900 border-teal-300 bg-white hover:bg-teal-50 text-xs font-bold gap-1.5"
                            title="Compartilhar Ordem de Serviço"
                          >
                            <Share2 className="h-4 w-4 text-teal-700" />
                            <span className="hidden sm:inline">Compartilhar</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56 text-xs">
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenWhatsAppShare(o)
                            }}
                            className="py-3 cursor-pointer text-emerald-800 font-medium"
                          >
                            <MessageSquare className="h-4 w-4 mr-2 text-emerald-600" />
                            Compartilhar via WhatsApp
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenEmailShare(o)
                            }}
                            className="py-3 cursor-pointer text-teal-800 font-medium"
                          >
                            <Mail className="h-4 w-4 mr-2 text-teal-700" />
                            Enviar por E-mail
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    {/* (e) Excluir (se tiver permissão) */}
                    {hasPermission('ordens_servico', 'delete') && o.status !== 'Concluida' && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeleteId(o.id)
                        }}
                        className="min-h-[48px] min-w-[48px] p-0 border-rose-200 text-rose-600 hover:bg-rose-50"
                        title="Excluir Ordem de Serviço"
                        aria-label="Excluir Ordem de Serviço"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}

            {!loading && filtered.length === 0 && (
              <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50">
                <Wrench className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                <h4 className="text-sm font-semibold text-slate-800">
                  Nenhuma ordem de serviço encontrada
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Ajuste os filtros de pesquisa ou crie uma nova OS pelo botão abaixo.
                </p>
              </Card>
            )}
          </div>

          {/* ========================================================================= */}
          {/* VISÃO DESKTOP (≥1024px): TABELA ATUAL RIGOROSAMENTE INTACTA               */}
          {/* ========================================================================= */}
          <Card className="border-slate-200 shadow-sm hidden lg:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Número</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Descrição do Serviço</th>
                      <th className="px-4 py-3">Responsável</th>
                      <th className="px-4 py-3 text-center">Prioridade</th>
                      <th className="px-4 py-3">Data Abertura</th>
                      <th className="px-4 py-3">Término Previsto</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                          {o.numero}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800">
                          {o.expand?.cliente?.nome_razao || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 truncate max-w-[200px]">
                          {o.descricao || 'Atendimento técnico'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={
                                o.responsavel
                                  ? 'text-slate-700 font-medium'
                                  : 'text-amber-700 font-semibold italic'
                              }
                            >
                              {o.expand?.responsavel?.name ||
                                o.expand?.responsavel?.email ||
                                'Não atribuída'}
                            </span>
                            {(isAdmin || isGestor || isSupervisor) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleOpenQuickAssign(o)}
                                title="Atribuir a um Técnico"
                                className="h-6 w-6 text-slate-400 hover:text-teal-700"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {getPriorityBadge(o.prioridade)}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          {formatDate(o.data_abertura)}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                          {(() => {
                            const prazo = o.data_conclusao_prevista || o.data_fim_prevista
                            const delayed = isOrderDelayed(o)
                            if (!prazo) return <span className="text-slate-400">—</span>
                            return (
                              <div className="flex items-center gap-1">
                                <span
                                  className={
                                    delayed ? 'text-rose-700 font-semibold' : 'text-slate-600'
                                  }
                                >
                                  {formatDate(prazo)}
                                </span>
                                {delayed && (
                                  <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[9px] px-1 py-0">
                                    Atrasada
                                  </Badge>
                                )}
                              </div>
                            )
                          })()}
                        </td>
                        <td className="px-4 py-3.5 text-center">{getStatusBadge(o.status)}</td>
                        <td className="px-4 py-3.5 text-right space-x-1">
                          {/* Requisito 1: Gerar Fatura para OSs Concluídas sem fatura vinculada (somente gestores/admin) */}
                          {canGenerateInvoiceFromOS &&
                            o.status === 'Concluida' &&
                            !invoicesLinkedMap[o.id] && (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Gerar Fatura Financeira da OS"
                                disabled={generatingInvoiceId === o.id}
                                className="h-8 w-8 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                                onClick={() => handleOpenInvoiceModalForOrder(o)}
                              >
                                {generatingInvoiceId === o.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Receipt className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}
                          {invoicesLinkedMap[o.id] && (
                            <span
                              title={`Fatura ${invoicesLinkedMap[o.id]} já vinculada`}
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                            >
                              {invoicesLinkedMap[o.id]}
                            </span>
                          )}

                          {/* Botão Compartilhar Desktop (Apenas Gestores: Admin, Gestor, Coordenador, Supervisor) */}
                          {canShareOS && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Compartilhar OS (WhatsApp / E-mail)"
                                  className="h-8 w-8 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                                >
                                  <Share2 className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56 text-xs">
                                <DropdownMenuItem
                                  onClick={() => handleOpenWhatsAppShare(o)}
                                  className="py-2 cursor-pointer text-emerald-800 font-medium"
                                >
                                  <MessageSquare className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                  Compartilhar via WhatsApp
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenEmailShare(o)}
                                  className="py-2 cursor-pointer text-teal-800 font-medium"
                                >
                                  <Mail className="h-3.5 w-3.5 mr-2 text-teal-700" />
                                  Enviar por E-mail (SMTP)
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}

                          <Button
                            variant="ghost"
                            size="icon"
                            title="Ver Documento / PDF do Cliente"
                            className="h-8 w-8 text-blue-900 hover:text-blue-950 hover:bg-blue-50"
                            onClick={() => handleOpenPreview(o)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Link to={`/ordens-servico/${o.id}/editar`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              title={
                                o.status === 'Concluida'
                                  ? 'Visualizar OS Concluída (Bloqueada)'
                                  : 'Editar OS'
                              }
                              className={`h-8 w-8 ${
                                o.status === 'Concluida'
                                  ? 'text-slate-400 hover:text-slate-700'
                                  : 'text-slate-600 hover:text-teal-700'
                              }`}
                            >
                              {o.status === 'Concluida' ? (
                                <Eye className="h-3.5 w-3.5 text-slate-500" />
                              ) : (
                                <Edit2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </Link>
                          {hasPermission('ordens_servico', 'delete') &&
                            o.status !== 'Concluida' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setDeleteId(o.id)}
                                className="h-8 w-8 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                        </td>
                      </tr>
                    ))}
                    {!loading && filtered.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Nenhuma ordem de serviço encontrada com os filtros selecionados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Modal de Solicitação de Orçamento ao Técnico Contratado */}
      <SolicitarOrcamentoModal
        open={solicitarModalOpen}
        onOpenChange={setSolicitarModalOpen}
        onSuccess={() => {
          loadQuotes()
          setActiveTab('orcamentos')
        }}
      />

      {/* Quadro Completo de Negociação do Orçamento de Serviço */}
      <NegociarOrcamentoQuadroDialog
        open={negotiationDialogOpen}
        onOpenChange={setNegotiationDialogOpen}
        quote={selectedQuoteForNegotiation}
        onSuccess={() => {
          loadQuotes()
        }}
      />
      {/* Modal de Prévia de Documento da OS da Lista */}
      {selectedOrderForPreview && (
        <ServiceOrderPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          order={{
            ...selectedOrderForPreview,
            data_inicio_real: selectedOrderForPreview.data_inicio_real,
            hora_inicio_real: selectedOrderForPreview.hora_inicio_real,
            data_fim_real: selectedOrderForPreview.data_fim_real,
            hora_fim_real: selectedOrderForPreview.hora_fim_real,
            hora_inicio:
              selectedOrderForPreview.hora_inicio_real ||
              selectedOrderForPreview.hora_inicio ||
              selectedOrderForPreview.horario_inicio_previsto,
            hora_fim:
              selectedOrderForPreview.hora_fim_real ||
              selectedOrderForPreview.hora_fim ||
              selectedOrderForPreview.horario_conclusao_previsto,
          }}
          client={selectedOrderForPreview.expand?.cliente || null}
          executionAddress={selectedOrderForPreview.expand?.endereco_execucao || null}
          items={previewItems}
          responsavelNome={
            selectedOrderForPreview.expand?.responsavel?.name ||
            selectedOrderForPreview.expand?.responsavel?.email
          }
          canSeePrices={Boolean(isAdmin || isGestor || isSupervisor)}
          loading={previewLoading}
        />
      )}

      {/* Modal de Atribuição a um Técnico */}
      <Dialog open={quickAssignModalOpen} onOpenChange={setQuickAssignModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <UserCheck className="h-5 w-5 text-teal-700" />
              Atribuir OS {selectedOrderForAssign?.numero} a um Técnico
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Ordens de serviço não atribuídas ficam restritas a supervisores e gestores. Ao
              atribuir a um técnico, ele passa a ter acesso para executar o serviço.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Selecione o Técnico Responsável *
              </label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedTecnicoId}
                onChange={(e) => setSelectedTecnicoId(e.target.value)}
              >
                <option value="">Não atribuído (Deixar pendente)</option>
                {usersList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.email}{' '}
                    {u.email === 'rogeriodelfrate@gmail.com' ? '(Admin/Técnico)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setQuickAssignModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              disabled={savingAssign}
              onClick={handleSaveQuickAssign}
            >
              {savingAssign ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Atribuição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de Compartilhamento via WhatsApp */}
      {whatsappShareTarget && (
        <ServiceOrderWhatsAppDialog
          open={!!whatsappShareTarget}
          onOpenChange={(open) => {
            if (!open) setWhatsappShareTarget(null)
          }}
          order={whatsappShareTarget}
          client={whatsappShareTarget.expand?.cliente || null}
          items={shareItems}
          onPrintPdf={() => {
            setSelectedOrderForPreview(whatsappShareTarget)
            setPreviewItems(shareItems)
            setPreviewOpen(true)
          }}
        />
      )}

      {/* Diálogo de Envio por E-mail via SMTP corporativo */}
      {emailShareTarget && (
        <ServiceOrderEmailDialog
          open={!!emailShareTarget}
          onOpenChange={(open) => {
            if (!open) setEmailShareTarget(null)
          }}
          order={emailShareTarget}
          client={emailShareTarget.expand?.cliente || null}
          items={shareItems}
          onPrintPdf={() => {
            setSelectedOrderForPreview(emailShareTarget)
            setPreviewItems(shareItems)
            setPreviewOpen(true)
          }}
        />
      )}

      {/* Modal Interativo com Seleção de Escopo Fiscal (Produtos, Serviços ou Ambos) e Itens Puxados */}
      <GenerateInvoiceFromOsModal
        open={invoiceModalOpen}
        onOpenChange={setInvoiceModalOpen}
        order={selectedOrderForInvoice}
        onSuccess={(invNumber) => {
          if (selectedOrderForInvoice) {
            setInvoicesLinkedMap((prev) => ({
              ...prev,
              [selectedOrderForInvoice.id]: invNumber,
            }))
          }
          loadData()
        }}
      />

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja excluir esta Ordem de Serviço? Itens e notas vinculadas serão afetados.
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

      {/* ========================================================================= */}
      {/* BOTÃO PRINCIPAL FIXO NO RODAPÉ MOBILE (Padrão mobile-first aprovado)       */}
      {/* ========================================================================= */}
      {activeTab === 'os' && hasPermission('ordens_servico', 'create') && (
        <MobileStickyBottomBar>
          <Link to="/ordens-servico/novo" className="w-full">
            <Button
              type="button"
              className="w-full h-12 bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm shadow-lg gap-2"
            >
              <Plus className="h-5 w-5" /> Nova Ordem de Serviço
            </Button>
          </Link>
        </MobileStickyBottomBar>
      )}

      {activeTab === 'orcamentos' && isGestaoOS && (
        <MobileStickyBottomBar>
          <Button
            type="button"
            onClick={() => setSolicitarModalOpen(true)}
            className="w-full h-12 bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-lg gap-2"
          >
            <Plus className="h-5 w-5" /> Nova Solicitação de Orçamento
          </Button>
        </MobileStickyBottomBar>
      )}
    </div>
  )
}
