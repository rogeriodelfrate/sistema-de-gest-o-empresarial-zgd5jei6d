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
  RefreshCw,
  Calendar,
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import {
  DashboardDrilldownModal,
  DashboardKpiCard,
} from '@/components/dashboard/DashboardDrilldownModal'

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

  // Competência dinâmica (Mês / Ano)
  const currentYear = new Date().getFullYear()
  const currentMonthNum = new Date().getMonth() + 1
  const [selectedAno, setSelectedAno] = useState<number>(currentYear)
  const [selectedMes, setSelectedMes] = useState<string>(String(currentMonthNum))

  const monthOptions = [
    { value: '1', label: 'Janeiro' },
    { value: '2', label: 'Fevereiro' },
    { value: '3', label: 'Março' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Maio' },
    { value: '6', label: 'Junho' },
    { value: '7', label: 'Julho' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ]

  const competenciaFormatada = `${selectedAno}-${String(selectedMes).padStart(2, '0')}`
  const selectedMonthName = monthOptions.find((m) => m.value === selectedMes)?.label || 'Mês'

  // Estados dos modais de drill-down
  const [drilldownModal, setDrilldownModal] = useState<
    | 'projetos'
    | 'faturamento_mes'
    | 'orcamentos_pendentes'
    | 'os_aberto'
    | 'estoque_critico'
    | 'seguros'
    | 'faturas_recentes'
    | 'orcamentos_recentes'
    | null
  >(null)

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
          pb
            .collection('invoices')
            .getFullList<InvoiceModel>({
              sort: '-created',
              expand: 'cliente',
            })
            .catch(() => [] as InvoiceModel[]),
          pb
            .collection('quotes')
            .getFullList<QuoteModel>({
              sort: '-created',
              expand: 'cliente',
            })
            .catch(() => [] as QuoteModel[]),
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

      setInvoices(invRes)
      setQuotes(quoRes)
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

  // 1. KPI Faturamento do Mês (Competência dinâmica, sem limite artificial de registros)
  const faturamentoMes = useMemo(() => {
    return invoices
      .filter(
        (inv) =>
          inv.status === 'Paga' &&
          (inv.data_emissao?.startsWith(competenciaFormatada) ||
            inv.created?.startsWith(competenciaFormatada) ||
            inv.data_pagamento_servico?.startsWith(competenciaFormatada) ||
            inv.data_pagamento_produto?.startsWith(competenciaFormatada)),
      )
      .reduce((acc, curr) => acc + (curr.valor || 0), 0)
  }, [invoices, competenciaFormatada])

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
        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Competência Dinâmica */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 ml-1" />
            <Select value={selectedMes} onValueChange={(val) => setSelectedMes(val)}>
              <SelectTrigger className="h-7 w-28 text-xs border-0 bg-transparent shadow-none focus:ring-0">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(selectedAno)}
              onValueChange={(val) => setSelectedAno(Number(val))}
            >
              <SelectTrigger className="h-7 w-20 text-xs border-0 bg-transparent shadow-none focus:ring-0">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-slate-300 text-slate-700 hover:bg-slate-50"
            onClick={loadData}
            title="Atualizar dados do painel"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Atualizar
          </Button>

          <Link to="/orcamentos/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs h-9"
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Novo Orçamento
            </Button>
          </Link>
          <Link to="/financeiro/faturas/novo">
            <Button size="sm" variant="outline" className="text-xs h-9 border-slate-300">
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
              <button
                type="button"
                onClick={() => setDrilldownModal('projetos')}
                className="bg-white/5 hover:bg-white/10 p-2.5 rounded-lg border border-white/10 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-teal-300 text-[10px] block font-medium">
                    Receita Contratada
                  </span>
                  <ChevronRight className="h-3 w-3 text-teal-400 group-hover:text-white" />
                </div>
                <span className="text-base sm:text-lg font-bold font-mono block text-white">
                  {formatCurrency(projectStats.receitaTotalContratada)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  {projectStats.totalProjetos} projeto(s) • {projectStats.emAndamento} em andamento
                  &rarr;
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('projetos')}
                className="bg-white/5 hover:bg-white/10 p-2.5 rounded-lg border border-white/10 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-teal-300 text-[10px] block font-medium">
                    Custo Total Apontado
                  </span>
                  <ChevronRight className="h-3 w-3 text-teal-400 group-hover:text-white" />
                </div>
                <span className="text-base sm:text-lg font-bold font-mono text-rose-300 block">
                  {formatCurrency(projectStats.custoTotalApontado)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  Mão de obra: {formatCurrency(projectStats.totalMaoDeObra)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('projetos')}
                className="bg-white/5 hover:bg-white/10 p-2.5 rounded-lg border border-white/10 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-teal-300 text-[10px] block font-medium">
                    Margem Projetada
                  </span>
                  <ChevronRight className="h-3 w-3 text-teal-400 group-hover:text-white" />
                </div>
                <span
                  className={`text-base sm:text-lg font-bold font-mono block ${
                    projectStats.resultadoGeral >= 0 ? 'text-emerald-300' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(projectStats.resultadoGeral)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  {projectStats.margemMedia.toFixed(1)}% margem global
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('projetos')}
                className="bg-white/5 hover:bg-white/10 p-2.5 rounded-lg border border-white/10 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-teal-300 text-[10px] block font-medium">
                    Equipes &amp; Deslocamentos
                  </span>
                  <ChevronRight className="h-3 w-3 text-teal-400 group-hover:text-white" />
                </div>
                <span className="text-base sm:text-lg font-bold font-mono text-teal-100 block">
                  {formatCurrency(projectStats.totalCombustivel)}
                </span>
                <span className="text-[10px] text-teal-200 block mt-0.5">
                  Combustível alocado às obras
                </span>
              </button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards (4 columns) - Todos clicáveis com Drill-down */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Faturamento do Mês */}
        <DashboardKpiCard
          title={`Faturamento (${selectedMonthName}/${selectedAno})`}
          value={<CountUp end={faturamentoMes} prefix="R$ " decimals={2} />}
          subtitle="Receitas líquidas quitadas no período"
          icon={<DollarSign className="h-4 w-4 text-teal-700" />}
          trend={
            <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
              <TrendingUp className="h-3 w-3" /> Confirmado
            </span>
          }
          onClick={() => setDrilldownModal('faturamento_mes')}
          colorVariant="teal"
        />

        {/* Card 2: Orçamentos Pendentes */}
        <DashboardKpiCard
          title="Orçamentos Pendentes"
          value={<CountUp end={orcamentosPendentes} />}
          subtitle="Em elaboração ou aguardando resposta"
          icon={<FileSpreadsheet className="h-4 w-4 text-amber-600" />}
          onClick={() => setDrilldownModal('orcamentos_pendentes')}
          colorVariant="amber"
        />

        {/* Card 3: Ordens de Serviço & SLA */}
        <DashboardKpiCard
          title="Ordens de Serviço"
          value={
            <div className="flex items-baseline gap-1">
              <CountUp end={ordensEmAberto} />
              <span className="text-xs font-normal text-slate-500">em aberto</span>
            </div>
          }
          subtitle={
            slaConclusaoOS.totalAvaliadas > 0
              ? `${slaConclusaoOS.percNoPrazo}% no prazo (${slaConclusaoOS.noPrazo} concluídas)`
              : 'Aguardando conclusões com prazo'
          }
          icon={<Wrench className="h-4 w-4 text-blue-600" />}
          onClick={() => setDrilldownModal('os_aberto')}
          colorVariant="blue"
        />

        {/* Card 4: Alerta de Estoque Mínimo */}
        <DashboardKpiCard
          title="Estoque Crítico"
          value={
            <div className="flex items-baseline gap-1">
              <CountUp end={produtosEmAlertaCount} />
              <span className="text-xs font-normal text-slate-500">itens</span>
            </div>
          }
          subtitle={
            produtosEmAlertaCount > 0 ? 'Abaixo do estoque mínimo' : 'Nenhum item com estoque baixo'
          }
          icon={
            produtosEmAlertaCount > 0 ? (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            )
          }
          onClick={() => setDrilldownModal('estoque_critico')}
          colorVariant={produtosEmAlertaCount > 0 ? 'rose' : 'emerald'}
        />
      </div>

      {/* Grid: Recentes (Faturas e Orçamentos) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Faturas Recentes */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <button
              type="button"
              onClick={() => setDrilldownModal('faturas_recentes')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-teal-800 flex items-center gap-1">
                  Faturas Recentes
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-teal-700" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Últimos lançamentos financeiros (toque para detalhar)
                </CardDescription>
              </div>
            </button>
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
            <button
              type="button"
              onClick={() => setDrilldownModal('orcamentos_recentes')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-teal-800 flex items-center gap-1">
                  Orçamentos Recentes
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-teal-700" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Últimas propostas e cotações emitidas (toque para detalhar)
                </CardDescription>
              </div>
            </button>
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
            <button
              type="button"
              onClick={() => setDrilldownModal('seguros')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div className="h-8 w-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center group-hover:bg-amber-200 transition-colors">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-amber-950 group-hover:text-amber-900 flex items-center gap-1">
                  Alertas de Apólice de Seguro da Frota
                  <ChevronRight className="h-4 w-4 text-amber-600" />
                </CardTitle>
                <CardDescription className="text-xs text-amber-800">
                  {vehicleInsuranceAlerts.length} veículo(s) com seguro vencido ou vencendo nos
                  próximos 30 dias ({totalVeiculosSeguroEmDia} de {totalVeiculosComSeguro} em dia)
                </CardDescription>
              </div>
            </button>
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
      {/* Modais de Drill-Down do Dashboard de Gestão */}
      {/* 1. Projetos & Rentabilidade */}
      <DashboardDrilldownModal
        open={drilldownModal === 'projetos'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Projetos & Obras - Visão Estratégica"
        subtitle="Relação consolidada de contratos, custos e margem estimada"
        data={projects}
        columns={[
          {
            header: 'Projeto',
            render: (p) => (
              <div>
                <span className="font-bold text-slate-900">{p.nome}</span>
                {p.codigo && <div className="text-[10px] text-slate-400 font-mono">{p.codigo}</div>}
              </div>
            ),
          },
          {
            header: 'Cliente',
            render: (p) => p.expand?.cliente?.nome || '—',
          },
          {
            header: 'Status',
            render: (p) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  p.status === 'em_andamento'
                    ? 'bg-teal-50 text-teal-800 border-teal-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {p.status === 'em_andamento' ? 'Em Andamento' : p.status}
              </Badge>
            ),
          },
          {
            header: 'Receita Contratada',
            align: 'right',
            render: (p) =>
              p.valor_total || p.valor_contrato
                ? formatCurrency(p.valor_total || p.valor_contrato)
                : '—',
          },
        ]}
        primaryAction={{
          label: 'Ver Obra',
          href: (p) => `/financeiro/projetos/${p.id}`,
        }}
        viewAllLink={{
          label: 'Ir para Módulo de Obras & Projetos',
          href: '/financeiro/projetos',
        }}
      />

      {/* 2. Faturamento do Mês */}
      <DashboardDrilldownModal
        open={drilldownModal === 'faturamento_mes'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title={`Faturamento de ${selectedMonthName} de ${selectedAno}`}
        subtitle={`Faturas quitadas com emissão ou liquidação em ${competenciaFormatada}`}
        data={invoices.filter(
          (inv) =>
            inv.status === 'Paga' &&
            (inv.data_emissao?.startsWith(competenciaFormatada) ||
              inv.created?.startsWith(competenciaFormatada) ||
              inv.data_pagamento_servico?.startsWith(competenciaFormatada) ||
              inv.data_pagamento_produto?.startsWith(competenciaFormatada)),
        )}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (inv) => (
              <span className="font-bold font-mono text-slate-900">{inv.numero}</span>
            ),
          },
          {
            header: 'Cliente',
            render: (inv) => inv.expand?.cliente?.nome || '—',
          },
          {
            header: 'Emissão',
            render: (inv) => (inv.data_emissao ? formatDate(inv.data_emissao) : '—'),
          },
          {
            header: 'Status',
            render: () => (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
                Paga
              </Badge>
            ),
          },
          {
            header: 'Valor',
            align: 'right',
            render: (inv) => (
              <span className="font-bold font-mono text-emerald-700">
                {formatCurrency(inv.valor || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Fatura',
          href: (inv) => `/financeiro/faturas/${inv.id}`,
        }}
        viewAllLink={{
          label: 'Módulo de Faturas',
          href: '/financeiro/faturas',
        }}
      />

      {/* 3. Orçamentos Pendentes */}
      <DashboardDrilldownModal
        open={drilldownModal === 'orcamentos_pendentes'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Orçamentos Pendentes"
        subtitle="Orçamentos em status Rascunho ou Enviado aguardando aprovação"
        data={quotes.filter((q) => q.status === 'Rascunho' || q.status === 'Enviado')}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (q) => <span className="font-bold font-mono text-slate-900">{q.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (q) => q.expand?.cliente?.nome || '—',
          },
          {
            header: 'Data Envio / Emissão',
            render: (q) => (q.data_emissao ? formatDate(q.data_emissao) : '—'),
          },
          {
            header: 'Status',
            render: (q) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  q.status === 'Enviado'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {q.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (q) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(q.total || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Abrir Orçamento',
          href: (q) => `/orcamentos/${q.id}`,
        }}
        viewAllLink={{
          label: 'Módulo de Orçamentos',
          href: '/orcamentos',
        }}
      />

      {/* 4. Ordens de Serviço em Aberto */}
      <DashboardDrilldownModal
        open={drilldownModal === 'os_aberto'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Ordens de Serviço em Aberto"
        subtitle="Todas as OSs com pendência de atendimento ou em execução"
        data={serviceOrders}
        columns={[
          {
            header: 'OS',
            render: (os) => (
              <span className="font-bold font-mono text-slate-900">
                {os.numero || (os as any).codigo || os.id.slice(0, 8)}
              </span>
            ),
          },
          {
            header: 'Cliente',
            render: (os) => (os as any).expand?.cliente?.nome || (os as any).cliente_nome || '—',
          },
          {
            header: 'Título / Descrição',
            render: (os) => os.titulo || os.descricao || '—',
          },
          {
            header: 'Prazo Previsto',
            render: (os) => {
              const dt = os.data_conclusao_prevista || os.data_fim_prevista
              return dt ? <span className="font-mono text-slate-600">{formatDate(dt)}</span> : '—'
            },
          },
          {
            header: 'Status',
            render: (os) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  os.status === 'Em Andamento'
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                {os.status}
              </Badge>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver OS',
          href: (os) => `/ordens-servico/${os.id}`,
        }}
        viewAllLink={{
          label: 'Módulo de Ordens de Serviço',
          href: '/ordens-servico',
        }}
      />

      {/* 5. Estoque Crítico */}
      <DashboardDrilldownModal
        open={drilldownModal === 'estoque_critico'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Produtos em Estoque Crítico"
        subtitle="Itens com saldo em estoque inferior à quantidade mínima cadastrada"
        data={lowStockProducts}
        badgeText={`${lowStockProducts.length} itens`}
        badgeVariant="destructive"
        columns={[
          {
            header: 'Código',
            accessor: 'codigo',
            render: (p) => <span className="font-mono text-slate-500">{p.codigo || '—'}</span>,
          },
          {
            header: 'Produto',
            render: (p) => <span className="font-semibold text-slate-900">{p.nome}</span>,
          },
          {
            header: 'Saldo Atual',
            align: 'center',
            render: (p) => (
              <span className="font-bold text-rose-700 font-mono">
                {p.currentQty} {p.unidade_medida || 'UN'}
              </span>
            ),
          },
          {
            header: 'Estoque Mínimo',
            align: 'center',
            render: (p) => (
              <span className="font-mono text-slate-600">{p.estoque_minimo || 0}</span>
            ),
          },
          {
            header: 'Déficit',
            align: 'center',
            render: (p) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-rose-50 text-rose-800 border-rose-300"
              >
                -{p.diff} {p.unidade_medida || 'UN'}
              </Badge>
            ),
          },
        ]}
        primaryAction={{
          label: 'Repor / Editar',
          href: (p) => `/produtos-servicos/${p.id}/editar`,
        }}
        viewAllLink={{
          label: 'Módulo de Estoque',
          href: '/estoque',
        }}
      />

      {/* 6. Seguros em Alerta */}
      <DashboardDrilldownModal
        open={drilldownModal === 'seguros'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Apólices de Seguro da Frota em Alerta"
        subtitle="Veículos com seguro vencido ou com vencimento nos próximos 30 dias"
        data={vehicleInsuranceAlerts}
        columns={[
          {
            header: 'Placa',
            render: ({ vehicle: v }) => (
              <span className="font-bold font-mono text-slate-900">{v.placa}</span>
            ),
          },
          {
            header: 'Veículo',
            render: ({ vehicle: v }) => `${v.marca || ''} ${v.modelo || ''}`,
          },
          {
            header: 'Seguradora / Apólice',
            render: ({ vehicle: v }) =>
              `${v.seguradora_nome || '—'} ${v.seguro_apolice_numero ? `• Nº ${v.seguro_apolice_numero}` : ''}`,
          },
          {
            header: 'Vencimento',
            render: ({ vehicle: v }) =>
              v.seguro_vigencia_fim ? formatDate(v.seguro_vigencia_fim) : '—',
          },
          {
            header: 'Situação',
            align: 'center',
            render: ({ insurance: s }) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  s.isVencido
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                {s.isVencido ? 'Vencida' : `Vence em ${s.daysRemaining}d`}
              </Badge>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver na Frota',
          href: () => '/frota',
        }}
        viewAllLink={{
          label: 'Módulo Frota',
          href: '/frota',
        }}
      />

      {/* 7. Faturas Recentes */}
      <DashboardDrilldownModal
        open={drilldownModal === 'faturas_recentes'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Faturas Recentes"
        subtitle="Últimas faturas lançadas no módulo financeiro"
        data={invoices}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (inv) => (
              <span className="font-bold font-mono text-slate-900">{inv.numero}</span>
            ),
          },
          {
            header: 'Cliente',
            render: (inv) => inv.expand?.cliente?.nome || '—',
          },
          {
            header: 'Vencimento',
            render: (inv) => (inv.data_vencimento ? formatDate(inv.data_vencimento) : '—'),
          },
          {
            header: 'Status',
            render: (inv) => getInvoiceStatusBadge(inv.status),
          },
          {
            header: 'Valor',
            align: 'right',
            render: (inv) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(inv.valor || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Fatura',
          href: (inv) => `/financeiro/faturas/${inv.id}`,
        }}
        viewAllLink={{
          label: 'Todas as Faturas',
          href: '/financeiro/faturas',
        }}
      />

      {/* 8. Orçamentos Recentes */}
      <DashboardDrilldownModal
        open={drilldownModal === 'orcamentos_recentes'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Orçamentos Recentes"
        subtitle="Últimos orçamentos e cotações cadastrados no sistema"
        data={quotes}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (q) => <span className="font-bold font-mono text-slate-900">{q.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (q) => q.expand?.cliente?.nome || '—',
          },
          {
            header: 'Data Emissão',
            render: (q) => (q.data_emissao ? formatDate(q.data_emissao) : '—'),
          },
          {
            header: 'Status',
            render: (q) => getQuoteStatusBadge(q.status),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (q) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(q.total || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Orçamento',
          href: (q) => `/orcamentos/${q.id}`,
        }}
        viewAllLink={{
          label: 'Todos os Orçamentos',
          href: '/orcamentos',
        }}
      />
    </div>
  )
}
