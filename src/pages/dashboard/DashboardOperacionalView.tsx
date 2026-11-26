import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  MOBILE_TOUCH_TARGET,
  MOBILE_INPUT_CLASS,
  MOBILE_CARD_CLASS,
} from '@/components/mobile/MobileErgonomics'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  VehicleModel,
  VehicleUsageLogModel,
  VehicleExpenseModel,
  VehicleSinistroProcedureModel,
  EmployeeModel,
  ProductModel,
  StockMovementModel,
  PurchaseOrderModel,
  ProposalModel,
  ServiceOrderModel,
} from '@/types/erp'
import { listPurchaseOrders } from '@/services/dashboardDataService'
import { listSinistroProcedures } from '@/services/sinistroProcedureService'
import { SinistroProcedureModal } from '@/components/fleet/SinistroProcedureModal'
import { SinistroPendenciasCard } from '@/components/fleet/SinistroPendenciasCard'
import {
  getVehicleInsuranceStatus,
  listVehicleTimeline,
  calculateFleetCostMetrics,
  markVehicleDamageRepaired,
  unmarkVehicleDamageRepaired,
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
  MapPin,
  Filter,
  Eye,
  RotateCcw,
  Truck,
  RefreshCw,
} from 'lucide-react'
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from '@/components/ui/select'
import { ProjectModel, ProjectCostEntryModel } from '@/types/erp'
import {
  DashboardDrilldownModal,
  DashboardKpiCard,
  DrilldownColumn,
} from '@/components/dashboard/DashboardDrilldownModal'

