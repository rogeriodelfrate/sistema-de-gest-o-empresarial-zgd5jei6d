import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CountUp } from '@/components/CountUp'
import {
  DollarSign,
  FileSpreadsheet,
  Wrench,
  AlertTriangle,
  ArrowUpRight,
  TrendingUp,
  Receipt,
  Boxes,
  ArrowRight,
  ChevronRight,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Car,
  Briefcase,
} from 'lucide-react'
import {
  InvoiceModel,
  QuoteModel,
  ServiceOrderModel,
  ProductModel,
  StockMovementModel,
  VehicleModel,
  ProjectModel,
  ProjectCostEntryModel,
} from '@/types/erp'
import { calculateProjectSummary } from '@/services/projectCostService'
import { getVehicleInsuranceStatus, VehicleInsuranceStatus } from '@/services/vehicleFleetService'

export function DashboardGestaoView() {
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])
  const [quotes, setQuotes] = useState<QuoteModel[]>([])
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [completedOrders, setCompletedOrders] = useState<ServiceOrderModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [stockMovements, setStockMovements] = useState<StockMovementModel[]>([])
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [projects, setProjects] = useState<ProjectModel[]>([])
  const [costEntries, setCostEntries] = useState<ProjectCostEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  // Realtime hooks com callback de recarga
  useRealtime('invoices', () => {
    loadData()
  })
  useRealtime('quotes', () => {
    loadData()
  })
  useRealtime('service_orders', () => {
    loadData()
  })
  useRealtime('products', () => {
    loadData()
  })
  useRealtime('stock_movements', () => {
    loadData()
  })
  useRealtime('vehicles', () => {
    loadData()
  })

  const loadData = async () => {
    try {
      const [invRes, quoRes, soRes, completedSoRes, prodRes, movRes, vehRes, projRes, costRes] =
        await Promise.all([
          pb.collection('invoices').getList<InvoiceModel>(1, 10, {
            sort: '-created',
            expand: 'cliente',
          }),
          pb.collection('quotes').getList<QuoteModel>(1, 10, {
            sort: '-created',
            expand: 'cliente',
          }),
          pb.collection('service_orders').getList<ServiceOrderModel>(1, 100, {
            filter: 'status != "Concluida" && status != "Cancelada"',
          }),
          pb
            .collection('service_orders')
            .getFullList<ServiceOrderModel>({
              filter: 'status = "Concluida" && data_conclusao_prevista != ""',
            })
            .catch(() => [] as ServiceOrderModel[]),
          pb.collection('products').getFullList<ProductModel>({
            sort: 'nome',
            filter: 'tipo = "Produto"',
          }),
          pb.collection('stock_movements').getFullList<StockMovementModel>({
            sort: '-data',
          }),
          pb
            .collection('vehicles')
            .getFullList<VehicleModel>({
              sort: 'placa',
            })
            .catch(() => [] as VehicleModel[]),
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
        ])

      setInvoices(invRes.items)
      setQuotes(quoRes.items)
      setServiceOrders(soRes.items)
      setCompletedOrders(completedSoRes)
      setProducts(prodRes)
      setStockMovements(movRes)
      setVehicles(vehRes)
      setProjects(projRes)
      setCostEntries(costRes)
    } catch (err) {
      console.error('Erro ao carregar dados do dashboard de gestão:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 15000)
    return () => clearInterval(interval)
  }, [])

  // 1. KPI Faturamento do Mês
  const faturamentoMes = useMemo(() => {
    const currentMonth = new Date().toISOString().slice(0, 7)
    return invoices
      .filter(
        (inv) =>
          inv.status === 'Paga' &&
          (inv.data_emissao?.startsWith(currentMonth) || inv.created?.startsWith(currentMonth)),
      )
      .reduce((acc, curr) => acc + (curr.valor || 0), 0)
  }, [invoices])

  // 2. Orçamentos Pendentes
  const orcamentosPendentes = useMemo(() => {
    return quotes.filter((q) => q.status === 'Rascunho' || q.status === 'Enviado').length
  }, [quotes])

  // 3. Ordens de Serviço em Aberto
  const ordensEmAberto = useMemo(() => {
    return serviceOrders.length
  }, [serviceOrders])

  // 4. SLA de conclusão
  const slaConclusaoOS = useMemo(() => {
    let noPrazo = 0
    let comAtraso = 0

    completedOrders.forEach((os) => {
      const dataPrevista = os.data_conclusao_prevista ? os.data_conclusao_prevista.slice(0, 10) : ''
      if (!dataPrevista) return

      const dataFim = (os.data_fim_real || os.data_conclusao || '').slice(0, 10)
      if (!dataFim) {
        noPrazo += 1
        return
      }

      if (dataFim < dataPrevista) {
        noPrazo += 1
      } else if (dataFim > dataPrevista) {
        comAtraso += 1
      } else {
        const horaFim = (os.hora_fim_real || os.hora_fim || '').trim()
        const horaPrevista = (os.horario_conclusao_previsto || '').trim()
        if (horaFim && horaPrevista && horaFim > horaPrevista) {
          comAtraso += 1
        } else {
          noPrazo += 1
        }
      }
    })

    const totalAvaliadas = noPrazo + comAtraso
    const percNoPrazo = totalAvaliadas > 0 ? Math.round((noPrazo / totalAvaliadas) * 100) : 0
    const percComAtraso = totalAvaliadas > 0 ? 100 - percNoPrazo : 0

    return {
      totalAvaliadas,
      noPrazo,
      comAtraso,
      percNoPrazo,
      percComAtraso,
    }
  }, [completedOrders])

  // 5. Alerta de Estoque Mínimo
  const lowStockProducts = useMemo(() => {
    return products
      .map((p) => {
        const prodMovements = stockMovements.filter((m) => m.produto === p.id)
        const totalEntradas = prodMovements
          .filter((m) => m.tipo === 'entrada')
          .reduce((acc, m) => acc + m.quantidade, 0)
        const totalSaidas = prodMovements
          .filter((m) => m.tipo === 'saida')
          .reduce((acc, m) => acc + m.quantidade, 0)
        const hasEntrada = totalEntradas > 0
        const currentQty = totalEntradas - totalSaidas

        const belowMin =
          hasEntrada && (p.estoque_minimo || 0) > 0 && currentQty < (p.estoque_minimo || 0)

        return {
          ...p,
          currentQty,
          hasEntrada,
          belowMin,
          diff: (p.estoque_minimo || 0) - currentQty,
        }
      })
      .filter((p) => p.belowMin)
      .sort((a, b) => b.diff - a.diff)
  }, [products, stockMovements])

  const produtosEmAlertaCount = lowStockProducts.length

  // 6. Alerta de Seguros Frota
  const vehicleInsuranceAlerts = useMemo(() => {
    const alerts: Array<{
      vehicle: VehicleModel
      insurance: VehicleInsuranceStatus
    }> = []

    vehicles.forEach((v) => {
      if (!v.tem_seguro) return
      const status = getVehicleInsuranceStatus(v)
      if (status.isVencido || status.isAlerta30Dias) {
        alerts.push({
          vehicle: v,
          insurance: status,
        })
      }
    })

    return alerts.sort((a, b) => {
      const aDays = a.insurance.daysRemaining ?? 999
      const bDays = b.insurance.daysRemaining ?? 999
      return aDays - bDays
    })
  }, [vehicles])

  // Métricas Consolidadas de Projetos & Obras
  const projectStats = useMemo(() => {
    let custoTotalApontado = 0
    let receitaTotalContratada = 0
    let orcamentoTotalPrevisto = 0
    let totalMaoDeObra = 0
    let totalMateriais = 0
    let totalCombustivel = 0

    costEntries.forEach((c) => {
      const v = Number(c.valor) || 0
      custoTotalApontado += v
      if (c.tipo === 'mao_de_obra') {
        totalMaoDeObra += v
        if (c.custo_combustivel_total) {
          totalCombustivel += Number(c.custo_combustivel_total)
        }
      } else if (c.tipo === 'material_nf') {
        totalMateriais += v
      }
    })

    projects.forEach((p) => {
      receitaTotalContratada += Number(p.valor_total) || 0
      orcamentoTotalPrevisto += Number(p.orcamento_previsto) || 0
    })

    const resultadoGeral = receitaTotalContratada - custoTotalApontado
    const margemMedia =
      receitaTotalContratada > 0 ? (resultadoGeral / receitaTotalContratada) * 100 : 0

    const emAndamento = projects.filter((p) => p.status === 'em_andamento').length

    return {
      totalProjetos: projects.length,
      emAndamento,
      custoTotalApontado,
      receitaTotalContratada,
      orcamentoTotalPrevisto,
      resultadoGeral,
      margemMedia,
      totalMaoDeObra,
      totalMateriais,
      totalCombustivel,
    }
  }, [projects, costEntries])

  const totalVeiculosComSeguro = useMemo(() => {
    return vehicles.filter((v) => v.tem_seguro).length
  }, [vehicles])

  const totalVeiculosSeguroEmDia = useMemo(() => {
    return vehicles.filter((v) => {
      if (!v.tem_seguro) return false
      const s = getVehicleInsuranceStatus(v)
      return s.alertLevel === 'valido'
    }).length
  }, [vehicles])

  const getInvoiceStatusBadge = (status?: string) => {
    switch (status) {
      case 'Paga':
        return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">Paga</Badge>
      case 'Emitida':
        return <Badge className="bg-teal-100 text-teal-800 border-teal-200">Emitida</Badge>
      case 'Vencida':
        return <Badge className="bg-rose-100 text-rose-800 border-rose-200">Vencida</Badge>
      case 'Cancelada':
        return <Badge className="bg-slate-100 text-slate-700 border-slate-300">Cancelada</Badge>
      default:
        return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Rascunho</Badge>
    }
  }

  const getQuoteStatusBadge = (status?: string) => {
    switch (status) {
      case 'Aprovado':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">Aprovado</Badge>
        )
      case 'Enviado':
        return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Enviado</Badge>
      case 'Convertido':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Convertido</Badge>
      case 'Recusado':
        return <Badge className="bg-rose-100 text-rose-800 border-rose-200">Recusado</Badge>
      case 'Expirado':
        return <Badge className="bg-slate-100 text-slate-700 border-slate-300">Expirado</Badge>
      default:
        return <Badge className="bg-slate-100 text-slate-700 border-slate-300">Rascunho</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Painel de Gestão Integrada
          </h2>
          <p className="text-xs text-slate-500">
            Visão consolidada em tempo real da operação, orçamentos, faturamento e inventário.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/orcamentos/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Novo Orçamento
            </Button>
          </Link>
          <Link to="/financeiro/faturas/novo">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <Receipt className="mr-1.5 h-3.5 w-3.5" /> Emitir Fatura
            </Button>
          </Link>
        </div>
      </div>

      {/* Painel Estratégico: Obras & Projetos (Custos de Equipe, Mão de Obra e Margem) */}
      {projects.length > 0 && (
        <Card className="border-teal-200 bg-gradient-to-r from-teal-900 to-slate-900 text-white shadow-md">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-teal-800/60">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-teal-800/80 rounded-lg text-teal-300">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wide">
                    Rentabilidade das Obras &amp; Projetos em Execução
                  </h3>
                  <p className="text-[11px] text-teal-200">
                    Apuração integrada: Mão de obra (equipes + combustível + encargos) e Materiais
                    de NF
                  </p>
                </div>
              </div>
              <Link to="/financeiro/projetos">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs bg-teal-800/40 border-teal-700 text-teal-100 hover:bg-teal-700 hover:text-white"
                >
                  Ver Módulo de Projetos &rarr;
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 text-xs">
              <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
                <span className="text-teal-300 text-[10px] block font-medium">
                  Receita Contratada
                </span>
                <span className="text-base sm:text-lg font-bold font-mono">
                  {formatCurrency(projectStats.receitaTotalContratada)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  {projectStats.totalProjetos} projeto(s) • {projectStats.emAndamento} em andamento
                </span>
              </div>

              <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
                <span className="text-teal-300 text-[10px] block font-medium">
                  Custo Total Apontado
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-rose-300">
                  {formatCurrency(projectStats.custoTotalApontado)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  Mão de obra: {formatCurrency(projectStats.totalMaoDeObra)}
                </span>
              </div>

              <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
                <span className="text-teal-300 text-[10px] block font-medium">
                  Margem Projetada
                </span>
                <span
                  className={`text-base sm:text-lg font-bold font-mono ${
                    projectStats.resultadoGeral >= 0 ? 'text-emerald-300' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(projectStats.resultadoGeral)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  {projectStats.margemMedia.toFixed(1)}% margem global
                </span>
              </div>

              <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
                <span className="text-teal-300 text-[10px] block font-medium">
                  Equipes &amp; Deslocamentos
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-teal-100">
                  {formatCurrency(projectStats.totalCombustivel)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  Combustível alocado às obras
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards (4 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Faturamento do Mês */}
        <Card className="border-slate-200 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Faturamento do Mês
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <DollarSign className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              <CountUp end={faturamentoMes} prefix="R$ " decimals={2} />
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs text-emerald-600 font-medium">
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Receitas líquidas confirmadas</span>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Orçamentos Pendentes */}
        <Card className="border-slate-200 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Orçamentos Pendentes
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              <CountUp end={orcamentosPendentes} />
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs text-amber-600 font-medium">
              <span>Em elaboração ou aguardando resposta</span>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Ordens de Serviço & SLA de Prazo */}
        <Link to="/ordens-servico?status=Aberta" className="block group">
          <Card className="border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-blue-700">
                Ordens de Serviço
              </CardTitle>
              <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center group-hover:bg-blue-100">
                <Wrench className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-baseline justify-between">
                <div className="text-2xl font-bold text-slate-900 group-hover:underline">
                  <CountUp end={ordensEmAberto} />
                  <span className="text-xs font-normal text-slate-500 ml-1">em aberto</span>
                </div>
                {slaConclusaoOS.totalAvaliadas > 0 ? (
                  <div className="flex items-center gap-1">
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] px-1.5 py-0.2">
                      {slaConclusaoOS.percNoPrazo}% no prazo
                    </Badge>
                    {slaConclusaoOS.percComAtraso > 0 && (
                      <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[10px] px-1.5 py-0.2">
                        {slaConclusaoOS.percComAtraso}% atraso
                      </Badge>
                    )}
                  </div>
                ) : null}
              </div>

              {slaConclusaoOS.totalAvaliadas > 0 ? (
                <div className="space-y-1">
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="bg-emerald-500 transition-all"
                      style={{ width: `${slaConclusaoOS.percNoPrazo}%` }}
                      title={`${slaConclusaoOS.noPrazo} no prazo (${slaConclusaoOS.percNoPrazo}%)`}
                    />
                    <div
                      className="bg-amber-500 transition-all"
                      style={{ width: `${slaConclusaoOS.percComAtraso}%` }}
                      title={`${slaConclusaoOS.comAtraso} em atraso (${slaConclusaoOS.percComAtraso}%)`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span className="text-emerald-700 font-medium">
                      {slaConclusaoOS.noPrazo} concluídas no prazo
                    </span>
                    {slaConclusaoOS.comAtraso > 0 ? (
                      <span className="text-amber-700 font-medium">
                        {slaConclusaoOS.comAtraso} com atraso
                      </span>
                    ) : (
                      <span className="text-slate-400">0 atrasos</span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Aguardando conclusões com prazo</p>
              )}
            </CardContent>
          </Card>
        </Link>

        {/* Card 4: Alerta de Estoque Mínimo */}
        <Card className="border-slate-200 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Estoque Crítico
            </CardTitle>
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                produtosEmAlertaCount > 0
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {produtosEmAlertaCount > 0 ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              <CountUp end={produtosEmAlertaCount} />
              <span className="text-xs font-normal text-slate-500 ml-1">itens</span>
            </div>
            <div className="mt-2 text-xs font-medium">
              {produtosEmAlertaCount > 0 ? (
                <span className="text-rose-600">Abaixo do estoque mínimo</span>
              ) : (
                <span className="text-emerald-600">Nenhum item com estoque baixo</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: Recentes (Faturas e Orçamentos) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Faturas Recentes */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">Faturas Recentes</CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Últimos lançamentos financeiros
              </CardDescription>
            </div>
            <Link
              to="/financeiro/faturas"
              className="text-xs font-semibold text-teal-700 hover:underline flex items-center"
            >
              Ver todas <ChevronRight className="h-3 w-3 ml-0.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Vencimento</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.slice(0, 5).map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{inv.numero}</td>
                      <td className="px-4 py-3 font-medium text-slate-700 max-w-[140px] truncate">
                        {inv.expand?.cliente?.nome || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {inv.data_vencimento ? formatDate(inv.data_vencimento) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatCurrency(inv.valor || 0)}
                      </td>
                      <td className="px-4 py-3 text-center">{getInvoiceStatusBadge(inv.status)}</td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Nenhuma fatura encontrada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Orçamentos Recentes */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Orçamentos Recentes
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Últimas propostas e cotações emitidas
              </CardDescription>
            </div>
            <Link
              to="/orcamentos"
              className="text-xs font-semibold text-teal-700 hover:underline flex items-center"
            >
              Ver todos <ChevronRight className="h-3 w-3 ml-0.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Data</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotes.slice(0, 5).map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{q.numero}</td>
                      <td className="px-4 py-3 font-medium text-slate-700 max-w-[140px] truncate">
                        {q.expand?.cliente?.nome || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {q.data_emissao ? formatDate(q.data_emissao) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatCurrency(q.total || 0)}
                      </td>
                      <td className="px-4 py-3 text-center">{getQuoteStatusBadge(q.status)}</td>
                    </tr>
                  ))}
                  {quotes.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Nenhum orçamento encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Painel de Alerta de Seguros da Frota */}
      {vehicleInsuranceAlerts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/30 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-amber-950">
                  Alertas de Apólice de Seguro da Frota
                </CardTitle>
                <CardDescription className="text-xs text-amber-800">
                  {vehicleInsuranceAlerts.length} veículo(s) com seguro vencido ou vencendo nos
                  próximos 30 dias ({totalVeiculosSeguroEmDia} de {totalVeiculosComSeguro} em dia)
                </CardDescription>
              </div>
            </div>
            <Link
              to="/frota"
              className="text-xs font-semibold text-amber-900 hover:underline flex items-center"
            >
              Gerenciar Frota <ChevronRight className="h-3 w-3 ml-0.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-amber-100/50 text-amber-900 font-semibold border-y border-amber-200">
                  <tr>
                    <th className="px-4 py-2.5">Placa</th>
                    <th className="px-4 py-2.5">Veículo</th>
                    <th className="px-4 py-2.5">Seguradora / Apólice</th>
                    <th className="px-4 py-2.5">Vencimento</th>
                    <th className="px-4 py-2.5 text-center">Situação</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {vehicleInsuranceAlerts.map(({ vehicle: v, insurance: s }) => (
                    <tr key={v.id} className="hover:bg-amber-100/40 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-900 tracking-wide font-mono">
                        {v.placa}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {v.marca} {v.modelo} {v.ano ? `(${v.ano})` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {v.seguradora_nome || '—'}{' '}
                        {v.seguro_apolice_numero ? `• Nº ${v.seguro_apolice_numero}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-medium">
                        {v.seguro_vigencia_fim ? formatDate(v.seguro_vigencia_fim) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {s.isVencido ? (
                          <Badge className="bg-rose-100 text-rose-800 border-rose-300">
                            Vencida{' '}
                            {s.daysRemaining !== null ? `(${Math.abs(s.daysRemaining)}d)` : ''}
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-300">
                            Vence em {s.daysRemaining}d
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link to="/frota">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-amber-300 text-amber-900 hover:bg-amber-100"
                          >
                            Renovar Apólice
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Low Stock Alerts Panel */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <Boxes className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Alerta de Reposição de Estoque
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Produtos que atingiram ou estão abaixo da margem mínima de segurança
              </CardDescription>
            </div>
          </div>
          <Link to="/estoque" className="text-xs font-semibold text-teal-700 hover:underline">
            Gerenciar Estoque &rarr;
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Código</th>
                  <th className="px-4 py-2.5">Produto</th>
                  <th className="px-4 py-2.5 text-center">Qtd. Atual</th>
                  <th className="px-4 py-2.5 text-center">Estoque Mínimo</th>
                  <th className="px-4 py-2.5 text-center">Déficit</th>
                  <th className="px-4 py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-rose-50/30 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.codigo}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.nome}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 font-mono">
                        {p.currentQty} {p.unidade_medida || 'UN'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600">
                      {p.estoque_minimo || 0} {p.unidade_medida || 'UN'}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-rose-600">
                      -{p.diff} {p.unidade_medida || 'UN'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/produtos-servicos/${p.id}/editar`}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                        >
                          Repor Estoque
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
                {lowStockProducts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      <div className="flex flex-col items-center gap-1.5">
                        <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                        <span className="text-emerald-700 font-medium">
                          Todos os produtos estão com níveis de estoque adequados.
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
