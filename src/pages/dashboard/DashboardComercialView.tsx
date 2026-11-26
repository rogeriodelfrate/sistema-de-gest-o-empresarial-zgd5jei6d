import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { formatCurrency } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ProposalModel,
  UserModel,
  SalesGoalModel,
  SalesCommissionModel,
  ContractModel,
  ProjectModel,
  ProjectCostEntryModel,
  CustomerModel,
} from '@/types/erp'
import {
  listSalesGoals,
  saveSalesGoal,
  listSalesCommissions,
  saveSalesCommission,
} from '@/services/dashboardDataService'
import {
  TrendingUp,
  Target,
  Trophy,
  Percent,
  Repeat,
  Funnel,
  Plus,
  Users,
  DollarSign,
  Briefcase,
  FileText,
  Calendar,
  ChevronRight,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  DashboardDrilldownModal,
  DashboardKpiCard,
} from '@/components/dashboard/DashboardDrilldownModal'
import { PendingConditionsApprovalsCard } from '@/components/dashboard/PendingConditionsApprovalsCard'
import { GaugeCircularMeta } from '@/components/dashboard/GaugeCircularMeta'
import { ProvisionamentoComissoesCard } from '@/components/dashboard/ProvisionamentoComissoesCard'
import { useAuth } from '@/contexts/AuthContext'
import { listPriceTables } from '@/services/pricingService'
import { PriceTableModel } from '@/types/erp'

// Modalidades conhecidas do NOVO cadastro de contratos (campo tipo_contrato).
// O cartão mostra toda modalidade presente no banco: as conhecidas em ordem fixa
// com cor própria e qualquer outra (nova) entra com cor do rodízio — nada é escondido.
const MODALIDADES_CONHECIDAS: Array<{ key: string; label: string; color: string }> = [
  { key: 'Locação de Equipamentos', label: 'Locação de Equipamentos', color: 'bg-indigo-600' },
  {
    key: 'Manutenção Corretiva e Preventiva',
    label: 'Manutenção Preventiva / Corretiva',
    color: 'bg-blue-600',
  },
  {
    key: 'Monitoramento de Alarmes e Imagens',
    label: 'Monitoramento CFTV / Alarme',
    color: 'bg-emerald-600',
  },
  {
    key: 'Portaria Remota',
    label: 'Portaria Remota / Controle de Acesso',
    color: 'bg-amber-600',
  },
  { key: 'Fornecimento de Software', label: 'Fornecimento de Software', color: 'bg-violet-600' },
  { key: 'Alocação de Mão de Obra', label: 'Alocação de Mão de Obra', color: 'bg-cyan-600' },
  { key: 'Misto', label: 'Misto', color: 'bg-teal-600' },
  { key: 'Venda com Serviços', label: 'Venda com Serviços', color: 'bg-rose-600' },
]
const CORES_EXTRAS = ['bg-fuchsia-600', 'bg-sky-600', 'bg-lime-600', 'bg-orange-600', 'bg-pink-600']

