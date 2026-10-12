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
} from 'lucide-react'
import {
  InvoiceModel,
  QuoteModel,
  ServiceOrderModel,
  ProductModel,
  StockMovementModel,
  VehicleModel,
} from '@/types/erp'
import { getVehicleInsuranceStatus, VehicleInsuranceStatus } from '@/services/vehicleFleetService'
import { ShieldAlert, ShieldCheck, Car } from 'lucide-react'

export default function Dashboard() {
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])
  const [quotes, setQuotes] = useState<QuoteModel[]>([])
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [completedOrders, setCompletedOrders] = useState<ServiceOrderModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [stockMovements, setStockMovements] = useState<StockMovementModel[]>([])
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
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
      const [invRes, quoRes, soRes, completedSoRes, prodRes, movRes, vehRes] = await Promise.all([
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
      ])

      setInvoices(invRes.items)
      setQuotes(quoRes.items)
      setServiceOrders(soRes.items)
      setCompletedOrders(completedSoRes)
      setProducts(prodRes)
      setStockMovements(movRes)
      setVehicles(vehRes)
    } catch (err) {
      console.error('Erro ao carregar dados do dashboard:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    // Atualizar periodicamente ou ouvir realtime
    const interval = setInterval(loadData, 12000)
    return () => clearInterval(interval)
  }, [])

  // 1. KPI Faturamento do Mês (sum of paid invoices this month)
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

  // 2. Orçamentos Pendentes (Rascunho ou Enviado)
  const orcamentosPendentes = useMemo(() => {
    return quotes.filter((q) => q.status === 'Rascunho' || q.status === 'Enviado').length
  }, [quotes])

  // 3. Ordens de Serviço em Aberto
  const ordensEmAberto = useMemo(() => {
    return serviceOrders.length
  }, [serviceOrders])

  // Requisito 4: Percentual de OSs concluídas no prazo e com atraso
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
        // Mesmo dia: comparar hora se disponível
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

  // 4. Cálculo de estoque atual por produto (soma entradas - saídas) e alertas
  // Regra de estoque: considerar apenas itens que possuem histórico real de entrada (via NF ou manual)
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

        // Só consideramos em alerta de estoque itens que de fato entraram no estoque
        // e cujo saldo atual ficou abaixo do estoque mínimo definido (> 0)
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

  // Requisito 3: Alerta de seguros de veículos (30 dias antes e vencidas)
  const vehicleInsuranceAlerts = useMemo(() => {
    const alerts: Array<{
      vehicle: VehicleModel
      insurance: VehicleInsuranceStatus
    }> = []

    vehicles.forEach((v) => {
      if (!v.tem_seguro) return
      const status = getVehicleInsuranceStatus(v)
      // Inclui apólices já vencidas ou vencendo nos próximos 30 dias
      if (status.isVencido || status.isAlerta30Dias) {
        alerts.push({
          vehicle: v,
          insurance: status,
        })
      }
    })

    // Ordenação: primeiro as vencidas (mais urgentes), depois as mais próximas de vencer
    return alerts.sort((a, b) => {
      const aDays = a.insurance.daysRemaining ?? 999
      const bDays = b.insurance.daysRemaining ?? 999
      return aDays - bDays
    })
  }, [vehicles])

  // Contagem discreta de veículos com seguro ativo e em dia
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
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Visão Geral do Negócio
          </h2>
          <p className="text-xs text-slate-500">
            Acompanhe indicadores em tempo real, orçamentos, faturamento e alertas de estoque.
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
        <Card className="border-slate-200 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Ordens de Serviço
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Wrench className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline justify-between">
              <div className="text-2xl font-bold text-slate-900">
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
                    title={`No prazo: ${slaConclusaoOS.noPrazo} de ${slaConclusaoOS.totalAvaliadas}`}
                  />
                  <div
                    className="bg-amber-500 transition-all"
                    style={{ width: `${slaConclusaoOS.percComAtraso}%` }}
                    title={`Com atraso: ${slaConclusaoOS.comAtraso} de ${slaConclusaoOS.totalAvaliadas}`}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                  <span className="text-emerald-700">{slaConclusaoOS.noPrazo} no prazo</span>
                  <span className="text-amber-700">{slaConclusaoOS.comAtraso} com atraso</span>
                  <span className="text-slate-400">
                    ({slaConclusaoOS.totalAvaliadas} concluídas)
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-xs text-blue-600 font-medium flex items-center gap-1">
                <span>Em execução ou aguardando peças</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Card 4: Produtos em Alerta */}
        <Card className="border-slate-200 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Produtos em Alerta
            </CardTitle>
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                produtosEmAlertaCount > 0
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${produtosEmAlertaCount > 0 ? 'text-rose-600' : 'text-slate-900'}`}
            >
              <CountUp end={produtosEmAlertaCount} />
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs font-medium text-slate-500">
              <span>Abaixo do estoque mínimo</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Two-column layout: Recent Invoices & Recent Quotes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Invoices */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">Faturas Recentes</CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Últimos faturamentos e notas geradas
              </CardDescription>
            </div>
            <Link
              to="/financeiro/faturas"
              className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
            >
              Ver todas <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Emissão</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.slice(0, 5).map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-semibold text-teal-900">{inv.numero}</td>
                      <td className="px-4 py-3 text-slate-700 truncate max-w-[140px]">
                        {inv.expand?.cliente?.nome_razao || 'Cliente não identificado'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDate(inv.data_emissao || inv.created)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900">
                        {formatCurrency(inv.valor)}
                      </td>
                      <td className="px-4 py-3 text-center">{getInvoiceStatusBadge(inv.status)}</td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Nenhuma fatura registrada recentemente.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Recent Quotes */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Orçamentos Recentes
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Propostas comerciais e cotações por ambiente
              </CardDescription>
            </div>
            <Link
              to="/orcamentos"
              className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
            >
              Ver todos <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Ambiente</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotes.slice(0, 5).map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-semibold text-teal-900">{q.numero}</td>
                      <td className="px-4 py-3 text-slate-700 truncate max-w-[140px]">
                        {q.expand?.cliente?.nome_razao || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-500 truncate max-w-[130px]">
                        {q.ambiente || 'Geral'}
                      </td>
                      <td className="px-4 py-3 text-center">{getQuoteStatusBadge(q.status)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/orcamentos/${q.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs text-teal-700 hover:text-teal-800"
                          >
                            Abrir
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {quotes.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Nenhum orçamento cadastrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Seção / Card de Alerta de Seguros de Veículos (Aparece SOMENTE se houver apólices vencendo em 30 dias ou vencidas) */}
      {vehicleInsuranceAlerts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/20 shadow-sm">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 gap-2 border-b border-amber-100">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Alerta de Apólices de Seguro da Frota
                  </CardTitle>
                  <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-xs px-2 py-0.5">
                    {vehicleInsuranceAlerts.length}{' '}
                    {vehicleInsuranceAlerts.length === 1
                      ? 'veículo requer atenção'
                      : 'veículos requerem atenção'}
                  </Badge>
                </div>
                <CardDescription className="text-xs text-slate-600">
                  Apólices com vencimento nos próximos 30 dias ou com vigência expirada
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {totalVeiculosComSeguro > 0 && (
                <span className="text-[11px] text-slate-500 hidden md:inline">
                  {totalVeiculosSeguroEmDia} de {totalVeiculosComSeguro} veículos com seguro em dia
                </span>
              )}
              <Link
                to="/frota"
                className="text-xs font-semibold text-blue-900 hover:text-blue-950 hover:underline flex items-center gap-1"
              >
                Gerenciar Frota &rarr;
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-amber-50/70 text-slate-600 font-semibold border-b border-amber-100">
                  <tr>
                    <th className="px-4 py-2.5">Veículo</th>
                    <th className="px-4 py-2.5">Seguradora</th>
                    <th className="px-4 py-2.5">Apólice</th>
                    <th className="px-4 py-2.5">Validade</th>
                    <th className="px-4 py-2.5 text-center">Status / Prazo</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100/60 bg-white">
                  {vehicleInsuranceAlerts.map(({ vehicle: v, insurance: ins }) => (
                    <tr
                      key={v.id}
                      className={`transition-colors ${
                        ins.isVencido ? 'hover:bg-rose-50/40' : 'hover:bg-amber-50/40'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Car className="h-4 w-4 text-slate-400 shrink-0" />
                          <div>
                            <span className="font-mono font-bold text-blue-900 block">
                              {v.placa}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {v.marca_modelo} ({v.tipo || 'Veículo'})
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {ins.seguradora || '-'}
                      </td>

                      <td className="px-4 py-3 font-mono text-slate-700">
                        {ins.numeroApolice || '-'}
                      </td>

                      <td className="px-4 py-3 text-slate-600 font-medium">
                        {ins.validadeStr ? formatDate(ins.validadeStr) : '-'}
                      </td>

                      <td className="px-4 py-3 text-center">
                        {ins.isVencido ? (
                          <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-bold px-2 py-0.5">
                            {ins.statusMessage}
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-xs font-bold px-2 py-0.5">
                            {ins.statusMessage}
                          </Badge>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <Link to="/frota">
                          <Button
                            size="sm"
                            variant="outline"
                            className={`h-7 text-xs ${
                              ins.isVencido
                                ? 'border-rose-300 text-rose-700 hover:bg-rose-50'
                                : 'border-amber-300 text-amber-800 hover:bg-amber-50'
                            }`}
                          >
                            Ver na Frota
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
