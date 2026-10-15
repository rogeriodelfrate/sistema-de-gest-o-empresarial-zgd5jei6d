import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  VehicleModel,
  VehicleUsageLogModel,
  VehicleExpenseModel,
  EmployeeModel,
  ProductModel,
  StockMovementModel,
  PurchaseOrderModel,
  ProposalModel,
  ServiceOrderModel,
} from '@/types/erp'
import { listPurchaseOrders } from '@/services/dashboardDataService'
import {
  getVehicleInsuranceStatus,
  listVehicleTimeline,
  calculateFleetCostMetrics,
  CombinedTimelineItem,
  FleetCostSummary,
} from '@/services/vehicleFleetService'
import {
  Car,
  Wrench,
  AlertTriangle,
  FileText,
  Boxes,
  ShoppingCart,
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  Calendar,
  Layers,
  ChevronRight,
  Briefcase,
} from 'lucide-react'
import { ProjectModel, ProjectCostEntryModel } from '@/types/erp'

export function DashboardOperacionalView() {
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [expenses, setExpenses] = useState<VehicleExpenseModel[]>([])
  const [timeline, setTimeline] = useState<CombinedTimelineItem[]>([])
  const [usageLogs, setUsageLogs] = useState<VehicleUsageLogModel[]>([])
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [stockMovements, setStockMovements] = useState<StockMovementModel[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [projects, setProjects] = useState<ProjectModel[]>([])
  const [costEntries, setCostEntries] = useState<ProjectCostEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  const loadAll = async () => {
    try {
      setLoading(true)
      const [vehs, expRes, timeRes, logs, emps, prods, movs, pos, props, sos, projRes, costRes] =
        await Promise.all([
          pb.collection('vehicles').getFullList<VehicleModel>({ sort: 'placa' }),
          pb
            .collection('vehicle_expenses')
            .getFullList<VehicleExpenseModel>({
              sort: '-data',
              expand: 'veiculo',
            })
            .catch(() => [] as VehicleExpenseModel[]),
          listVehicleTimeline().catch(() => [] as CombinedTimelineItem[]),
          pb
            .collection('vehicle_usage_logs')
            .getFullList<VehicleUsageLogModel>({
              filter: 'houve_avaria = true || houveAvaria = true',
              sort: '-created',
              expand: 'veiculo,usuario',
            })
            .catch(() => [] as VehicleUsageLogModel[]),
          pb.collection('employees').getFullList<EmployeeModel>({
            sort: 'nome',
            filter: 'status != "Desligado"',
          }),
          pb.collection('products').getFullList<ProductModel>({
            sort: 'nome',
            filter: 'tipo = "Produto"',
          }),
          pb.collection('stock_movements').getFullList<StockMovementModel>({
            sort: '-data',
          }),
          listPurchaseOrders(),
          pb.collection('proposals').getFullList<ProposalModel>({
            filter: 'status = "Aprovado" || status = "Convertido"',
            sort: '-created',
            expand: 'cliente',
          }),
          pb.collection('service_orders').getFullList<ServiceOrderModel>({
            sort: '-data_inicio_prevista',
            expand: 'cliente,responsavel',
          }),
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

      setVehicles(vehs)
      setExpenses(expRes)
      setTimeline(timeRes)
      setUsageLogs(logs)
      setEmployees(emps)
      setProducts(prods)
      setStockMovements(movs)
      setPurchaseOrders(pos)
      setProposals(props)
      setServiceOrders(sos)
      setProjects(projRes)
      setCostEntries(costRes)
    } catch (err) {
      console.error('Erro ao carregar Dashboard Operacional:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // 1. Frota & Avarias reportadas
  const frotaStats = useMemo(() => {
    const totalVeiculos = vehicles.length
    const ativos = vehicles.filter((v) => v.ativo !== false).length

    // Avarias reportadas recentes nos diários de bordo
    const avariasRecentes = usageLogs.slice(0, 10)

    // Métricas consolidadas de custos da frota (mesma fonte da aba Frota)
    const metrics: FleetCostSummary = calculateFleetCostMetrics(expenses, timeline)

    return {
      totalVeiculos,
      ativos,
      avariasCount: usageLogs.length,
      avariasRecentes,
      metrics,
      custoTotalFrota: metrics.totalGeral,
    }
  }, [vehicles, usageLogs, expenses, timeline])

  // 2. Situação de Documentação com Validade (Semáforo de Veículos e CNH de Funcionários)
  const semaforoDocumentos = useMemo(() => {
    const hoje = new Date()
    const hojeStr = hoje.toISOString().split('T')[0]
    const em30Dias = new Date(hoje.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

    const alertas: Array<{
      tipo: 'Veículo (Seguro)' | 'Veículo (Licenciamento)' | 'Funcionário (CNH)'
      identificacao: string
      detalhe: string
      vencimento: string
      nivel: 'vencido' | 'alerta' | 'ok'
    }> = []

    // 1. Seguros e Licenciamentos de Veículos
    vehicles.forEach((v) => {
      const modeloLabel = v.marca_modelo || (v as any).modelo || 'Veículo'

      // Seguro (delegado ao helper canônico getVehicleInsuranceStatus)
      if (v.categoria_propriedade !== 'Particular') {
        const status = getVehicleInsuranceStatus(v)
        if (status.hasInsurance) {
          if (status.isVencido) {
            alertas.push({
              tipo: 'Veículo (Seguro)',
              identificacao: `${v.placa} - ${modeloLabel}`,
              detalhe: `Apólice ${status.seguradora || v.seguradora || ''} ${status.statusMessage}`,
              vencimento: status.validadeStr || v.validade_apolice || '',
              nivel: 'vencido',
            })
          } else if (status.isAlerta30Dias) {
            alertas.push({
              tipo: 'Veículo (Seguro)',
              identificacao: `${v.placa} - ${modeloLabel}`,
              detalhe: `Apólice ${status.seguradora || v.seguradora || ''} ${status.statusMessage}`,
              vencimento: status.validadeStr || v.validade_apolice || '',
              nivel: 'alerta',
            })
          }
        }
      }

      // Licenciamento (se existir campo)
      const licFim = (v as any).licenciamento_validade || (v as any).ipva_vencimento
      if (licFim) {
        if (licFim < hojeStr) {
          alertas.push({
            tipo: 'Veículo (Licenciamento)',
            identificacao: `${v.placa} - ${modeloLabel}`,
            detalhe: 'Licenciamento anual vencido',
            vencimento: licFim,
            nivel: 'vencido',
          })
        } else if (licFim <= em30Dias) {
          alertas.push({
            tipo: 'Veículo (Licenciamento)',
            identificacao: `${v.placa} - ${modeloLabel}`,
            detalhe: 'Licenciamento a vencer em breve',
            vencimento: licFim,
            nivel: 'alerta',
          })
        }
      }
    })

    // 2. CNH dos Funcionários
    employees.forEach((emp) => {
      if (emp.cnh_validade) {
        if (emp.cnh_validade < hojeStr) {
          alertas.push({
            tipo: 'Funcionário (CNH)',
            identificacao: emp.nome,
            detalhe: `CNH Cat. ${emp.cnh_categoria || 'B'} vencida`,
            vencimento: emp.cnh_validade,
            nivel: 'vencido',
          })
        } else if (emp.cnh_validade <= em30Dias) {
          alertas.push({
            tipo: 'Funcionário (CNH)',
            identificacao: emp.nome,
            detalhe: `CNH Cat. ${emp.cnh_categoria || 'B'} vence em breve`,
            vencimento: emp.cnh_validade,
            nivel: 'alerta',
          })
        }
      }
    })

    return alertas.sort((a, b) => (a.nivel === 'vencido' ? -1 : 1))
  }, [vehicles, employees])

  // 3. Alertas de Estoque Mínimo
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
          belowMin,
          diff: (p.estoque_minimo || 0) - currentQty,
        }
      })
      .filter((p) => p.belowMin)
      .sort((a, b) => b.diff - a.diff)
  }, [products, stockMovements])

  // Métricas Operacionais de Obras & Equipes em Campo
  const obrasOperacionaisStats = useMemo(() => {
    const emExecucao = projects.filter((p) => p.status === 'em_andamento').length
    let totalMaoDeObra = 0
    let totalDiasEquipe = 0
    let totalCombustivelObras = 0

    costEntries.forEach((c) => {
      if (c.tipo === 'mao_de_obra') {
        totalMaoDeObra += Number(c.valor) || 0
        if (c.custo_combustivel_total) {
          totalCombustivelObras += Number(c.custo_combustivel_total)
        }
        if (c.equipe_json && Array.isArray(c.equipe_json)) {
          c.equipe_json.forEach((m) => {
            totalDiasEquipe += Number(m.dias) || 0
          })
        } else if (c.quantidade_tempo) {
          totalDiasEquipe += Number(c.quantidade_tempo) || 0
        }
      }
    })

    return {
      totalObras: projects.length,
      emExecucao,
      totalMaoDeObra,
      totalDiasEquipe: Math.round(totalDiasEquipe * 10) / 10,
      totalCombustivelObras,
    }
  }, [projects, costEntries])

  // 4. Pedidos de Compra em Aberto (Visão Operacional)
  const poEmAberto = useMemo(() => {
    return purchaseOrders.filter(
      (po) =>
        po.status === 'Aguardando Aprovação' ||
        po.status === 'Aprovado' ||
        po.status === 'Aprovado com Ressalva',
    )
  }, [purchaseOrders])

  // 5. Propostas Aprovadas e em Andamento (Seguir prazos das OSs vinculadas)
  const propostasEmAndamento = useMemo(() => {
    return proposals.slice(0, 8).map((prop) => {
      // Procura OSs vinculadas a esta proposta
      const osList = serviceOrders.filter((os) => os.proposta === prop.id)
      const osConcluidas = osList.filter((os) => os.status === 'Concluida').length
      const progresso = osList.length > 0 ? Math.round((osConcluidas / osList.length) * 100) : 0

      return {
        ...prop,
        osList,
        totalOS: osList.length,
        osConcluidas,
        progresso,
      }
    })
  }, [proposals, serviceOrders])

  // 6. Painel de Ordens de Serviço (Status, Atrasos, Pendências)
  const osStats = useMemo(() => {
    const hojeStr = new Date().toISOString().split('T')[0]

    let abertas = 0
    let emAndamento = 0
    let atrasadas = 0
    let concluidas = 0

    serviceOrders.forEach((os) => {
      if (os.status === 'Concluida') {
        concluidas += 1
      } else if (os.status === 'Cancelada') {
        // ignora
      } else {
        abertas += 1
        if (os.status === 'Em Andamento') emAndamento += 1

        const prev = os.data_conclusao_prevista
          ? os.data_conclusao_prevista.slice(0, 10)
          : os.data_fim_prevista
            ? os.data_fim_prevista.slice(0, 10)
            : ''

        if (prev && prev < hojeStr) {
          atrasadas += 1
        }
      }
    })

    return {
      total: serviceOrders.length,
      abertas,
      emAndamento,
      atrasadas,
      concluidas,
    }
  }, [serviceOrders])

  return (
    <div className="space-y-6">
      {/* Header Operacional */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-lg bg-sky-100 text-sky-800">
            <Wrench className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Dashboard Operacional</h2>
            <p className="text-xs text-slate-500">
              Controle de frota e avarias, semáforo de documentos, ordens de serviço e estoque
              crítico.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/ordens-servico/novo">
            <Button size="sm" className="bg-sky-700 hover:bg-sky-800 text-white text-xs">
              <Wrench className="h-3.5 w-3.5 mr-1" /> Nova OS
            </Button>
          </Link>
          <Link to="/frota">
            <Button size="sm" variant="outline" className="text-xs border-sky-300 text-sky-800">
              <Car className="h-3.5 w-3.5 mr-1" /> Frota
            </Button>
          </Link>
        </div>
      </div>

      {/* Indicador Operacional de Obras & Equipes de Campo */}
      {projects.length > 0 && (
        <Card className="border-teal-200 bg-teal-50/50 shadow-xs">
          <CardContent className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-teal-200">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-teal-700 text-white rounded">
                  <Briefcase className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-teal-950">
                    Operação de Obras &amp; Equipes em Campo
                  </h4>
                  <p className="text-[11px] text-teal-700">
                    Alocação de dias de trabalho, veículos e combustível aos projetos em execução
                  </p>
                </div>
              </div>
              <Link to="/financeiro/projetos">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs border-teal-300 text-teal-900 bg-white hover:bg-teal-100"
                >
                  Ver Obras &rarr;
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 text-xs">
              <div className="p-2.5 bg-white rounded border border-teal-100">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Obras Ativas
                </span>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {obrasOperacionaisStats.emExecucao} em andamento
                </span>
                <span className="text-[10px] text-slate-400 block">
                  {obrasOperacionaisStats.totalObras} cadastradas
                </span>
              </div>
              <div className="p-2.5 bg-white rounded border border-teal-100">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Dias de Atividade
                </span>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {obrasOperacionaisStats.totalDiasEquipe} dias
                </span>
                <span className="text-[10px] text-slate-400 block">Total de diárias apontadas</span>
              </div>
              <div className="p-2.5 bg-white rounded border border-teal-100">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Custo de Equipes
                </span>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {formatCurrency(obrasOperacionaisStats.totalMaoDeObra)}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  Salários + Encargos + Diárias
                </span>
              </div>
              <div className="p-2.5 bg-white rounded border border-teal-100">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Combustível Obras
                </span>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {formatCurrency(obrasOperacionaisStats.totalCombustivelObras)}
                </span>
                <span className="text-[10px] text-slate-400 block">Ida/volta casa→cliente</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Item 1: FROTA & ALERTA DE AVARIAS COM FOTO (Notificação no Painel) */}
      <Card className="border-sky-200 bg-gradient-to-r from-sky-50/40 via-white to-blue-50/40 shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-sky-700 text-white">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Gestão da Frota de Veículos & Alertas de Avarias
              </CardTitle>
              <CardDescription className="text-xs text-slate-600">
                {frotaStats.totalVeiculos} veículos cadastrados ({frotaStats.ativos} ativos).
                Notificações ativas de avarias reportadas por técnicos.
              </CardDescription>
            </div>
          </div>
          <Link to="/frota" className="text-xs font-semibold text-sky-800 hover:underline">
            Acessar Módulo Frota &rarr;
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-white rounded-lg border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Total Veículos</span>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{frotaStats.totalVeiculos}</p>
              <p className="text-[11px] text-slate-500">{frotaStats.ativos} em operação</p>
            </div>

            <div className="p-3 bg-white rounded-lg border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase">
                Avarias Registradas
              </span>
              <p
                className={`text-2xl font-bold mt-0.5 ${frotaStats.avariasCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
              >
                {frotaStats.avariasCount}
              </p>
              <p className="text-[11px] text-slate-500">Incidentes reportados</p>
            </div>

            <div className="p-3 bg-white rounded-lg border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Custos Frota</span>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {formatCurrency(frotaStats.custoTotalFrota)}
              </p>
              <div className="text-[10px] text-slate-500 mt-0.5 leading-tight space-y-0.5">
                <div title="Combustível direto + manutenção + outros">
                  Combustível:{' '}
                  <span className="font-semibold text-slate-700">
                    {formatCurrency(frotaStats.metrics.gastosCombustivel)}
                  </span>
                  {frotaStats.metrics.gastosManutencao > 0 && (
                    <span className="ml-1 text-slate-500">
                      | Manut:{' '}
                      <span className="font-semibold text-slate-700">
                        {formatCurrency(frotaStats.metrics.gastosManutencao)}
                      </span>
                    </span>
                  )}
                </div>
                <div title="Deslocamento apontado no diário de bordo (operacional + projetos)">
                  Desloc.:{' '}
                  <span className="font-semibold text-slate-700">
                    {formatCurrency(
                      frotaStats.metrics.custoDeslocamentoOperacional +
                        frotaStats.metrics.custoDeslocamentoProjetos,
                    )}
                  </span>
                  <span className="text-[9px] text-slate-400 ml-1">
                    ({frotaStats.metrics.totalKmSegmentos} km)
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3 bg-white rounded-lg border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase">
                Seguros em Alerta
              </span>
              <p className="text-2xl font-bold text-amber-600 mt-0.5">
                {semaforoDocumentos.filter((d) => d.tipo === 'Veículo (Seguro)').length}
              </p>
              <p className="text-[11px] text-slate-500">Vencendo ou vencidos</p>
            </div>
          </div>

          {/* Destaque das Avarias Reportadas Recentes */}
          {frotaStats.avariasRecentes.length > 0 ? (
            <div className="border border-rose-200 rounded-lg bg-rose-50/20 overflow-hidden">
              <div className="bg-rose-100/60 px-4 py-2 text-xs font-bold text-rose-950 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Avarias Reportadas nos Diários de Bordo (Requer Tratamento Operacional)
                </span>
                <span className="text-[11px] text-rose-800 font-normal">
                  {frotaStats.avariasRecentes.length} registro(s)
                </span>
              </div>
              <div className="divide-y divide-rose-100 text-xs">
                {frotaStats.avariasRecentes.map((log) => {
                  const modeloVeic =
                    log.expand?.veiculo?.marca_modelo ||
                    (log.expand?.veiculo as any)?.modelo ||
                    'Veículo'
                  const tipoAvariaLabel =
                    log.tipo_avaria ||
                    (log as any).avaria_tipo ||
                    (log as any).tipoAvaria ||
                    'Dano / Avaria'
                  const descAvaria =
                    log.observacoes_avarias ||
                    (log as any).avaria_descricao ||
                    (log as any).descricaoAvaria ||
                    'Avaria identificada no checklist'

                  return (
                    <div key={log.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 font-mono">
                            {log.expand?.veiculo?.placa || 'Veículo'}
                          </span>
                          <span className="text-slate-600">{modeloVeic}</span>
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-rose-50 border-rose-300 text-rose-700"
                          >
                            {tipoAvariaLabel}
                          </Badge>
                        </div>
                        <p className="text-slate-700 mt-1">
                          <span className="font-semibold">Descrição:</span> {descAvaria}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Condutor: {log.expand?.usuario?.name || 'Técnico'} • Data:{' '}
                          {formatDate(log.data_hora || log.created)}
                        </p>
                      </div>

                      <Link to="/frota">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs border-rose-300 text-rose-800 hover:bg-rose-50"
                        >
                          Tratar Avaria
                        </Button>
                      </Link>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Nenhuma avaria pendente de reparo ou tratamento reportada pela equipe.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grid: 2. Semáforo de Documentos & 3. Estoque Mínimo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Semáforo de Documentação */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Semáforo de Validade de Documentos
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Apólices de seguro, licenciamento de veículos e CNH de técnicos
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Documento</th>
                    <th className="px-4 py-2.5">Identificação</th>
                    <th className="px-4 py-2.5">Vencimento</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {semaforoDocumentos.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{item.tipo}</td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{item.identificacao}</div>
                        <div className="text-[10px] text-slate-400">{item.detalhe}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {formatDate(item.vencimento)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            item.nivel === 'vencido'
                              ? 'bg-rose-50 text-rose-800 border-rose-300'
                              : 'bg-amber-50 text-amber-800 border-amber-300'
                          }`}
                        >
                          {item.nivel === 'vencido' ? 'Vencido' : 'Vencendo em breve'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {semaforoDocumentos.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        <div className="flex flex-col items-center gap-1">
                          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                          <span className="text-emerald-700 font-medium">
                            Todos os documentos e habilitações estão em dia.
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

        {/* 3. Alertas de Estoque Mínimo */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-rose-100 text-rose-700">
                <Boxes className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Estoque Mínimo Crítico ({lowStockProducts.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Materiais e componentes abaixo da margem de segurança
                </CardDescription>
              </div>
            </div>
            <Link to="/estoque" className="text-xs font-semibold text-teal-700 hover:underline">
              Ir para Estoque &rarr;
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Código / Produto</th>
                    <th className="px-4 py-2.5 text-center">Atual</th>
                    <th className="px-4 py-2.5 text-center">Mínimo</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lowStockProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-rose-50/20 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{p.nome}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{p.codigo}</div>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="font-bold text-rose-700 font-mono">
                          {p.currentQty} {p.unidade_medida || 'UN'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-600 font-mono">
                        {p.estoque_minimo || 0}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Link to={`/produtos-servicos/${p.id}/editar`}>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 text-[10px] border-rose-300 text-rose-800 hover:bg-rose-50"
                          >
                            Repor
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {lowStockProducts.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Nenhum item com estoque abaixo do mínimo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: 4. Pedidos de Compra em Aberto & 6. Painel de Ordens de Serviço */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 4. Pedidos de Compra (Visão Operacional) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-orange-100 text-orange-800">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Pedidos de Compra em Aberto ({poEmAberto.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Materiais e reposições aguardando liberação ou recebimento
                </CardDescription>
              </div>
            </div>
            <Link
              to="/dashboard/administrativo"
              className="text-xs font-semibold text-orange-800 hover:underline"
            >
              Ver Detalhes &rarr;
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Título</th>
                    <th className="px-4 py-2.5 text-right">Valor Total</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {poEmAberto.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{po.numero}</td>
                      <td className="px-4 py-3 text-slate-700 truncate max-w-[160px]">
                        {po.titulo}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {formatCurrency(po.valor_total)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge variant="outline" className="text-[10px]">
                          {po.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {poEmAberto.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Nenhum pedido de compra em aberto.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* 6. Painel de Ordens de Serviço (Status, Atrasos, Pendências) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-blue-100 text-blue-800">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Painel de Ordens de Serviço
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Monitoramento de prazos, atrasos e execução de chamados
                </CardDescription>
              </div>
            </div>
            <Link
              to="/ordens-servico"
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Todas as OSs &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Link
                to="/ordens-servico"
                className="p-3 bg-slate-50 hover:bg-slate-100/80 rounded-lg border border-slate-200 text-center transition-colors group cursor-pointer"
                title="Ver todas as Ordens de Serviço"
              >
                <span className="text-[10px] font-bold text-slate-500 uppercase">Total Geral</span>
                <p className="text-xl font-bold text-slate-900 mt-0.5 group-hover:underline">
                  {osStats.total}
                </p>
              </Link>
              <Link
                to="/ordens-servico?status=Em%20Andamento"
                className="p-3 bg-blue-50 hover:bg-blue-100/70 rounded-lg border border-blue-200 text-center transition-colors group cursor-pointer"
                title="Ver OSs em execução"
              >
                <span className="text-[10px] font-bold text-blue-800 uppercase">Em Execução</span>
                <p className="text-xl font-bold text-blue-800 mt-0.5 group-hover:underline">
                  {osStats.emAndamento}
                </p>
              </Link>
              <Link
                to="/ordens-servico?status=Aberta"
                className="p-3 bg-amber-50 hover:bg-amber-100/70 rounded-lg border border-amber-200 text-center transition-colors group cursor-pointer"
                title="Ver OSs pendentes (abertas)"
              >
                <span className="text-[10px] font-bold text-amber-800 uppercase">Pendentes</span>
                <p className="text-xl font-bold text-amber-800 mt-0.5 group-hover:underline">
                  {osStats.abertas}
                </p>
              </Link>
              <Link
                to="/ordens-servico?prazo=atrasadas"
                className="p-3 bg-rose-50 hover:bg-rose-100/70 rounded-lg border border-rose-200 text-center transition-colors group cursor-pointer"
                title="Ver apenas OSs em atraso"
              >
                <span className="text-[10px] font-bold text-rose-800 uppercase">Em Atraso</span>
                <p className="text-xl font-bold text-rose-800 mt-0.5 group-hover:underline">
                  {osStats.atrasadas}
                </p>
              </Link>
            </div>

            {osStats.atrasadas > 0 && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>⚠️ Existem {osStats.atrasadas} OS(s) com término previsto ultrapassado.</span>
                <Link
                  to="/ordens-servico?prazo=atrasadas"
                  className="font-semibold underline shrink-0 hover:text-rose-950"
                >
                  Visualizar atrasos &rarr;
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 5. Propostas Aprovadas e em Andamento (com Prazos de OSs) */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-800">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Propostas Aprovadas em Andamento
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acompanhamento da execução operacional das propostas fechadas
              </CardDescription>
            </div>
          </div>
          <Link to="/propostas" className="text-xs font-semibold text-emerald-800 hover:underline">
            Todas as Propostas &rarr;
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Proposta</th>
                  <th className="px-4 py-2.5">Cliente</th>
                  <th className="px-4 py-2.5 text-right">Valor</th>
                  <th className="px-4 py-2.5 text-center">Progresso OSs</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {propostasEmAndamento.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.numero}</td>
                    <td className="px-4 py-3 text-slate-700 truncate max-w-[180px]">
                      {p.expand?.cliente?.nome || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      {formatCurrency((p as any).total || p.valor || 0)}
                    </td>{' '}
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-20 bg-slate-100 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-emerald-500 h-full"
                            style={{ width: `${p.progresso}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-slate-600">
                          {p.osConcluidas}/{p.totalOS}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-300"
                      >
                        {p.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