export function DashboardComercialView() {
  const { toast } = useToast()
  const { user, isAdmin, isGestor } = useAuth()
  const canApprove = isAdmin || isGestor
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [priceTables, setPriceTables] = useState<PriceTableModel[]>([])
  const [contracts, setContracts] = useState<ContractModel[]>([])
  const [users, setUsers] = useState<UserModel[]>([])
  const [goals, setGoals] = useState<SalesGoalModel[]>([])
  const [commissions, setCommissions] = useState<SalesCommissionModel[]>([])
  const [projects, setProjects] = useState<ProjectModel[]>([])
  const [costEntries, setCostEntries] = useState<ProjectCostEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const currentYear = new Date().getFullYear()
  const currentMonth = new Date().getMonth() + 1
  const [selectedYear, setSelectedYear] = useState<number>(currentYear)
  const [selectedMonth, setSelectedMonth] = useState<string>('all') // 'all' ou '1'..'12'
  const [consultantFilter, setConsultantFilter] = useState<string>('all')

  // Estados dos modais de drill-down comercial
  const [drilldownModal, setDrilldownModal] = useState<
    | 'propostas_status'
    | 'propostas_fechadas'
    | 'consultor_ranking'
    | 'contratos_recorrentes'
    | 'funil_etapa'
    | null
  >(null)
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string | null>(null)
  const [selectedFunilEtapa, setSelectedFunilEtapa] = useState<string | null>(null)

  // Modais de Cadastro de Meta e Comissão
  const [goalModalOpen, setGoalModalOpen] = useState(false)
  const [commissionModalOpen, setCommissionModalOpen] = useState(false)

  const [newGoal, setNewGoal] = useState({
    ano: currentYear,
    mes: 0,
    consultor: '',
    meta_valor: 100000,
    meta_quantidade: 10,
    observacoes: '',
  })

  const [newCommission, setNewCommission] = useState({
    consultor: '',
    percentual_padrao: 3.0,
    percentual_servicos: 3.5,
    percentual_produtos: 2.0,
    percentual_recorrente: 5.0,
    observacoes: '',
  })

  const loadAll = async () => {
    try {
      setLoading(true)
      const [
        propsRes,
        custRes,
        contractsRes,
        usersRes,
        goalsRes,
        commsRes,
        projRes,
        costRes,
        tablesRes,
      ] = await Promise.all([
        pb.collection('proposals').getFullList<ProposalModel>({
          sort: '-created',
          expand: 'cliente,responsavel,vendedor',
        }),
        pb
          .collection('customers')
          .getFullList<CustomerModel>({
            sort: 'nome_razao',
          })
          .catch(() => [] as CustomerModel[]),
        pb
          .collection('contracts')
          .getFullList<ContractModel>({
            sort: '-created',
            expand: 'cliente',
          })
          .catch(() => [] as ContractModel[]),
        pb.collection('users').getFullList<UserModel>({
          sort: 'name',
        }),
        listSalesGoals(),
        listSalesCommissions(),
        pb
          .collection('projects')
          .getFullList<ProjectModel>({
            sort: '-created',
            expand: 'cliente',
          })
          .catch(() => [] as ProjectModel[]),
        pb
          .collection('project_cost_entries')
          .getFullList<ProjectCostEntryModel>()
          .catch(() => [] as ProjectCostEntryModel[]),
        listPriceTables(),
      ])

      setProposals(propsRes)
      setCustomers(custRes)
      setContracts(contractsRes)
      setUsers(usersRes)
      setGoals(goalsRes)
      setCommissions(commsRes)
      setProjects(projRes)
      setCostEntries(costRes)
      setPriceTables(tablesRes)
    } catch (err) {
      console.error('Erro ao carregar Dashboard Comercial:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Filtragem de propostas pelo período e consultor
  const filteredProposals = useMemo(() => {
    return proposals.filter((p) => {
      const createdDate = p.created ? new Date(p.created) : null
      if (!createdDate) return true

      if (createdDate.getFullYear() !== selectedYear) return false

      if (selectedMonth !== 'all') {
        const m = createdDate.getMonth() + 1
        if (m !== Number(selectedMonth)) return false
      }

      if (consultantFilter !== 'all') {
        const respId = p.responsavel || (p as any).consultor
        if (respId !== consultantFilter) return false
      }

      return true
    })
  }, [proposals, selectedYear, selectedMonth, consultantFilter])

  // 1. Propostas separadas por status (Quadro para cada status com Qtd e Valor)
  const statusConfig = [
    { key: 'Rascunho', label: 'Rascunho', color: 'border-slate-300 bg-slate-50 text-slate-700' },
    {
      key: 'Enviada',
      label: 'Enviadas / Negociação',
      color: 'border-amber-300 bg-amber-50 text-amber-800',
    },
    {
      key: 'Aceita',
      label: 'Aceitas / Aprovadas',
      color: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    },
    {
      key: 'Em Andamento',
      label: 'Em Andamento',
      color: 'border-blue-300 bg-blue-50 text-blue-800',
    },
    {
      key: 'Rejeitada',
      label: 'Rejeitadas',
      color: 'border-rose-300 bg-rose-50 text-rose-800',
    },
    {
      key: 'Contrato Gerado',
      label: 'Contrato Gerado',
      color: 'border-indigo-300 bg-indigo-50 text-indigo-800',
    },
  ]

  const statusSummary = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {}
    statusConfig.forEach((s) => {
      map[s.key] = { count: 0, total: 0 }
    })

    filteredProposals.forEach((p) => {
      const st = p.status || 'Rascunho'
      if (!map[st]) {
        map[st] = { count: 0, total: 0 }
      }
      map[st].count += 1
      map[st].total += Number((p as any).total || p.valor) || 0
    })
    return map
  }, [filteredProposals])

  // 2. Metas de Faturamento (Realizado vs Meta)
  const metasCalculadas = useMemo(() => {
    // Propostas fechadas = status 'Aceita', 'Em Andamento' ou 'Contrato Gerado'
    const fechadas = filteredProposals.filter(
      (p) =>
        p.status === 'Aceita' ||
        p.status === 'Em Andamento' ||
        p.status === 'Concluída' ||
        p.status === 'Contrato Gerado',
    )
    const totalRealizado = fechadas.reduce(
      (acc, p) => acc + (Number((p as any).total || p.valor) || 0),
      0,
    )
    const qtdRealizada = fechadas.length

    // Meta correspondente: meta geral (mes=0, sem consultor) e, se houver, meta específica
    // do consultor filtrado. Regra do usuário: usar a meta mais recente cadastrada (última
    // gravada), não a mais antiga — evita exibir metas duplicadas defasadas.
    const mesNum = selectedMonth === 'all' ? 0 : Number(selectedMonth)
    const goalsCandidatas = goals
      .filter((g) => {
        const matchAno = g.ano === selectedYear
        const matchMes = mesNum === 0 ? g.mes === 0 || !g.mes : g.mes === mesNum
        const matchConsultor =
          consultantFilter === 'all' ? !g.consultor : g.consultor === consultantFilter
        return matchAno && matchMes && matchConsultor
      })
      .sort((a, b) => (b.created || '').localeCompare(a.created || ''))
    const matchedGoal = goalsCandidatas[0]

    const valorMeta = matchedGoal?.meta_valor || 0
    const qtdMeta = matchedGoal?.meta_quantidade || 0
    const percentualAtingido =
      valorMeta > 0 ? Math.round((totalRealizado / valorMeta) * 1000) / 10 : 0

    return {
      totalRealizado,
      qtdRealizada,
      valorMeta,
      qtdMeta,
      percentualAtingido,
      metaCustomizada: !!matchedGoal,
      temMeta: !!matchedGoal,
    }
  }, [filteredProposals, goals, selectedYear, selectedMonth, consultantFilter])

  // 3. Ranking de Consultores por Fechamento
  const rankingConsultores = useMemo(() => {
    const fechadas = filteredProposals.filter(
      (p) =>
        p.status === 'Aceita' ||
        p.status === 'Em Andamento' ||
        p.status === 'Concluída' ||
        p.status === 'Contrato Gerado',
    )

    const map = new Map<string, { nome: string; count: number; total: number; userId: string }>()

    fechadas.forEach((p) => {
      const uid = p.vendedor || (p as any).responsavel || (p as any).consultor || 'unassigned'
      const nome =
        p.expand?.vendedor?.name || (p.expand as any)?.responsavel?.name || 'Não identificado'
      const cur = map.get(uid) || { nome, count: 0, total: 0, userId: uid }
      cur.count += 1
      cur.total += Number((p as any).total || p.valor) || 0
      map.set(uid, cur)
    })

    return Array.from(map.values()).sort((a, b) => b.total - a.total)
  }, [filteredProposals])

  // 4. Controle de Comissões (Política configurável simplificada)
  const comissoesConsultores = useMemo(() => {
    return rankingConsultores.map((cons) => {
      // Procura comissão definida para o consultor, senão adota padrão 3%
      const config = commissions.find((c) => c.consultor === cons.userId && c.ativo !== false)
      const perc = config?.percentual_padrao ?? 3.0
      const comissaoTotal = (cons.total * perc) / 100
      return {
        ...cons,
        percentual: perc,
        comissaoTotal,
        temPoliticaCustom: !!config,
      }
    })
  }, [rankingConsultores, commissions])

  // 5. Contratos Recorrentes por Modalidade
  // Modalidade derivada do dado REAL do cadastro: tipo_contrato (novo cadastro) é a fonte
  // canônica; modalidade_recorrente antiga e tipo_locacao servem só de fallback. NUNCA
  // empilha em 'Manutenção': sem tipo classificável o contrato cai em 'Sem modalidade'.
  const derivarModalidadeRecorrente = (c: ContractModel): string => {
    const explicita = ((c as any).modalidade_recorrente || '').trim()
    if (explicita) return explicita
    const tipo = (c.tipo_contrato || '').trim()
    if (tipo === 'Outro') {
      const outro = ((c as any).tipo_contrato_outro || '').trim()
      return outro ? `Outro — ${outro}` : 'Outro'
    }
    if (tipo) return tipo
    // Legado sem tipo_contrato: usa o flag de locação do cadastro antigo
    if ((c as any).tipo_locacao === true) return 'Locação de Equipamentos'
    return 'Sem modalidade'
  }

  const contratosAtivos = useMemo(() => contracts.filter((c) => c.status === 'Ativo'), [contracts])

  const recorrentesPorModalidade = useMemo(() => {
    // Agrupamento dinâmico: toda modalidade que existir no banco aparece no cartão
    const counts = new Map<string, { count: number; valorMensal: number }>()
    // Somente contratos Ativos (Encerrados/Cancelados ficam de fora)
    contratosAtivos.forEach((c) => {
      const mod = derivarModalidadeRecorrente(c)
      const cur = counts.get(mod) || { count: 0, valorMensal: 0 }
      cur.count += 1
      cur.valorMensal += Number(c.valor_mensal) || 0
      counts.set(mod, cur)
    })
    return counts
  }, [contratosAtivos])

  // 5.5 Margem Real das Vendas Fechadas (Alimentada pelos Custos de Projetos / Obras)
  const margemObrasComercial = useMemo(() => {
    let receitaContratadaObras = 0
    let custosTotaisObras = 0

    projects.forEach((p) => {
      receitaContratadaObras += Number(p.valor_total) || 0
    })

    costEntries.forEach((c) => {
      custosTotaisObras += Number(c.valor) || 0
    })

    const margemRealValor = receitaContratadaObras - custosTotaisObras
    const margemPercentual =
      receitaContratadaObras > 0 ? (margemRealValor / receitaContratadaObras) * 100 : 0

    return {
      receitaContratadaObras,
      custosTotaisObras,
      margemRealValor,
      margemPercentual,
      totalProjetos: projects.length,
    }
  }, [projects, costEntries])

  // 6. Funil de Vendas (Etapas) — Atualizado conforme Item 3:
  // Usa status do cliente (Lead, Negociação, Ativo/Fechado) e propostas
  const funilVendas = useMemo(() => {
    const totalPropostas = filteredProposals.length
    const cMap = new Map<string, CustomerModel>()
    customers.forEach((c) => cMap.set(c.id, c))

    // Etapa 1: Leads / Rascunhos de novos negócios
    const etapaLead = filteredProposals.filter((p) => {
      const cli = p.cliente ? cMap.get(p.cliente) : null
      return cli?.status === 'Lead' || p.status === 'Rascunho'
    })

    // Etapa 2: Negociação (Clientes em status Negociação ou propostas Enviadas)
    const etapaNegociacao = filteredProposals.filter((p) => {
      const cli = p.cliente ? cMap.get(p.cliente) : null
      const isLead = cli?.status === 'Lead' || p.status === 'Rascunho'
      if (isLead) return false
      return (
        cli?.status === 'Negociação' ||
        (p.status as string) === 'Enviada' ||
        (p.status as string) === 'Visualizada'
      )
    })

    // Etapa 3: Clientes Ativos / Fechados (Propostas Aceitas / Em Andamento / Concluídas / Contrato Gerado)
    const etapaFechado = filteredProposals.filter(
      (p) =>
        p.status === 'Aceita' ||
        p.status === 'Em Andamento' ||
        p.status === 'Concluída' ||
        p.status === 'Contrato Gerado',
    )

    // Etapa 4: Perdidas / Rejeitadas
    const etapaPerdido = filteredProposals.filter(
      (p) => p.status === 'Rejeitada' || p.status === 'Descartada',
    )

    const etapas = [
      {
        etapa: '1. Leads (Novos Contatos / Rascunhos)',
        count: etapaLead.length,
        valor: etapaLead.reduce((acc, p) => acc + (Number((p as any).total || p.valor) || 0), 0),
        taxa: totalPropostas > 0 ? Math.round((etapaLead.length / totalPropostas) * 100) : 0,
        cor: 'bg-blue-500',
      },
      {
        etapa: '2. Em Negociação (Apresentadas)',
        count: etapaNegociacao.length,
        valor: etapaNegociacao.reduce(
          (acc, p) => acc + (Number((p as any).total || p.valor) || 0),
          0,
        ),
        taxa: totalPropostas > 0 ? Math.round((etapaNegociacao.length / totalPropostas) * 100) : 0,
        cor: 'bg-amber-500',
      },
      {
        etapa: '3. Fechados / Clientes da Base (Ativos)',
        count: etapaFechado.length,
        valor: etapaFechado.reduce((acc, p) => acc + (Number((p as any).total || p.valor) || 0), 0),
        taxa: totalPropostas > 0 ? Math.round((etapaFechado.length / totalPropostas) * 100) : 0,
        cor: 'bg-emerald-500',
      },
      {
        etapa: '4. Perdidas / Rejeitadas',
        count: etapaPerdido.length,
        valor: etapaPerdido.reduce((acc, p) => acc + (Number((p as any).total || p.valor) || 0), 0),
        taxa: totalPropostas > 0 ? Math.round((etapaPerdido.length / totalPropostas) * 100) : 0,
        cor: 'bg-rose-400',
      },
    ]

    return { totalPropostas, etapas }
  }, [filteredProposals])

  const handleSaveGoal = async () => {
    try {
      await saveSalesGoal({
        ano: newGoal.ano,
        mes: newGoal.mes,
        consultor: newGoal.consultor || undefined,
        meta_valor: newGoal.meta_valor,
        meta_quantidade: newGoal.meta_quantidade,
        observacoes: newGoal.observacoes,
      })
      toast({
        title: 'Meta cadastrada com sucesso',
        description: 'Os indicadores de faturamento foram atualizados.',
      })
      setGoalModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar meta',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  const handleSaveCommission = async () => {
    if (!newCommission.consultor) {
      toast({
        title: 'Selecione o consultor',
        description: 'É necessário vincular a comissão a um consultor.',
        variant: 'destructive',
      })
      return
    }
    try {
      await saveSalesCommission({
        consultor: newCommission.consultor,
        percentual_padrao: newCommission.percentual_padrao,
        percentual_servicos: newCommission.percentual_servicos,
        percentual_produtos: newCommission.percentual_produtos,
        percentual_recorrente: newCommission.percentual_recorrente,
        observacoes: newCommission.observacoes,
      })
      toast({
        title: 'Política de comissão salva',
        description: 'Percentual registrado para o consultor.',
      })
      setCommissionModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar comissão',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Filtros Comerciais */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-emerald-100 text-emerald-800">
              <TrendingUp className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Dashboard Comercial</h2>
              <p className="text-xs text-slate-500">
                Performance de vendas, metas, comissões e contratos recorrentes.
              </p>
            </div>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Ano */}
          <Select
            value={String(selectedYear)}
            onValueChange={(val) => setSelectedYear(Number(val))}
          >
            <SelectTrigger className="w-[100px] h-9 text-xs">
              <SelectValue placeholder="Ano" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2024">2024</SelectItem>
              <SelectItem value="2025">2025</SelectItem>
              <SelectItem value="2026">2026</SelectItem>
              <SelectItem value="2027">2027</SelectItem>
            </SelectContent>
          </Select>

          {/* Mês */}
          <Select value={selectedMonth} onValueChange={(val) => setSelectedMonth(val)}>
            <SelectTrigger className="w-[125px] h-9 text-xs">
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Ano Todo</SelectItem>
              <SelectItem value="1">Janeiro</SelectItem>
              <SelectItem value="2">Fevereiro</SelectItem>
              <SelectItem value="3">Março</SelectItem>
              <SelectItem value="4">Abril</SelectItem>
              <SelectItem value="5">Maio</SelectItem>
              <SelectItem value="6">Junho</SelectItem>
              <SelectItem value="7">Julho</SelectItem>
              <SelectItem value="8">Agosto</SelectItem>
              <SelectItem value="9">Setembro</SelectItem>
              <SelectItem value="10">Outubro</SelectItem>
              <SelectItem value="11">Novembro</SelectItem>
              <SelectItem value="12">Dezembro</SelectItem>
            </SelectContent>
          </Select>

          {/* Consultor */}
          <Select value={consultantFilter} onValueChange={(val) => setConsultantFilter(val)}>
            <SelectTrigger className="w-[150px] h-9 text-xs">
              <SelectValue placeholder="Todos Consultores" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos Consultores</SelectItem>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name || u.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Botões para Configurar Metas e Comissões */}
          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
            onClick={() => setGoalModalOpen(true)}
          >
            <Target className="h-3.5 w-3.5 mr-1" /> Definir Meta
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-teal-300 text-teal-800 hover:bg-teal-50"
            onClick={() => setCommissionModalOpen(true)}
          >
            <Percent className="h-3.5 w-3.5 mr-1" /> Configurar Comissão
          </Button>
        </div>
      </div>

      {/* Bloco 3: Card "Aprovações de Condições Pendentes" */}
      <PendingConditionsApprovalsCard
        proposals={proposals}
        tables={priceTables}
        currentUser={user}
        canApprove={canApprove}
        onRefresh={loadAll}
      />

      {/* Bloco 3.1: Card "Provisionamento de Comissões — Mês Atual" */}
      <ProvisionamentoComissoesCard
        currentUser={user}
        isAdminOrGestor={canApprove}
        ano={selectedYear}
        mes={selectedMonth}
        proposals={proposals}
        users={users}
        onRefresh={loadAll}
      />

      {/* 1. Quadros de Propostas por Status (Qtd e Valor Total) - Todos Clicáveis */}
      <div>
        <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1.5">
          <FileText className="h-4 w-4 text-emerald-600" />
          Volume de Propostas por Status (Toque para detalhar)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {statusConfig.map((cfg) => {
            const data = statusSummary[cfg.key] || { count: 0, total: 0 }
            return (
              <button
                key={cfg.key}
                type="button"
                onClick={() => {
                  setSelectedStatusFilter(cfg.key)
                  setDrilldownModal('propostas_status')
                }}
                className={`border ${cfg.color} rounded-xl p-3 text-left shadow-xs transition-all hover:scale-[1.02] active:scale-[0.99] cursor-pointer group flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between pb-1">
                  <span className="text-[11px] font-semibold truncate uppercase tracking-wider block">
                    {cfg.label}
                  </span>
                  <ChevronRight className="h-3 w-3 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-900">{data.count}</div>
                  <div className="text-xs font-semibold mt-1 text-slate-700 truncate">
                    {formatCurrency(data.total)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5">toque para ver &rarr;</p>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Meta de Faturamento (Geral / Consultor) */}
      <Card className="border-slate-200 shadow-sm bg-gradient-to-r from-emerald-50/40 via-white to-teal-50/40">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Meta de Faturamento Comercial{' '}
                {selectedMonth !== 'all'
                  ? `(Mês ${selectedMonth}/${selectedYear})`
                  : `(${selectedYear})`}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acompanhamento de vendas fechadas versus meta estipulada
                {!metasCalculadas.metaCustomizada && (
                  <span className="ml-1 text-amber-600 font-medium">
                    (Valor de referência — clique em "Definir Meta" para personalizar)
                  </span>
                )}
              </CardDescription>
            </div>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="text-xs text-emerald-700"
            onClick={() => setGoalModalOpen(true)}
          >
            Editar Meta
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
            <div className="flex justify-center">
              {metasCalculadas.temMeta ? (
                <GaugeCircularMeta percentual={metasCalculadas.percentualAtingido} size={150} />
              ) : (
                <div className="w-[150px] h-[150px] rounded-full border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-3">
                  <span className="text-[11px] font-semibold text-slate-400">
                    Nenhuma meta cadastrada
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">
                    Clique em &quot;Editar Meta&quot;
                  </span>
                </div>
              )}
            </div>
            <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <DashboardKpiCard
                title="Realizado Fechado"
                value={formatCurrency(metasCalculadas.totalRealizado)}
                subtitle={`${metasCalculadas.qtdRealizada} proposta(s) fechada(s)`}
                icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
                onClick={() => setDrilldownModal('propostas_fechadas')}
                colorVariant="emerald"
              />

              <DashboardKpiCard
                title="Meta Estabelecida"
                value={metasCalculadas.temMeta ? formatCurrency(metasCalculadas.valorMeta) : '—'}
                subtitle={
                  metasCalculadas.temMeta
                    ? `Alvo: ${metasCalculadas.qtdMeta} fechamentos`
                    : 'Cadastre uma meta'
                }
                icon={<Target className="h-4 w-4 text-slate-500" />}
                onClick={() => setGoalModalOpen(true)}
              />

              <DashboardKpiCard
                title="% Atingimento"
                value={
                  metasCalculadas.temMeta
                    ? `${metasCalculadas.percentualAtingido.toLocaleString('pt-BR', {
                        maximumFractionDigits: 1,
                      })}%`
                    : '—'
                }
                subtitle={
                  !metasCalculadas.temMeta
                    ? 'Cadastre uma meta para acompanhar'
                    : metasCalculadas.percentualAtingido > 100
                      ? '🎉 Parabéns! Meta superada.'
                      : `Faltam ${formatCurrency(
                          Math.max(0, metasCalculadas.valorMeta - metasCalculadas.totalRealizado),
                        )}`
                }
                icon={<Trophy className="h-4 w-4 text-amber-500" />}
                onClick={() => setDrilldownModal('propostas_fechadas')}
                colorVariant={metasCalculadas.percentualAtingido > 100 ? 'emerald' : 'amber'}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grid: 3. Ranking de Consultores & 4. Controle de Comissões */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Ranking de Fechamento */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
                <Trophy className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Ranking de Consultores por Fechamento
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Performance individual de propostas aprovadas no período
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Posição</th>
                    <th className="px-4 py-2.5">Consultor</th>
                    <th className="px-4 py-2.5 text-center">Fechamentos</th>
                    <th className="px-4 py-2.5 text-right">Valor Fechado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rankingConsultores.map((cons, index) => (
                    <tr key={cons.userId} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-700">
                        {index === 0
                          ? '🥇 1º'
                          : index === 1
                            ? '🥈 2º'
                            : index === 2
                              ? '🥉 3º'
                              : `${index + 1}º`}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{cons.nome}</td>
                      <td className="px-4 py-3 text-center">
                        <Badge variant="outline" className="font-mono text-xs">
                          {cons.count}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {formatCurrency(cons.total)}
                      </td>
                    </tr>
                  ))}
                  {rankingConsultores.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Nenhum fechamento registrado para este período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* 4. Controle de Comissões */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-teal-100 text-teal-800">
                <Percent className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Controle de Comissões
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Cálculo preliminar sobre contratos e propostas fechadas
                  <span className="ml-1 text-teal-700 font-medium">(política configurável)</span>
                </CardDescription>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="text-xs h-7 border-teal-200 text-teal-800"
              onClick={() => setCommissionModalOpen(true)}
            >
              Ajustar %
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Consultor</th>
                    <th className="px-4 py-2.5 text-center">Base Fechada</th>
                    <th className="px-4 py-2.5 text-center">Comissão (%)</th>
                    <th className="px-4 py-2.5 text-right">Comissão Calculada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comissoesConsultores.map((cons) => (
                    <tr key={cons.userId} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{cons.nome}</td>
                      <td className="px-4 py-3 text-center text-slate-600">
                        {formatCurrency(cons.total)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                          {cons.percentual}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-teal-800">
                        {formatCurrency(cons.comissaoTotal)}
                      </td>
                    </tr>
                  ))}
                  {comissoesConsultores.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Sem comissões a calcular para o período selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: 5. Contratos Recorrentes por Modalidade & 6. Funil de Vendas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 5. Contratos Recorrentes por Modalidade */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700">
                <Repeat className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Contratos Recorrentes por Modalidade
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Tipos do cadastro de contratos ativos (modalidade real)
                </CardDescription>
              </div>
            </div>
            <Link
              to="/propostas-contratos/contratos"
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              Ver Contratos &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {(() => {
              // Linhas conhecidas (só as que têm contratos), depois modalidades novas
              // que surgirem no cadastro; 'Sem modalidade' sempre por último.
              const conhecidas = MODALIDADES_CONHECIDAS.filter(
                (m) => (recorrentesPorModalidade.get(m.key)?.count ?? 0) > 0,
              ).map((m) => ({
                key: m.key,
                label: m.label,
                color: m.color,
                count: recorrentesPorModalidade.get(m.key)?.count ?? 0,
                valor: recorrentesPorModalidade.get(m.key)?.valorMensal ?? 0,
              }))
              const extras = Array.from(recorrentesPorModalidade.entries())
                .filter(([key]) => !MODALIDADES_CONHECIDAS.some((m) => m.key === key))
                .sort((a, b) => b[1].count - a[1].count)
                .map(([key, info], idx) => ({
                  key,
                  label: key,
                  color: CORES_EXTRAS[idx % CORES_EXTRAS.length],
                  count: info.count,
                  valor: info.valorMensal,
                }))
              const idxSem = extras.findIndex((m) => m.key === 'Sem modalidade')
              const semModalidade = idxSem >= 0 ? extras.splice(idxSem, 1)[0] : null
              const linhas = [...conhecidas, ...extras]
              if (semModalidade)
                linhas.push({
                  ...semModalidade,
                  label: 'Sem modalidade (cadastro incompleto)',
                })
              if (linhas.length === 0) {
                return (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Nenhum contrato ativo no período.
                  </p>
                )
              }
              return linhas.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setDrilldownModal('contratos_recorrentes')}
                  className="w-full p-3 bg-slate-50/70 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-between text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`w-3 h-3 rounded-full ${m.color}`} />
                    <div>
                      <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-950">
                        {m.label}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {m.count} contrato(s) ativo(s) &rarr;
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <div>
                      <span className="text-xs font-bold text-slate-900">
                        {formatCurrency(m.valor)}
                      </span>
                      <p className="text-[10px] text-slate-500">mensal estimado</p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-700" />
                  </div>
                </button>
              ))
            })()}
          </CardContent>
        </Card>

        {/* 6. Funil de Vendas */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-sky-100 text-sky-800">
                <Funnel className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Funil de Vendas
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Conversão por etapas das propostas registradas ({funilVendas.totalPropostas}{' '}
                  total)
                </CardDescription>
              </div>
            </div>
            <Link
              to="/propostas-contratos"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Ver Propostas &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {funilVendas.etapas.map((et) => (
              <button
                key={et.etapa}
                type="button"
                onClick={() => {
                  setSelectedFunilEtapa(et.etapa)
                  setDrilldownModal('funil_etapa')
                }}
                className="w-full text-left space-y-1.5 p-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 group-hover:text-teal-900 flex items-center gap-1">
                    {et.etapa}
                    <ChevronRight className="h-3 w-3 text-slate-400 group-hover:text-teal-600" />
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-slate-600 font-bold">{et.count} un.</span>
                    <span className="text-slate-900 font-bold">({formatCurrency(et.valor)})</span>
                    <Badge variant="outline" className="text-[10px] px-1 py-0">
                      {et.taxa}%
                    </Badge>
                  </div>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${et.cor} transition-all duration-300`}
                    style={{ width: `${Math.max(4, et.taxa)}%` }}
                  />
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Modal: Definir Meta */}
      <Dialog open={goalModalOpen} onOpenChange={setGoalModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Cadastrar / Editar Meta de Vendas
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Ano</Label>
                <Input
                  type="number"
                  className="h-8 text-xs mt-1"
                  value={newGoal.ano}
                  onChange={(e) => setNewGoal({ ...newGoal, ano: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label className="text-xs">Mês (0 = Anual)</Label>
                <Input
                  type="number"
                  min={0}
                  max={12}
                  className="h-8 text-xs mt-1"
                  value={newGoal.mes}
                  onChange={(e) => setNewGoal({ ...newGoal, mes: Number(e.target.value) })}
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Consultor Responsável (Opcional - Vazio = Geral)</Label>
              <Select
                value={newGoal.consultor || 'geral'}
                onValueChange={(val) =>
                  setNewGoal({ ...newGoal, consultor: val === 'geral' ? '' : val })
                }
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Geral da Empresa" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="geral">Geral da Empresa</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Meta em Valor (R$)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs mt-1"
                  value={newGoal.meta_valor}
                  onChange={(e) => setNewGoal({ ...newGoal, meta_valor: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label className="text-xs">Meta em Quantidade (OSs/Propostas)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs mt-1"
                  value={newGoal.meta_quantidade}
                  onChange={(e) =>
                    setNewGoal({ ...newGoal, meta_quantidade: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Observações</Label>
              <Input
                className="h-8 text-xs mt-1"
                placeholder="Ex: Meta de expansão Q1"
                value={newGoal.observacoes}
                onChange={(e) => setNewGoal({ ...newGoal, observacoes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setGoalModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs"
              onClick={handleSaveGoal}
            >
              Salvar Meta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Configurar Comissão */}
      <Dialog open={commissionModalOpen} onOpenChange={setCommissionModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Política de Comissão por Consultor
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs">Consultor</Label>
              <Select
                value={newCommission.consultor}
                onValueChange={(val) => setNewCommission({ ...newCommission, consultor: val })}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o consultor" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Percentual Padrão (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  className="h-8 text-xs mt-1"
                  value={newCommission.percentual_padrao}
                  onChange={(e) =>
                    setNewCommission({
                      ...newCommission,
                      percentual_padrao: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Recorrente (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  className="h-8 text-xs mt-1"
                  value={newCommission.percentual_recorrente}
                  onChange={(e) =>
                    setNewCommission({
                      ...newCommission,
                      percentual_recorrente: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Serviços (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  className="h-8 text-xs mt-1"
                  value={newCommission.percentual_servicos}
                  onChange={(e) =>
                    setNewCommission({
                      ...newCommission,
                      percentual_servicos: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Produtos (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  className="h-8 text-xs mt-1"
                  value={newCommission.percentual_produtos}
                  onChange={(e) =>
                    setNewCommission({
                      ...newCommission,
                      percentual_produtos: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Observações da Política</Label>
              <Input
                className="h-8 text-xs mt-1"
                placeholder="Ex: Válido para novos clientes fechados"
                value={newCommission.observacoes}
                onChange={(e) =>
                  setNewCommission({ ...newCommission, observacoes: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setCommissionModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
              onClick={handleSaveCommission}
            >
              Salvar Política
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Modais de Drill-Down Comercial */}
      {/* 1. Propostas por Status */}
      <DashboardDrilldownModal
        open={drilldownModal === 'propostas_status'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title={`Propostas com Status "${selectedStatusFilter || 'Geral'}"`}
        subtitle="Propostas comerciais filtradas pelo status e período selecionado"
        data={
          selectedStatusFilter
            ? filteredProposals.filter((p) => (p.status || 'Rascunho') === selectedStatusFilter)
            : filteredProposals
        }
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (p) => <span className="font-bold font-mono text-slate-900">{p.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (p) => p.expand?.cliente?.nome || (p as any).cliente_nome || '—',
          },
          {
            header: 'Consultor / Resp.',
            render: (p) =>
              (p.expand as any)?.responsavel?.name ||
              (p.expand as any)?.vendedor?.name ||
              'Não atribuído',
          },
          {
            header: 'Status',
            render: (p) => (
              <Badge variant="outline" className="text-[10px]">
                {p.status || 'Rascunho'}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (p) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(Number((p as any).total || p.valor) || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Proposta',
          href: (p) => `/propostas-contratos/${p.id}/editar`,
        }}
        viewAllLink={{
          label: 'Módulo de Propostas',
          href: '/propostas-contratos',
        }}
      />

      {/* 2. Propostas Fechadas / Ganhas */}
      <DashboardDrilldownModal
        open={drilldownModal === 'propostas_fechadas'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Propostas Fechadas / Aprovadas no Período"
        subtitle="Vendas convertidas que compõem a receita e o atingimento da meta"
        data={filteredProposals.filter(
          (p) =>
            p.status === 'Aceita' ||
            p.status === 'Em Andamento' ||
            p.status === 'Concluída' ||
            p.status === 'Contrato Gerado',
        )}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (p) => <span className="font-bold font-mono text-slate-900">{p.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (p) => p.expand?.cliente?.nome || '—',
          },
          {
            header: 'Consultor',
            render: (p) =>
              (p.expand as any)?.responsavel?.name || (p.expand as any)?.vendedor?.name || '—',
          },
          {
            header: 'Status',
            render: (p) => (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px]">
                {p.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Fechado',
            align: 'right',
            render: (p) => (
              <span className="font-bold font-mono text-emerald-700">
                {formatCurrency(Number((p as any).total || p.valor) || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Proposta',
          href: (p) => `/propostas-contratos/${p.id}/editar`,
        }}
        viewAllLink={{
          label: 'Todas as Propostas',
          href: '/propostas-contratos',
        }}
      />

      {/* 3. Contratos Recorrentes */}
      <DashboardDrilldownModal
        open={drilldownModal === 'contratos_recorrentes'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Contratos Recorrentes Ativos"
        subtitle="Agrupados pela modalidade real do cadastro (campo tipo_contrato)"
        data={contratosAtivos}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (c) => <span className="font-bold font-mono text-slate-900">{c.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (c) => c.expand?.cliente?.nome || (c as any).cliente_nome || '—',
          },
          {
            header: 'Modalidade',
            render: (c) => (
              <Badge variant="outline" className="text-[10px]">
                {derivarModalidadeRecorrente(c)}
              </Badge>
            ),
          },
          {
            header: 'Tipo (cadastro)',
            render: (c) => (
              <span className="text-[11px] text-slate-600">
                {(c.tipo_contrato || '').trim() ||
                  ((c as any).tipo_locacao === true ? 'Locação (legado)' : '—')}
              </span>
            ),
          },
          {
            header: 'Status',
            render: (c) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  c.status === 'Ativo'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {c.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Mensal',
            align: 'right',
            render: (c) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(c.valor_mensal || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Contrato',
          href: (c) => `/propostas-contratos/contratos/${c.id}/editar`,
        }}
        viewAllLink={{
          label: 'Módulo de Contratos',
          href: '/propostas-contratos/contratos',
        }}
      />

      {/* 4. Funil por Etapa */}
      <DashboardDrilldownModal
        open={drilldownModal === 'funil_etapa'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title={`Etapa do Funil: ${selectedFunilEtapa || 'Vendas'}`}
        subtitle="Propostas comerciais pertencentes a este estágio de conversão"
        data={
          selectedFunilEtapa?.includes('Rascunho')
            ? filteredProposals.filter((p) => p.status === 'Rascunho')
            : selectedFunilEtapa?.includes('Enviadas')
              ? filteredProposals.filter((p) => p.status === 'Enviada')
              : selectedFunilEtapa?.includes('Fechadas')
                ? filteredProposals.filter(
                    (p) =>
                      p.status === 'Aceita' ||
                      p.status === 'Em Andamento' ||
                      p.status === 'Concluída' ||
                      p.status === 'Contrato Gerado',
                  )
                : selectedFunilEtapa?.includes('Perdidas')
                  ? filteredProposals.filter(
                      (p) => p.status === 'Rejeitada' || p.status === 'Descartada',
                    )
                  : filteredProposals
        }
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (p) => <span className="font-bold font-mono text-slate-900">{p.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (p) => p.expand?.cliente?.nome || '—',
          },
          {
            header: 'Status Atual',
            render: (p) => (
              <Badge variant="outline" className="text-[10px]">
                {p.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (p) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(Number((p as any).total || p.valor) || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Proposta',
          href: (p) => `/propostas-contratos/${p.id}/editar`,
        }}
        viewAllLink={{
          label: 'Ir para Propostas',
          href: '/propostas-contratos',
        }}
      />
    </div>
  )
}