export function DashboardOperacionalView() {
  const { user, role, isAdmin, isGestor, isSupervisor, isCoordenador, hasRole, hasPermission } =
    useAuth()
  const { toast } = useToast()

  // Guard de permissão idêntico ao FleetModule: Admin, Gestor, Supervisor, Coordenador
  const canManageConserto = Boolean(
    isAdmin ||
    isGestor ||
    isSupervisor ||
    isCoordenador ||
    role === 'Admin' ||
    hasRole('Supervisor') ||
    hasPermission('frota', 'editar') ||
    hasPermission('frota', 'incluir'),
  )

  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [expenses, setExpenses] = useState<VehicleExpenseModel[]>([])
  const [timeline, setTimeline] = useState<CombinedTimelineItem[]>([])
  const [usageLogs, setUsageLogs] = useState<VehicleUsageLogModel[]>([])
  const [allDivergenciasLogs, setAllDivergenciasLogs] = useState<VehicleUsageLogModel[]>([])
  const [sinistroProcedures, setSinistroProcedures] = useState<VehicleSinistroProcedureModel[]>([])
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [stockMovements, setStockMovements] = useState<StockMovementModel[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [projects, setProjects] = useState<ProjectModel[]>([])
  const [costEntries, setCostEntries] = useState<ProjectCostEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  // Filtro por período do relatório "Endereços Fora do Previsto"
  const [divergenciaDataInicio, setDivergenciaDataInicio] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().split('T')[0]
  })
  const [divergenciaDataFim, setDivergenciaDataFim] = useState<string>(() => {
    return new Date().toISOString().split('T')[0]
  })
  const [divergenciaFiltroTipo, setDivergenciaFiltroTipo] = useState<
    'todos' | 'divergencia' | 'sinistro'
  >('todos')
  const [divergenciaVeiculoSelecionadoId, setDivergenciaVeiculoSelecionadoId] =
    useState<string>('todos')
  const [divergenciasModalOpen, setDivergenciasModalOpen] = useState(false)
  const [selectedDivergenciaDetail, setSelectedDivergenciaDetail] =
    useState<VehicleUsageLogModel | null>(null)
  const [selectedSinistroLogForProcedure, setSelectedSinistroLogForProcedure] =
    useState<VehicleUsageLogModel | null>(null)
  const [sinistroModalOpen, setSinistroModalOpen] = useState(false)

  // Subfiltro do drill-down de avarias (pendentes vs consertadas)
  const [avariasTab, setAvariasTab] = useState<'pendentes' | 'consertadas' | 'todas'>('pendentes')

  // Modal de marcar conserto de avaria direto do drill-down
  const [consertoModalOpen, setConsertoModalOpen] = useState(false)
  const [selectedAvariaLog, setSelectedAvariaLog] = useState<VehicleUsageLogModel | null>(null)
  const [consertoForm, setConsertoForm] = useState({
    data: new Date().toISOString().split('T')[0],
    descricao: '',
    custo: '',
    responsavel: '',
  })
  const [submittingConserto, setSubmittingConserto] = useState(false)

  // Estados dos modais de drill-down
  const [drilldownModal, setDrilldownModal] = useState<
    | 'veiculos'
    | 'avarias'
    | 'custos_frota'
    | 'seguros_alerta'
    | 'obras'
    | 'estoque'
    | 'pedidos_compra'
    | 'os_total'
    | 'os_em_andamento'
    | 'os_abertas'
    | 'os_atrasadas'
    | 'propostas_operacionais'
    | null
  >(null)

  const loadAll = async () => {
    try {
      setLoading(true)
      const [
        vehs,
        expRes,
        timeRes,
        logs,
        divergenciasRes,
        emps,
        prods,
        movs,
        pos,
        props,
        sos,
        projRes,
        costRes,
        proceduresRes,
      ] = await Promise.all([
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
            filter: 'houve_avaria = true',
            sort: '-created',
            expand: 'veiculo,usuario',
          })
          .catch((err) => {
            console.error('Erro ao buscar vehicle_usage_logs de avarias:', err)
            return [] as VehicleUsageLogModel[]
          }),
        pb
          .collection('vehicle_usage_logs')
          .getFullList<VehicleUsageLogModel>({
            filter:
              'divergencia_detectada = true || divergencia_motivo_codigo != "" || justificativa_chegada != "" || is_sinistro = true || tipo_avaria = "sinistro"',
            sort: '-data_hora,-created',
            expand: 'veiculo,usuario,os_vinculada',
          })
          .catch((err) => {
            console.error('Erro ao buscar vehicle_usage_logs de divergências:', err)
            return [] as VehicleUsageLogModel[]
          }),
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
        // Status reais da coleção proposals (Aprovado/Convertido não existem — cartão ficava vazio)
        pb.collection('proposals').getFullList<ProposalModel>({
          filter:
            'status = "Aceita" || status = "Em Andamento" || status = "Concluída" || status = "Contrato Gerado"',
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
        listSinistroProcedures().catch(() => [] as VehicleSinistroProcedureModel[]),
      ])

      setVehicles(vehs)
      setExpenses(expRes)
      setTimeline(timeRes)
      setUsageLogs(logs)
      setAllDivergenciasLogs(divergenciasRes)
      setEmployees(emps)
      setProducts(prods)
      setStockMovements(movs)
      setPurchaseOrders(pos)
      setProposals(props)
      setServiceOrders(sos)
      setProjects(projRes)
      setCostEntries(costRes)
      setSinistroProcedures(proceduresRes)
    } catch (err) {
      console.error('Erro ao carregar Dashboard Operacional:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Avarias pendentes vs consertadas (separação clara de status)
  const avariasPendentes = useMemo(
    () => usageLogs.filter((log) => log.conserto_realizado !== true),
    [usageLogs],
  )
  const avariasConsertadas = useMemo(
    () => usageLogs.filter((log) => log.conserto_realizado === true),
    [usageLogs],
  )

  // Relatório consolidado de Endereços Fora do Previsto e Sinistros por Viatura
  const divergenciasPeriodoStats = useMemo(() => {
    // Filtro por data
    const logsFiltrados = allDivergenciasLogs.filter((log) => {
      const dataStr = (log.data_hora || log.created || '').split('T')[0]
      if (divergenciaDataInicio && dataStr < divergenciaDataInicio) return false
      if (divergenciaDataFim && dataStr > divergenciaDataFim) return false

      const isSin = Boolean(log.is_sinistro) || log.tipo_avaria === 'sinistro'
      const isDiv =
        Boolean(log.divergencia_detectada) ||
        Boolean(log.divergencia_motivo_codigo) ||
        Boolean(log.justificativa_chegada)

      if (divergenciaFiltroTipo === 'divergencia' && !isDiv) return false
      if (divergenciaFiltroTipo === 'sinistro' && !isSin) return false

      if (
        divergenciaVeiculoSelecionadoId !== 'todos' &&
        log.veiculo !== divergenciaVeiculoSelecionadoId
      ) {
        return false
      }

      return true
    })

    // Agrupamento por viatura
    const porViaturaMap = new Map<
      string,
      {
        veiculoId: string
        placa: string
        marcaModelo: string
        totalOcorrencias: number
        inicioDivergente: number
        chegadaDivergente: number
        sinistros: number
        estacionamentoDistante: number
        logs: VehicleUsageLogModel[]
      }
    >()

    logsFiltrados.forEach((log) => {
      const vId = log.veiculo || 'sem_veiculo'
      const placa = log.expand?.veiculo?.placa || 'Sem Placa'
      const marcaModelo =
        log.expand?.veiculo?.marca_modelo || (log.expand?.veiculo as any)?.modelo || 'Veículo'

      if (!porViaturaMap.has(vId)) {
        porViaturaMap.set(vId, {
          veiculoId: vId,
          placa,
          marcaModelo,
          totalOcorrencias: 0,
          inicioDivergente: 0,
          chegadaDivergente: 0,
          sinistros: 0,
          estacionamentoDistante: 0,
          logs: [],
        })
      }

      const entry = porViaturaMap.get(vId)!
      entry.totalOcorrencias += 1
      entry.logs.push(log)

      if (log.is_sinistro || log.tipo_avaria === 'sinistro') {
        entry.sinistros += 1
      }
      if (
        log.tipo_registro === 'Início de Trajeto' &&
        (log.divergencia_detectada || log.divergencia_motivo_codigo)
      ) {
        entry.inicioDivergente += 1
      }
      if (log.tipo_registro === 'Chegada a Destino' && log.justificativa_chegada) {
        entry.chegadaDivergente += 1
      }
      if (
        log.divergencia_motivo_codigo === 'ESTACIONAMENTO DISTANTE' ||
        (log.justificativa_texto &&
          log.justificativa_texto.toLowerCase().includes('estacionamento'))
      ) {
        entry.estacionamentoDistante += 1
      }
    })

    const viaturasAgrupadas = Array.from(porViaturaMap.values()).sort(
      (a, b) => b.totalOcorrencias - a.totalOcorrencias,
    )

    const totalGeral = logsFiltrados.length
    const totalSinistros = logsFiltrados.filter(
      (l) => l.is_sinistro || l.tipo_avaria === 'sinistro',
    ).length
    const totalInicio = logsFiltrados.filter(
      (l) =>
        l.tipo_registro === 'Início de Trajeto' &&
        (l.divergencia_detectada || l.divergencia_motivo_codigo),
    ).length
    const totalChegada = logsFiltrados.filter(
      (l) => l.tipo_registro === 'Chegada a Destino' && l.justificativa_chegada,
    ).length
    const totalEstacionamento = logsFiltrados.filter(
      (l) =>
        l.divergencia_motivo_codigo === 'ESTACIONAMENTO DISTANTE' ||
        (l.justificativa_texto && l.justificativa_texto.toLowerCase().includes('estacionamento')),
    ).length

    return {
      logsFiltrados,
      viaturasAgrupadas,
      totalGeral,
      totalSinistros,
      totalInicio,
      totalChegada,
      totalEstacionamento,
    }
  }, [
    allDivergenciasLogs,
    divergenciaDataInicio,
    divergenciaDataFim,
    divergenciaFiltroTipo,
    divergenciaVeiculoSelecionadoId,
  ])

  // Lista de logs que são sinistro (usada pelo widget de pendências de sinistro)
  const sinistroLogsList = useMemo(() => {
    return allDivergenciasLogs.filter((l) => l.is_sinistro === true || l.tipo_avaria === 'sinistro')
  }, [allDivergenciasLogs])

  const handleOpenSinistroProcedure = (log: VehicleUsageLogModel) => {
    setSelectedSinistroLogForProcedure(log)
    setSinistroModalOpen(true)
  }

  const handleSinistroProcedureUpdated = (proc: VehicleSinistroProcedureModel) => {
    setSinistroProcedures((prev) => {
      const idx = prev.findIndex((p) => p.id === proc.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = proc
        return copy
      }
      return [proc, ...prev]
    })
  }

  // 1. Frota & Avarias reportadas — o card principal conta estritamente avarias PENDENTES
  const frotaStats = useMemo(() => {
    const totalVeiculos = vehicles.length
    const ativos = vehicles.filter((v) => v.ativo !== false).length

    // Avarias reportadas recentes pendentes de reparo
    const avariasRecentes = avariasPendentes.slice(0, 10)

    // Métricas consolidadas de custos da frota (mesma fonte da aba Frota)
    const metrics: FleetCostSummary = calculateFleetCostMetrics(expenses, timeline)

    return {
      totalVeiculos,
      ativos,
      avariasCount: avariasPendentes.length,
      avariasRecentes,
      metrics,
      custoTotalFrota: metrics.totalGeral,
    }
  }, [vehicles, avariasPendentes, expenses, timeline])

  // Handlers do fluxo de conserto direto do drill-down modal
  const handleOpenConsertoFromDrilldown = (log: VehicleUsageLogModel) => {
    setSelectedAvariaLog(log)
    setConsertoForm({
      data: log.conserto_data
        ? log.conserto_data.split('T')[0]
        : new Date().toISOString().split('T')[0],
      descricao: log.conserto_descricao || '',
      custo: log.conserto_custo != null && log.conserto_custo > 0 ? String(log.conserto_custo) : '',
      responsavel: log.conserto_responsavel || user?.name || '',
    })
    setConsertoModalOpen(true)
  }

  const handleSaveConsertoFromDrilldown = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAvariaLog) return
    if (!consertoForm.descricao.trim()) {
      toast({
        title: 'Descrição obrigatória',
        description: 'Informe os detalhes do conserto realizado (oficina, peças, reparo).',
        variant: 'destructive',
      })
      return
    }

    setSubmittingConserto(true)
    try {
      await markVehicleDamageRepaired({
        logId: selectedAvariaLog.id,
        data: consertoForm.data,
        descricao: consertoForm.descricao,
        custo: consertoForm.custo ? parseFloat(consertoForm.custo) : 0,
        responsavel: consertoForm.responsavel,
      })
      toast({
        title: 'Conserto registrado!',
        description: 'A avaria foi marcada como consertada e removida das pendências.',
      })
      setConsertoModalOpen(false)
      setSelectedAvariaLog(null)
      // Recarrega lista atualizada
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar conserto',
        description: err?.message || 'Falha ao salvar dados do conserto.',
        variant: 'destructive',
      })
    } finally {
      setSubmittingConserto(false)
    }
  }

  const handleUnmarkConsertoFromDrilldown = async (log: VehicleUsageLogModel) => {
    if (!confirm('Deseja reabrir esta avaria e desmarcar o conserto?')) return
    try {
      await unmarkVehicleDamageRepaired(log.id)
      toast({
        title: 'Avaria reaberta',
        description: 'O conserto foi desmarcado e a avaria retornou à lista de pendentes.',
      })
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao desmarcar conserto',
        description: err?.message || 'Falha ao reabrir avaria.',
        variant: 'destructive',
      })
    }
  }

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
          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-slate-300 text-slate-700 hover:bg-slate-50"
            onClick={loadAll}
            title="Atualizar dados operacionais"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1" /> Atualizar
          </Button>
          <Link to="/ordens-servico/novo">
            <Button size="sm" className="bg-sky-700 hover:bg-sky-800 text-white text-xs h-9">
              <Wrench className="h-3.5 w-3.5 mr-1" /> Nova OS
            </Button>
          </Link>
          <Link to="/frota">
            <Button size="sm" variant="outline" className="text-xs h-9 border-sky-300 text-sky-800">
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
              <button
                type="button"
                onClick={() => setDrilldownModal('obras')}
                className="p-2.5 bg-white hover:bg-teal-50/50 rounded border border-teal-100 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">
                    Obras Ativas
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-400 group-hover:text-teal-700" />
                </div>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {obrasOperacionaisStats.emExecucao} em andamento
                </span>
                <span className="text-[10px] text-slate-400 block">
                  {obrasOperacionaisStats.totalObras} cadastradas &rarr;
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('obras')}
                className="p-2.5 bg-white hover:bg-teal-50/50 rounded border border-teal-100 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">
                    Dias de Atividade
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-400 group-hover:text-teal-700" />
                </div>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {obrasOperacionaisStats.totalDiasEquipe} dias
                </span>
                <span className="text-[10px] text-slate-400 block">Total de diárias apontadas</span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('obras')}
                className="p-2.5 bg-white hover:bg-teal-50/50 rounded border border-teal-100 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">
                    Custo de Equipes
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-400 group-hover:text-teal-700" />
                </div>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {formatCurrency(obrasOperacionaisStats.totalMaoDeObra)}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  Salários + Encargos + Diárias
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDrilldownModal('obras')}
                className="p-2.5 bg-white hover:bg-teal-50/50 rounded border border-teal-100 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">
                    Combustível Obras
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-400 group-hover:text-teal-700" />
                </div>
                <span className="text-base font-bold text-teal-900 font-mono">
                  {formatCurrency(obrasOperacionaisStats.totalCombustivelObras)}
                </span>
                <span className="text-[10px] text-slate-400 block">Ida/volta casa→cliente</span>
              </button>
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
            <DashboardKpiCard
              title="Total Veículos"
              value={frotaStats.totalVeiculos}
              subtitle={`${frotaStats.ativos} em operação`}
              icon={<Car className="h-4 w-4 text-sky-600" />}
              onClick={() => setDrilldownModal('veiculos')}
              colorVariant="sky"
            />

            <DashboardKpiCard
              title="Avarias Registradas"
              value={
                <span
                  className={
                    frotaStats.avariasCount > 0
                      ? 'text-rose-600 font-bold'
                      : 'text-emerald-600 font-bold'
                  }
                >
                  {frotaStats.avariasCount}
                </span>
              }
              subtitle="Incidentes reportados"
              icon={<AlertTriangle className="h-4 w-4 text-rose-500" />}
              onClick={() => setDrilldownModal('avarias')}
              colorVariant="rose"
            />

            <DashboardKpiCard
              title="Custos Frota"
              value={formatCurrency(frotaStats.custoTotalFrota)}
              subtitle={`Combustível ${formatCurrency(frotaStats.metrics.gastosCombustivel)}`}
              icon={<Wrench className="h-4 w-4 text-slate-500" />}
              onClick={() => setDrilldownModal('custos_frota')}
            />

            <DashboardKpiCard
              title="Seguros em Alerta"
              value={
                <span className="text-amber-600 font-bold">
                  {semaforoDocumentos.filter((d) => d.tipo === 'Veículo (Seguro)').length}
                </span>
              }
              subtitle="Vencendo ou vencidos"
              icon={<ShieldAlert className="h-4 w-4 text-amber-500" />}
              onClick={() => setDrilldownModal('seguros_alerta')}
              colorVariant="amber"
            />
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

      {/* NOVO: Relatório de Pendências de Sinistros (Novo Widget do Dashboard Operacional) */}
      <SinistroPendenciasCard
        sinistroLogs={sinistroLogsList}
        procedures={sinistroProcedures}
        vehicles={vehicles}
        canManage={canManageConserto}
        onOpenSinistroProcedure={handleOpenSinistroProcedure}
      />

      {/* NOVO: Relatório de Endereços Fora do Previsto & Sinistros por Viatura */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-800">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  Endereços Fora do Previsto & Sinistros por Viatura
                  <Badge
                    variant="outline"
                    className="bg-indigo-50 text-indigo-700 border-indigo-200 text-xs font-semibold"
                  >
                    {divergenciasPeriodoStats.totalGeral} registro(s)
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Auditoria de localização divergente (&gt;500m na saída ou chegada) e ocorrências
                  de sinistro com terceiros
                </CardDescription>
              </div>
            </div>

            {/* Filtros rápidos: Período, Tipo e Viatura */}
            <div className="flex flex-wrap items-center gap-2 pt-1 lg:pt-0">
              <div className="flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-slate-500 font-medium text-[11px]">De:</span>
                <input
                  type="date"
                  value={divergenciaDataInicio}
                  onChange={(e) => setDivergenciaDataInicio(e.target.value)}
                  className="bg-transparent text-slate-800 font-mono text-xs focus:outline-none"
                />
                <span className="text-slate-500 font-medium text-[11px]">Até:</span>
                <input
                  type="date"
                  value={divergenciaDataFim}
                  onChange={(e) => setDivergenciaDataFim(e.target.value)}
                  className="bg-transparent text-slate-800 font-mono text-xs focus:outline-none"
                />
              </div>

              <UiSelect
                value={divergenciaFiltroTipo}
                onValueChange={(val: any) => setDivergenciaFiltroTipo(val)}
              >
                <UiSelectTrigger className="h-8 text-xs w-[140px] bg-slate-50 border-slate-200">
                  <UiSelectValue placeholder="Tipo" />
                </UiSelectTrigger>
                <UiSelectContent>
                  <UiSelectItem value="todos">Todos os Tipos</UiSelectItem>
                  <UiSelectItem value="divergencia">Só Divergências</UiSelectItem>
                  <UiSelectItem value="sinistro">Só Sinistros</UiSelectItem>
                </UiSelectContent>
              </UiSelect>

              <UiSelect
                value={divergenciaVeiculoSelecionadoId}
                onValueChange={setDivergenciaVeiculoSelecionadoId}
              >
                <UiSelectTrigger className="h-8 text-xs w-[160px] bg-slate-50 border-slate-200">
                  <UiSelectValue placeholder="Viatura" />
                </UiSelectTrigger>
                <UiSelectContent>
                  <UiSelectItem value="todos">Todas as Viaturas</UiSelectItem>
                  {vehicles.map((v) => (
                    <UiSelectItem key={v.id} value={v.id}>
                      {v.placa} - {v.marca_modelo || (v as any).modelo || 'Veículo'}
                    </UiSelectItem>
                  ))}
                </UiSelectContent>
              </UiSelect>

              {(divergenciaFiltroTipo !== 'todos' ||
                divergenciaVeiculoSelecionadoId !== 'todos') && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800"
                  onClick={() => {
                    setDivergenciaFiltroTipo('todos')
                    setDivergenciaVeiculoSelecionadoId('todos')
                  }}
                  title="Limpar filtros"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}

              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs border-indigo-300 text-indigo-800 hover:bg-indigo-50 flex items-center gap-1.5"
                onClick={() => setDivergenciasModalOpen(true)}
              >
                <Eye className="h-3.5 w-3.5" />
                Ver Tabela Completa
              </Button>
            </div>
          </div>

          {/* Cards de Resumo no Cabeçalho */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex flex-col">
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                Total Registros
              </span>
              <span className="text-xl font-bold text-slate-900 font-mono">
                {divergenciasPeriodoStats.totalGeral}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/60 flex flex-col">
              <span className="text-[10px] font-semibold text-amber-800 uppercase tracking-wider">
                Início Fora (&gt;500m)
              </span>
              <span className="text-xl font-bold text-amber-900 font-mono">
                {divergenciasPeriodoStats.totalInicio}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/60 flex flex-col">
              <span className="text-[10px] font-semibold text-blue-800 uppercase tracking-wider">
                Chegada c/ Divergência
              </span>
              <span className="text-xl font-bold text-blue-900 font-mono">
                {divergenciasPeriodoStats.totalChegada}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-sky-50/70 border border-sky-200/60 flex flex-col">
              <span className="text-[10px] font-semibold text-sky-800 uppercase tracking-wider">
                Estacionamento Distante
              </span>
              <span className="text-xl font-bold text-sky-900 font-mono">
                {divergenciasPeriodoStats.totalEstacionamento}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200/60 flex flex-col">
              <span className="text-[10px] font-semibold text-rose-800 uppercase tracking-wider">
                Sinistros / Acidentes
              </span>
              <span className="text-xl font-bold text-rose-900 font-mono">
                {divergenciasPeriodoStats.totalSinistros}
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {/* VISÃO DESKTOP (≥1024px): 100% IDÊNTICA, TABELA COMPLETA */}
          <div className="hidden lg:block overflow-x-auto max-h-[320px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Viatura / Modelo</th>
                  <th className="px-4 py-2.5 text-center">Início Fora (&gt;500m)</th>
                  <th className="px-4 py-2.5 text-center">Chegada Divergente</th>
                  <th className="px-4 py-2.5 text-center">Estacionamento Dist.</th>
                  <th className="px-4 py-2.5 text-center">Sinistros</th>
                  <th className="px-4 py-2.5 text-center">Total Ocorrências</th>
                  <th className="px-4 py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {divergenciasPeriodoStats.viaturasAgrupadas.map((v) => (
                  <tr key={v.veiculoId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 font-mono flex items-center gap-1.5">
                        <Truck className="h-3.5 w-3.5 text-slate-500" />
                        {v.placa}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {v.marcaModelo}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[11px] ${
                          v.inicioDivergente > 0
                            ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                            : 'text-slate-400 border-slate-200'
                        }`}
                      >
                        {v.inicioDivergente}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[11px] ${
                          v.chegadaDivergente > 0
                            ? 'bg-blue-50 text-blue-800 border-blue-300 font-bold'
                            : 'text-slate-400 border-slate-200'
                        }`}
                      >
                        {v.chegadaDivergente}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[11px] ${
                          v.estacionamentoDistante > 0
                            ? 'bg-sky-50 text-sky-800 border-sky-300 font-bold'
                            : 'text-slate-400 border-slate-200'
                        }`}
                      >
                        {v.estacionamentoDistante}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[11px] ${
                          v.sinistros > 0
                            ? 'bg-rose-50 text-rose-800 border-rose-300 font-bold'
                            : 'text-slate-400 border-slate-200'
                        }`}
                      >
                        {v.sinistros}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="font-bold font-mono text-slate-900 text-xs">
                        {v.totalOcorrencias}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                        onClick={() => {
                          setDivergenciaVeiculoSelecionadoId(v.veiculoId)
                          setDivergenciasModalOpen(true)
                        }}
                      >
                        Ver Detalhes
                      </Button>
                    </td>
                  </tr>
                ))}

                {divergenciasPeriodoStats.viaturasAgrupadas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                        <span className="text-slate-700 font-medium text-xs">
                          Nenhum registro fora do previsto ou sinistro encontrado no período
                          filtrado.
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Tolerância de 500m respeitada em todos os inícios de trajeto.
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* VISÃO MOBILE-FIRST (<1024px): CARDS VERTICAIS ERGONÔMICOS */}
          <div className="block lg:hidden p-3 space-y-3">
            {divergenciasPeriodoStats.viaturasAgrupadas.map((v) => (
              <div
                key={`mobile-viatura-div-${v.veiculoId}`}
                className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-4 w-4 text-slate-600" />
                      <span className="font-mono font-bold text-slate-900 text-sm">{v.placa}</span>
                    </div>
                    <span className="text-xs text-slate-600 block mt-0.5">{v.marcaModelo}</span>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 uppercase block font-medium">
                      Total Ocorrências
                    </span>
                    <span className="font-mono font-black text-slate-900 text-base">
                      {v.totalOcorrencias}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/80 p-2 rounded-lg border border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[11px]">Início Fora (&gt;500m):</span>
                    <Badge
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        v.inicioDivergente > 0
                          ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                          : 'text-slate-400 border-slate-200'
                      }`}
                    >
                      {v.inicioDivergente}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[11px]">Chegada Diverg.:</span>
                    <Badge
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        v.chegadaDivergente > 0
                          ? 'bg-blue-50 text-blue-800 border-blue-300 font-bold'
                          : 'text-slate-400 border-slate-200'
                      }`}
                    >
                      {v.chegadaDivergente}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[11px]">Estacionam. Dist.:</span>
                    <Badge
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        v.estacionamentoDistante > 0
                          ? 'bg-sky-50 text-sky-800 border-sky-300 font-bold'
                          : 'text-slate-400 border-slate-200'
                      }`}
                    >
                      {v.estacionamentoDistante}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[11px]">Sinistros:</span>
                    <Badge
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        v.sinistros > 0
                          ? 'bg-rose-50 text-rose-800 border-rose-300 font-bold'
                          : 'text-slate-400 border-slate-200'
                      }`}
                    >
                      {v.sinistros}
                    </Badge>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => {
                    setDivergenciaVeiculoSelecionadoId(v.veiculoId)
                    setDivergenciasModalOpen(true)
                  }}
                  className={`w-full h-11 ${MOBILE_TOUCH_TARGET} bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 active:scale-95 transition-transform`}
                >
                  <Eye className="h-4 w-4 text-indigo-700" />
                  Ver Histórico & Ocorrências da Viatura
                </Button>
              </div>
            ))}

            {divergenciasPeriodoStats.viaturasAgrupadas.length === 0 && (
              <div className="py-8 text-center text-slate-400">
                <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-slate-700 font-medium text-xs">
                  Nenhum registro fora do previsto ou sinistro no período.
                </p>
                <p className="text-[11px] text-slate-400">
                  Tolerância de 500m respeitada em todos os inícios de trajeto.
                </p>
              </div>
            )}
          </div>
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
            <button
              type="button"
              onClick={() => setDrilldownModal('estoque')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div className="p-2 rounded-lg bg-rose-100 text-rose-700 group-hover:bg-rose-200 transition-colors">
                <Boxes className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-rose-950 flex items-center gap-1.5">
                  Estoque Mínimo Crítico ({lowStockProducts.length})
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-rose-700" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Materiais e componentes abaixo da margem de segurança (toque para detalhar)
                </CardDescription>
              </div>
            </button>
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
            <button
              type="button"
              onClick={() => setDrilldownModal('pedidos_compra')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div className="p-2 rounded-lg bg-orange-100 text-orange-800 group-hover:bg-orange-200 transition-colors">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-orange-950 flex items-center gap-1.5">
                  Pedidos de Compra em Aberto ({poEmAberto.length})
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-orange-800" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Materiais e reposições aguardando liberação ou recebimento (toque para detalhar)
                </CardDescription>
              </div>
            </button>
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
              <DashboardKpiCard
                title="Total Geral"
                value={osStats.total}
                subtitle="Todas as OSs"
                icon={<Layers className="h-4 w-4 text-slate-500" />}
                onClick={() => setDrilldownModal('os_total')}
              />
              <DashboardKpiCard
                title="Em Execução"
                value={<span className="text-blue-800 font-bold">{osStats.emAndamento}</span>}
                subtitle="OSs em andamento"
                icon={<Clock className="h-4 w-4 text-blue-600" />}
                onClick={() => setDrilldownModal('os_em_andamento')}
                colorVariant="blue"
              />
              <DashboardKpiCard
                title="Pendentes"
                value={<span className="text-amber-800 font-bold">{osStats.abertas}</span>}
                subtitle="Aguardando início"
                icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
                onClick={() => setDrilldownModal('os_abertas')}
                colorVariant="amber"
              />
              <DashboardKpiCard
                title="Em Atraso"
                value={<span className="text-rose-800 font-bold">{osStats.atrasadas}</span>}
                subtitle="Prazo ultrapassado"
                icon={<AlertTriangle className="h-4 w-4 text-rose-600" />}
                onClick={() => setDrilldownModal('os_atrasadas')}
                colorVariant="rose"
              />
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
          <button
            type="button"
            onClick={() => setDrilldownModal('propostas_operacionais')}
            className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
          >
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-800 group-hover:bg-emerald-200 transition-colors">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900 group-hover:text-emerald-950 flex items-center gap-1.5">
                Propostas Aprovadas em Andamento ({propostasEmAndamento.length})
                <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-800" />
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acompanhamento da execução operacional das propostas fechadas (toque para detalhar)
              </CardDescription>
            </div>
          </button>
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
      {/* Modais de Drill-Down Operacional */}
      {/* 1. Frota de Veículos */}
      <DashboardDrilldownModal
        open={drilldownModal === 'veiculos'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Frota de Veículos Cadastrados"
        subtitle="Relação completa de veículos da empresa e agregados"
        data={vehicles}
        columns={[
          {
            header: 'Placa',
            accessor: 'placa',
            render: (v) => <span className="font-bold font-mono text-slate-900">{v.placa}</span>,
          },
          {
            header: 'Marca / Modelo',
            render: (v) => v.marca_modelo || (v as any).modelo || '—',
          },
          {
            header: 'Propriedade',
            render: (v) => (
              <Badge variant="outline" className="text-[10px]">
                {v.categoria_propriedade || 'Empresa'}
              </Badge>
            ),
          },
          {
            header: 'Status',
            render: (v) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  v.ativo !== false
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {v.ativo !== false ? 'Ativo' : 'Inativo'}
              </Badge>
            ),
          },
          {
            header: 'KM Atual',
            align: 'right',
            render: (v) => (v.km_atual ? `${v.km_atual.toLocaleString('pt-BR')} km` : '—'),
          },
        ]}
        primaryAction={{
          label: 'Ver na Frota',
          href: () => '/frota',
        }}
        viewAllLink={{
          label: 'Módulo Frota Completo',
          href: '/frota',
        }}
      />

      {/* 2. Avarias Reportadas — Drill-down com suporte a Pendentes vs Consertadas e Conserto Direto */}
      <DashboardDrilldownModal
        open={drilldownModal === 'avarias'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Avarias e Ocorrências da Frota"
        subtitle="Registros com avaria apontada nos diários de bordo e checklists"
        data={
          avariasTab === 'pendentes'
            ? avariasPendentes
            : avariasTab === 'consertadas'
              ? avariasConsertadas
              : usageLogs
        }
        badgeText={`${avariasPendentes.length} pendente(s)`}
        badgeVariant={avariasPendentes.length > 0 ? 'destructive' : 'outline'}
        footerNote={
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-slate-600 text-xs font-semibold">Exibir:</span>
            <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAvariasTab('pendentes')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                  avariasTab === 'pendentes'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pendentes ({avariasPendentes.length})
              </button>
              <button
                type="button"
                onClick={() => setAvariasTab('consertadas')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                  avariasTab === 'consertadas'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Consertadas ({avariasConsertadas.length})
              </button>
              <button
                type="button"
                onClick={() => setAvariasTab('todas')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                  avariasTab === 'todas'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todas ({usageLogs.length})
              </button>
            </div>
          </div>
        }
        columns={[
          {
            header: 'Data/Hora',
            render: (log) => (
              <span className="font-mono text-slate-600">
                {formatDate(log.data_hora || log.created)}
              </span>
            ),
          },
          {
            header: 'Veículo',
            render: (log) => {
              const v = log.expand?.veiculo
              return (
                <div>
                  <span className="font-bold font-mono text-slate-900">
                    {v?.placa || 'Veículo'}
                  </span>
                  <div className="text-[10px] text-slate-500">
                    {v?.marca_modelo || (v as any)?.modelo || ''}
                  </div>
                </div>
              )
            },
          },
          {
            header: 'Condutor',
            render: (log) => log.expand?.usuario?.name || 'Técnico',
          },
          {
            header: 'Tipo',
            render: (log) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-rose-50 border-rose-300 text-rose-700 font-semibold"
              >
                {log.tipo_avaria ||
                  (log as any).avaria_tipo ||
                  (log as any).tipoAvaria ||
                  'Dano / Avaria'}
              </Badge>
            ),
          },
          {
            header: 'Status',
            render: (log) =>
              log.conserto_realizado ? (
                <div className="space-y-0.5">
                  <Badge
                    variant="outline"
                    className="text-[10px] bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold flex items-center gap-1 w-fit"
                  >
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Consertado
                  </Badge>
                  {log.conserto_data && (
                    <span className="text-[10px] text-slate-500 block font-mono">
                      {formatDate(log.conserto_data)}
                    </span>
                  )}
                </div>
              ) : (
                <Badge
                  variant="outline"
                  className="text-[10px] bg-amber-50 border-amber-300 text-amber-900 font-semibold flex items-center gap-1 w-fit"
                >
                  <AlertTriangle className="h-3 w-3 text-amber-600" /> Pendente
                </Badge>
              ),
          },
          {
            header: 'Descrição do Dano / Conserto',
            render: (log) => (
              <div className="space-y-1 max-w-[280px]">
                <p className="text-slate-800 font-medium">
                  {log.observacoes_avarias ||
                    (log as any).avaria_descricao ||
                    (log as any).descricaoAvaria ||
                    '—'}
                </p>
                {log.conserto_realizado && log.conserto_descricao && (
                  <p className="text-[11px] text-emerald-900 bg-emerald-50/90 p-1.5 rounded border border-emerald-200">
                    <strong>Reparo:</strong> {log.conserto_descricao}
                    {log.conserto_custo != null && log.conserto_custo > 0 && (
                      <span className="block text-emerald-800 font-mono font-semibold mt-0.5">
                        Custo: {formatCurrency(log.conserto_custo)}
                      </span>
                    )}
                  </p>
                )}
              </div>
            ),
          },
        ]}
        primaryAction={
          canManageConserto
            ? {
                label: (log) => (log.conserto_realizado ? 'Reabrir Avaria' : 'Marcar Conserto'),
                icon: CheckCircle2,
                onClick: (log) => {
                  if (log.conserto_realizado) {
                    handleUnmarkConsertoFromDrilldown(log)
                  } else {
                    handleOpenConsertoFromDrilldown(log)
                  }
                },
              }
            : {
                label: () => 'Ver na Frota',
                href: () => '/frota',
              }
        }
        viewAllLink={{
          label: 'Ir para Módulo Frota',
          href: '/frota',
        }}
      />

      {/* 3. Custos de Frota */}
      <DashboardDrilldownModal
        open={drilldownModal === 'custos_frota'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Detalhamento de Custos da Frota"
        subtitle="Despesas de combustível, manutenção, pedágio e outros lançamentos"
        data={expenses}
        columns={[
          {
            header: 'Data',
            render: (exp) => (
              <span className="font-mono text-slate-600">{formatDate(exp.data)}</span>
            ),
          },
          {
            header: 'Veículo',
            render: (exp) => (
              <span className="font-bold font-mono text-slate-900">
                {exp.expand?.veiculo?.placa || (exp as any).placa || 'Geral'}
              </span>
            ),
          },
          {
            header: 'Tipo',
            render: (exp) => (
              <Badge variant="outline" className="text-[10px]">
                {exp.tipo}
              </Badge>
            ),
          },
          {
            header: 'Descrição',
            render: (exp) => exp.descricao || '—',
          },
          {
            header: 'Valor',
            align: 'right',
            render: (exp) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(exp.valor)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver na Frota',
          href: () => '/frota',
        }}
      />

      {/* 4. Seguros e Licenciamentos em Alerta */}
      <DashboardDrilldownModal
        open={drilldownModal === 'seguros_alerta'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Documentos e Seguros com Atenção"
        subtitle="Apólices de seguro, licenciamento e CNHs com vencimento próximo ou expiradas"
        data={semaforoDocumentos}
        columns={[
          {
            header: 'Tipo',
            render: (item) => <span className="font-semibold text-slate-900">{item.tipo}</span>,
          },
          {
            header: 'Identificação',
            render: (item) => (
              <div>
                <div className="font-medium text-slate-800">{item.identificacao}</div>
                <div className="text-[10px] text-slate-400">{item.detalhe}</div>
              </div>
            ),
          },
          {
            header: 'Vencimento',
            render: (item) => (
              <span className="font-mono text-slate-600">{formatDate(item.vencimento)}</span>
            ),
          },
          {
            header: 'Status',
            align: 'center',
            render: (item) => (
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
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Frota',
          href: () => '/frota',
        }}
      />

      {/* 5. Obras e Equipes em Campo */}
      <DashboardDrilldownModal
        open={drilldownModal === 'obras'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Projetos & Obras Operacionais"
        subtitle="Projetos em execução com alocação de equipes e custos operacionais"
        data={projects}
        columns={[
          {
            header: 'Código / Projeto',
            render: (proj) => (
              <div>
                <span className="font-bold text-slate-900">{proj.nome}</span>
                {proj.codigo && (
                  <div className="text-[10px] text-slate-400 font-mono">{proj.codigo}</div>
                )}
              </div>
            ),
          },
          {
            header: 'Cliente',
            render: (proj) => proj.expand?.cliente?.nome || '—',
          },
          {
            header: 'Status',
            render: (proj) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  proj.status === 'em_andamento'
                    ? 'bg-teal-50 text-teal-800 border-teal-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {proj.status === 'em_andamento'
                  ? 'Em Andamento'
                  : proj.status === 'concluido'
                    ? 'Concluído'
                    : proj.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Contrato',
            align: 'right',
            render: (proj) => (proj.valor_contrato ? formatCurrency(proj.valor_contrato) : '—'),
          },
        ]}
        primaryAction={{
          label: 'Ver Projeto',
          href: (proj) => `/financeiro/projetos/${proj.id}`,
        }}
        viewAllLink={{
          label: 'Lista de Obras & Projetos',
          href: '/financeiro/projetos',
        }}
      />

      {/* 6. Estoque Mínimo Crítico */}
      <DashboardDrilldownModal
        open={drilldownModal === 'estoque'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Estoque Mínimo Crítico"
        subtitle="Materiais e produtos com saldo abaixo do estoque de segurança"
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
            header: 'Mínimo',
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
          label: 'Editar Item',
          href: (p) => `/produtos-servicos/${p.id}/editar`,
        }}
        viewAllLink={{
          label: 'Ir para Módulo de Estoque',
          href: '/estoque',
        }}
      />

      {/* 7. Pedidos de Compra em Aberto */}
      <DashboardDrilldownModal
        open={drilldownModal === 'pedidos_compra'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Pedidos de Compra em Aberto"
        subtitle="Pedidos pendentes de aprovação, entrega ou conferência"
        data={poEmAberto}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (po) => <span className="font-bold font-mono text-slate-900">{po.numero}</span>,
          },
          {
            header: 'Título / Descrição',
            render: (po) => po.titulo,
          },
          {
            header: 'Fornecedor',
            render: (po) =>
              (po as any).expand?.fornecedor?.nome || (po as any).fornecedor_nome || '—',
          },
          {
            header: 'Status',
            render: (po) => (
              <Badge variant="outline" className="text-[10px]">
                {po.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (po) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(po.valor_total)}
              </span>
            ),
          },
        ]}
        viewAllLink={{
          label: 'Ver no Dashboard Administrativo',
          href: '/dashboard/administrativo',
        }}
      />

      {/* 8. Ordens de Serviço (Geral / Em Andamento / Abertas / Atrasadas) */}
      <DashboardDrilldownModal
        open={
          drilldownModal === 'os_total' ||
          drilldownModal === 'os_em_andamento' ||
          drilldownModal === 'os_abertas' ||
          drilldownModal === 'os_atrasadas'
        }
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title={
          drilldownModal === 'os_em_andamento'
            ? 'Ordens de Serviço em Execução'
            : drilldownModal === 'os_abertas'
              ? 'Ordens de Serviço Pendentes (Abertas)'
              : drilldownModal === 'os_atrasadas'
                ? 'Ordens de Serviço em Atraso'
                : 'Todas as Ordens de Serviço'
        }
        subtitle="Detalhamento operacional com responsável, cliente e prazos"
        data={
          drilldownModal === 'os_em_andamento'
            ? serviceOrders.filter((os) => os.status === 'Em Andamento')
            : drilldownModal === 'os_abertas'
              ? serviceOrders.filter(
                  (os) =>
                    os.status !== 'Concluida' &&
                    os.status !== 'Cancelada' &&
                    os.status !== 'Em Andamento',
                )
              : drilldownModal === 'os_atrasadas'
                ? serviceOrders.filter((os) => {
                    const hojeStr = new Date().toISOString().split('T')[0]
                    const prev = os.data_conclusao_prevista
                      ? os.data_conclusao_prevista.slice(0, 10)
                      : os.data_fim_prevista
                        ? os.data_fim_prevista.slice(0, 10)
                        : ''
                    return (
                      os.status !== 'Concluida' &&
                      os.status !== 'Cancelada' &&
                      prev &&
                      prev < hojeStr
                    )
                  })
                : serviceOrders
        }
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
            render: (os) => os.expand?.cliente?.nome || (os as any).cliente_nome || '—',
          },
          {
            header: 'Título / Descrição',
            render: (os) => os.titulo || os.descricao || '—',
          },
          {
            header: 'Responsável',
            render: (os) => os.expand?.responsavel?.name || '—',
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
                  os.status === 'Concluida'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : os.status === 'Em Andamento'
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
          label: 'Abrir OS',
          href: (os) => `/ordens-servico/${os.id}`,
        }}
        viewAllLink={{
          label: 'Ir para Módulo de Ordens de Serviço',
          href: '/ordens-servico',
        }}
      />

      {/* 9. Propostas Aprovadas em Andamento */}
      <DashboardDrilldownModal
        open={drilldownModal === 'propostas_operacionais'}
        onOpenChange={(open) => !open && setDrilldownModal(null)}
        title="Propostas Comerciais em Execução"
        subtitle="Propostas aprovadas ou convertidas com status das ordens de serviço"
        data={propostasEmAndamento}
        columns={[
          {
            header: 'Proposta',
            render: (p) => <span className="font-bold font-mono text-slate-900">{p.numero}</span>,
          },
          {
            header: 'Cliente',
            render: (p) => p.expand?.cliente?.nome || '—',
          },
          {
            header: 'Progresso OSs',
            align: 'center',
            render: (p) => (
              <div className="flex items-center justify-center gap-1.5">
                <span className="font-mono font-bold text-slate-700">{p.progresso}%</span>
                <span className="text-[10px] text-slate-400">
                  ({p.osConcluidas}/{p.totalOS} OS)
                </span>
              </div>
            ),
          },
          {
            header: 'Status',
            render: (p) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-300"
              >
                {p.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (p) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency((p as any).total || p.valor || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Proposta',
          href: (p) => `/propostas/${p.id}`,
        }}
        viewAllLink={{
          label: 'Ir para Módulo de Propostas',
          href: '/propostas',
        }}
      />

      {/* NOVO: Modal / Tabela Completa de Endereços Fora do Previsto & Sinistros */}
      <Dialog open={divergenciasModalOpen} onOpenChange={setDivergenciasModalOpen}>
        <DialogContent className="w-full sm:max-w-4xl max-h-[95vh] sm:max-h-[85vh] flex flex-col p-0 rounded-t-2xl sm:rounded-2xl">
          <DialogHeader className="p-4 pb-2 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-100 text-indigo-800">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900">
                    Relatório de Endereços Fora do Previsto & Sinistros
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Ocorrências de divergência de trajeto (&gt;500m de tolerância), estacionamentos
                    distantes e sinistros com terceiros
                  </DialogDescription>
                </div>
              </div>
              <Badge
                variant="outline"
                className="font-mono text-xs bg-indigo-50 text-indigo-700 border-indigo-200"
              >
                {divergenciasPeriodoStats.logsFiltrados.length} evento(s)
              </Badge>
            </div>
          </DialogHeader>

          {/* Subfiltro dentro do modal */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500 font-medium">Filtrar Viatura:</span>
              <UiSelect
                value={divergenciaVeiculoSelecionadoId}
                onValueChange={setDivergenciaVeiculoSelecionadoId}
              >
                <UiSelectTrigger className="h-7 text-xs w-[180px] bg-white border-slate-300">
                  <UiSelectValue placeholder="Todas as viaturas" />
                </UiSelectTrigger>
                <UiSelectContent>
                  <UiSelectItem value="todos">Todas as viaturas</UiSelectItem>
                  {vehicles.map((v) => (
                    <UiSelectItem key={v.id} value={v.id}>
                      {v.placa} - {v.marca_modelo || (v as any).modelo || 'Veículo'}
                    </UiSelectItem>
                  ))}
                </UiSelectContent>
              </UiSelect>

              <UiSelect
                value={divergenciaFiltroTipo}
                onValueChange={(val: any) => setDivergenciaFiltroTipo(val)}
              >
                <UiSelectTrigger className="h-7 text-xs w-[140px] bg-white border-slate-300">
                  <UiSelectValue placeholder="Tipo" />
                </UiSelectTrigger>
                <UiSelectContent>
                  <UiSelectItem value="todos">Todos</UiSelectItem>
                  <UiSelectItem value="divergencia">Só Divergências</UiSelectItem>
                  <UiSelectItem value="sinistro">Só Sinistros</UiSelectItem>
                </UiSelectContent>
              </UiSelect>
            </div>

            <div className="text-[11px] text-slate-500">
              Período:{' '}
              <span className="font-mono font-semibold">{divergenciaDataInicio || 'Início'}</span>{' '}
              até <span className="font-mono font-semibold">{divergenciaDataFim || 'Hoje'}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {/* TABELA DESKTOP (≥1024px): 100% IDÊNTICA */}
            <div className="hidden lg:block border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5">Data / Hora</th>
                    <th className="px-3 py-2.5">Viatura</th>
                    <th className="px-3 py-2.5">Condutor</th>
                    <th className="px-3 py-2.5">Tipo Evento</th>
                    <th className="px-3 py-2.5">Motivo Informado</th>
                    <th className="px-3 py-2.5">Localização / Justificativa</th>
                    <th className="px-3 py-2.5 text-center">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {divergenciasPeriodoStats.logsFiltrados.map((log) => {
                    const isSin = Boolean(log.is_sinistro) || log.tipo_avaria === 'sinistro'
                    const condutor =
                      log.expand?.usuario?.name || (log.expand?.usuario as any)?.nome || 'Condutor'
                    const placa = log.expand?.veiculo?.placa || 'Sem Placa'

                    let motivoBadge = log.divergencia_motivo_codigo || 'Divergência de Local'
                    if (isSin) {
                      motivoBadge = 'SINISTRO / ACIDENTE'
                    }

                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {formatDateTime(log.data_hora || log.created)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-bold font-mono text-slate-900 block">{placa}</span>
                          <span className="text-[10px] text-slate-400">
                            {log.expand?.veiculo?.marca_modelo || ''}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-800 font-medium whitespace-nowrap">
                          {condutor}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {isSin ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-rose-50 text-rose-800 border-rose-300 font-bold"
                            >
                              Sinistro
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
                            >
                              {log.tipo_registro}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              isSin
                                ? 'bg-rose-100 text-rose-800'
                                : log.divergencia_motivo_codigo === 'ESTACIONAMENTO DISTANTE'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {motivoBadge}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 max-w-[220px]">
                          <div
                            className="truncate text-slate-700"
                            title={
                              log.divergencia_motivo_outro ||
                              log.justificativa_texto ||
                              log.justificativa_chegada ||
                              log.divergencia_local_informado ||
                              log.localizacao_texto ||
                              log.localizacao ||
                              ''
                            }
                          >
                            {log.divergencia_motivo_outro ||
                              log.justificativa_texto ||
                              log.justificativa_chegada ||
                              log.observacoes_avarias ||
                              log.divergencia_local_informado ||
                              log.localizacao_texto ||
                              log.localizacao ||
                              'Sem observação complementar'}
                          </div>
                          {log.divergencia_distancia_metros ||
                          log.distancia_destino_metros ||
                          log.distancia_metros_divergencia ? (
                            <span className="text-[10px] font-mono text-amber-700">
                              Distância:{' '}
                              {log.divergencia_distancia_metros ||
                                log.distancia_destino_metros ||
                                log.distancia_metros_divergencia}
                              m
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {isSin && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-1.5 text-[10px] bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 font-semibold"
                                onClick={() => handleOpenSinistroProcedure(log)}
                                title="Abrir Ficha de Procedimentos do Sinistro"
                              >
                                <ShieldAlert className="h-3 w-3 mr-1 text-rose-600" />
                                Ficha
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0 text-slate-500 hover:text-indigo-700"
                              onClick={() => setSelectedDivergenciaDetail(log)}
                              title="Ver detalhes completos"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}

                  {divergenciasPeriodoStats.logsFiltrados.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Nenhum registro com os filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* CARDS VERTICAIS MOBILE (<1024px) COM ALVOS ≥44PX */}
            <div className="block lg:hidden space-y-3">
              {divergenciasPeriodoStats.logsFiltrados.map((log) => {
                const isSin = Boolean(log.is_sinistro) || log.tipo_avaria === 'sinistro'
                const condutor =
                  log.expand?.usuario?.name || (log.expand?.usuario as any)?.nome || 'Condutor'
                const placa = log.expand?.veiculo?.placa || 'Sem Placa'

                let motivoBadge = log.divergencia_motivo_codigo || 'Divergência de Local'
                if (isSin) {
                  motivoBadge = 'SINISTRO / ACIDENTE'
                }

                return (
                  <div
                    key={`modal-mob-${log.id}`}
                    className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div>
                        <span className="font-mono font-bold text-slate-900 text-sm">{placa}</span>
                        <span className="text-xs text-slate-500 block font-medium">{condutor}</span>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {isSin ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-rose-50 text-rose-800 border-rose-300 font-bold"
                          >
                            Sinistro
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
                          >
                            {log.tipo_registro}
                          </Badge>
                        )}
                        <span className="text-[10px] font-mono text-slate-400">
                          {formatDateTime(log.data_hora || log.created)}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-slate-500 text-[11px]">Motivo:</span>
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            isSin
                              ? 'bg-rose-100 text-rose-800'
                              : log.divergencia_motivo_codigo === 'ESTACIONAMENTO DISTANTE'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {motivoBadge}
                        </span>
                      </div>
                      <p className="text-slate-700 text-xs italic bg-slate-50 p-2 rounded border border-slate-100">
                        {log.divergencia_motivo_outro ||
                          log.justificativa_texto ||
                          log.justificativa_chegada ||
                          log.observacoes_avarias ||
                          log.divergencia_local_informado ||
                          log.localizacao_texto ||
                          log.localizacao ||
                          'Sem observação complementar'}
                      </p>
                    </div>

                    <div className="pt-1 flex items-center gap-2">
                      {isSin && (
                        <Button
                          type="button"
                          onClick={() => handleOpenSinistroProcedure(log)}
                          className={`flex-1 h-11 ${MOBILE_TOUCH_TARGET} bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5`}
                        >
                          <ShieldAlert className="h-4 w-4" /> Ficha Sinistro
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setSelectedDivergenciaDetail(log)}
                        className={`flex-1 h-11 ${MOBILE_TOUCH_TARGET} border-slate-300 text-slate-800 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5`}
                      >
                        <Eye className="h-4 w-4 text-indigo-700" /> Ver Detalhes
                      </Button>
                    </div>
                  </div>
                )
              })}

              {divergenciasPeriodoStats.logsFiltrados.length === 0 && (
                <div className="py-8 text-center text-slate-400 text-xs">
                  Nenhum registro com os filtros selecionados.
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="p-3 bg-slate-50 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDivergenciasModalOpen(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Detalhe Individual da Ocorrência / Sinistro */}
      <Dialog
        open={Boolean(selectedDivergenciaDetail)}
        onOpenChange={(open) => !open && setSelectedDivergenciaDetail(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="h-5 w-5 text-indigo-600" />
              Detalhes da Ocorrência Operacional
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Dados completos de telemetria, condutor e declarações registradas
            </DialogDescription>
          </DialogHeader>

          {selectedDivergenciaDetail && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Viatura:</span>
                  <span className="font-bold font-mono text-slate-900">
                    {selectedDivergenciaDetail.expand?.veiculo?.placa || 'Sem Placa'} —{' '}
                    {selectedDivergenciaDetail.expand?.veiculo?.marca_modelo || ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Condutor:</span>
                  <span className="font-semibold text-slate-800">
                    {selectedDivergenciaDetail.expand?.usuario?.name || 'Não identificado'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Data e Hora:</span>
                  <span className="font-mono text-slate-700">
                    {formatDateTime(
                      selectedDivergenciaDetail.data_hora || selectedDivergenciaDetail.created,
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tipo do Registro:</span>
                  <span className="font-semibold text-slate-800">
                    {selectedDivergenciaDetail.tipo_registro}
                  </span>
                </div>
                {selectedDivergenciaDetail.km !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Hodômetro Informado:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {selectedDivergenciaDetail.km} km
                    </span>
                  </div>
                )}
                {(selectedDivergenciaDetail.divergencia_distancia_metros !== undefined ||
                  selectedDivergenciaDetail.distancia_destino_metros !== undefined ||
                  selectedDivergenciaDetail.distancia_metros_divergencia !== undefined) && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Distância Detectada:</span>
                    <span className="font-mono font-bold text-amber-700">
                      {selectedDivergenciaDetail.divergencia_distancia_metros ??
                        selectedDivergenciaDetail.distancia_destino_metros ??
                        selectedDivergenciaDetail.distancia_metros_divergencia}{' '}
                      metros (&gt;500m tolerância)
                    </span>
                  </div>
                )}
              </div>

              {/* Seção Motivo & Justificativa */}
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1">
                <div className="font-bold text-amber-900 flex items-center justify-between">
                  <span>Motivo Informado:</span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-amber-200 text-amber-900">
                    {selectedDivergenciaDetail.divergencia_motivo_codigo || 'Divergência'}
                  </span>
                </div>
                {(selectedDivergenciaDetail.justificativa_texto ||
                  selectedDivergenciaDetail.justificativa_chegada) && (
                  <p className="text-slate-700 text-xs mt-1 italic border-l-2 border-amber-400 pl-2">
                    "
                    {selectedDivergenciaDetail.justificativa_texto ||
                      selectedDivergenciaDetail.justificativa_chegada}
                    "
                  </p>
                )}
              </div>

              {/* Seção Sinistro (Pessoas e Veículos) */}
              {(selectedDivergenciaDetail.is_sinistro ||
                selectedDivergenciaDetail.tipo_avaria === 'sinistro') && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2">
                  <div className="font-bold text-rose-900 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                    Ocorrência de Sinistro / Acidente com Terceiros
                  </div>

                  {Array.isArray(selectedDivergenciaDetail.avaria_pessoas_envolvidas) &&
                  selectedDivergenciaDetail.avaria_pessoas_envolvidas.length > 0 ? (
                    <div>
                      <span className="text-[11px] font-semibold text-rose-800 block mb-1">
                        Pessoas Envolvidas (
                        {selectedDivergenciaDetail.avaria_pessoas_envolvidas.length}):
                      </span>
                      <div className="space-y-1">
                        {selectedDivergenciaDetail.avaria_pessoas_envolvidas.map((p, idx) => (
                          <div
                            key={idx}
                            className="p-1.5 bg-white rounded border border-rose-100 text-[11px]"
                          >
                            <span className="font-semibold text-slate-800">{p.nome}</span>
                            {p.documento && (
                              <span className="text-slate-500 ml-2">Doc: {p.documento}</span>
                            )}
                            {p.cnh && <span className="text-slate-500 ml-2">CNH: {p.cnh}</span>}
                            {p.telefone && (
                              <span className="text-slate-500 ml-2">Tel: {p.telefone}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {Array.isArray(selectedDivergenciaDetail.avaria_veiculos_envolvidos) &&
                  selectedDivergenciaDetail.avaria_veiculos_envolvidos.length > 0 ? (
                    <div>
                      <span className="text-[11px] font-semibold text-rose-800 block mb-1">
                        Veículos Envolvidos (
                        {selectedDivergenciaDetail.avaria_veiculos_envolvidos.length}):
                      </span>
                      <div className="space-y-1">
                        {selectedDivergenciaDetail.avaria_veiculos_envolvidos.map((v, idx) => (
                          <div
                            key={idx}
                            className="p-1.5 bg-white rounded border border-rose-100 text-[11px] flex justify-between"
                          >
                            <span className="text-slate-800">{v.modelo}</span>
                            <span className="font-bold font-mono text-slate-900">{v.placa}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="pt-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const target = selectedDivergenciaDetail
                        setSelectedDivergenciaDetail(null)
                        handleOpenSinistroProcedure(target)
                      }}
                      className="w-full bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      Abrir Ficha de Procedimentos do Sinistro
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedDivergenciaDetail(null)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ficha de Procedimentos do Sinistro para Gestores */}
      <SinistroProcedureModal
        open={sinistroModalOpen}
        onOpenChange={setSinistroModalOpen}
        usageLog={selectedSinistroLogForProcedure}
        canManage={canManageConserto}
        currentUser={user ? { id: user.id, name: user.name || user.email } : undefined}
        onProcedureUpdated={handleSinistroProcedureUpdated}
      />

      {/* Diálogo de Marcar Conserto Realizado a partir do Dashboard */}
      <Dialog open={consertoModalOpen} onOpenChange={setConsertoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Registrar Conserto de Avaria
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveConsertoFromDrilldown} className="space-y-3 pt-2">
            {selectedAvariaLog && (
              <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-800">
                  Veículo:{' '}
                  <span className="font-mono text-blue-900 font-bold">
                    {selectedAvariaLog.expand?.veiculo?.placa || 'Veículo'}
                  </span>{' '}
                  —{' '}
                  {selectedAvariaLog.expand?.veiculo?.marca_modelo ||
                    (selectedAvariaLog.expand?.veiculo as any)?.modelo ||
                    ''}
                </div>
                <div className="text-[11px] text-slate-500">
                  Data do registro:{' '}
                  {formatDateTime(selectedAvariaLog.data_hora || selectedAvariaLog.created)}
                </div>
                {selectedAvariaLog.observacoes_avarias && (
                  <div className="text-[11px] text-slate-700 italic border-l-2 border-slate-300 pl-2 mt-1">
                    "{selectedAvariaLog.observacoes_avarias}"
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data do Conserto *</Label>
                <Input
                  type="date"
                  value={consertoForm.data}
                  onChange={(e) => setConsertoForm({ ...consertoForm, data: e.target.value })}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Custo do Reparo (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0,00"
                  value={consertoForm.custo}
                  onChange={(e) => setConsertoForm({ ...consertoForm, custo: e.target.value })}
                  className="h-9 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Conserto / Oficina / Peças *
              </Label>
              <textarea
                value={consertoForm.descricao}
                onChange={(e) => setConsertoForm({ ...consertoForm, descricao: e.target.value })}
                placeholder="Ex.: Troca da lanterna traseira direita e funilaria na Oficina AutoMax."
                required
                rows={3}
                className="w-full text-xs p-2 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Oficina / Responsável</Label>
              <Input
                type="text"
                placeholder="Ex.: Oficina AutoMax / Mecânico Carlos"
                value={consertoForm.responsavel}
                onChange={(e) => setConsertoForm({ ...consertoForm, responsavel: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConsertoModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submittingConserto}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                {submittingConserto ? 'Salvando...' : 'Confirmar Conserto'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
