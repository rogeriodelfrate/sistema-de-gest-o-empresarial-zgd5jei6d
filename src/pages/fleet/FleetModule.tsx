import React, { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  VehicleModel,
  VehicleExpenseModel,
  VehicleUsageLogType,
  VehicleType,
  VehicleUsageLogModel,
  VehicleSinistroProcedureModel,
  VEHICLE_TYPE_OPTIONS,
} from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Car,
  Fuel,
  Wrench,
  AlertTriangle,
  Play,
  Navigation,
  CheckCircle2,
  History,
  RotateCcw,
  User,
  Info,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import {
  MOBILE_TOUCH_TARGET,
  MOBILE_INPUT_CLASS,
  MOBILE_CARD_CLASS,
  MobileStickyBottomBar,
} from '@/components/mobile/MobileErgonomics'
import {
  listVehicles,
  listVehicleTimeline,
  getUserActiveVehicleSession,
  calculateVehiclesConsumption,
  getCustoDeslocamentoKm,
  updateCustoDeslocamentoKm,
  resetVehicleOdometer,
  VehicleConsumptionStats,
  ActiveVehicleSession,
  CombinedTimelineItem,
  getVehicleInsuranceStatus,
  calculateFleetCostMetrics,
} from '@/services/vehicleFleetService'
import { EmployeeModel, VehicleOwnershipCategory } from '@/types/erp'
import { sortByNome } from '@/lib/sortUtils'
import { Switch } from '@/components/ui/switch'
import { ShieldCheck, ShieldAlert, Shield, Phone, FileText, Calendar } from 'lucide-react'
import { formatDateTime } from '@/lib/formatters'
import VehicleUsageLogDialog from '@/components/fleet/VehicleUsageLogDialog'
import VehicleRefuelingDialog from '@/components/fleet/VehicleRefuelingDialog'
import VehicleTimelineView from '@/components/fleet/VehicleTimelineView'
import RodizioEntryAlertModal from '@/components/fleet/RodizioEntryAlertModal'
import { SinistroPendenciasCard } from '@/components/fleet/SinistroPendenciasCard'
import { SinistroProcedureModal } from '@/components/fleet/SinistroProcedureModal'
import { RegisterSinistroModal } from '@/components/fleet/RegisterSinistroModal'
import { listSinistroProcedures } from '@/services/sinistroProcedureService'
import { useRodizioMonitor } from '@/hooks/use-rodizio-monitor'
import { registerRodizioCienciaOnLog } from '@/services/rodizioCienciaService'
import { FleetNavigationActions } from '@/components/fleet/FleetNavigationActions'
import { NavigationTarget } from '@/lib/fleetNavigation'
import { KnownLocation, fetchAllKnownLocations } from '@/services/geolocationService'

export default function FleetModule() {
  const {
    user,
    role,
    roles: userRolesList = [],
    isAdmin,
    isGestor,
    isSupervisor,
    isCoordenador,
    hasRole,
    hasPermission,
  } = useAuth()
  const { toast } = useToast()

  // Gestão da Frota: Admin, Gestor, Supervisor, Coordenador (mesmo padrão DpRhPage, EmployeesModule e ServiceOrderForm)
  const isGestao = Boolean(isAdmin || isGestor || isSupervisor || isCoordenador)

  const [searchParams, setSearchParams] = useSearchParams()

  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [expenses, setExpenses] = useState<VehicleExpenseModel[]>([])
  const [timeline, setTimeline] = useState<CombinedTimelineItem[]>([])
  const [usageLogs, setUsageLogs] = useState<VehicleUsageLogModel[]>([])
  const [sinistroProcedures, setSinistroProcedures] = useState<VehicleSinistroProcedureModel[]>([])
  const [selectedSinistroLogForProcedure, setSelectedSinistroLogForProcedure] =
    useState<VehicleUsageLogModel | null>(null)
  const [sinistroModalOpen, setSinistroModalOpen] = useState(false)
  const [registerSinistroModalOpen, setRegisterSinistroModalOpen] = useState(false)
  const [consumptionStats, setConsumptionStats] = useState<Map<string, VehicleConsumptionStats>>(
    new Map(),
  )
  const [activeSession, setActiveSession] = useState<ActiveVehicleSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])

  type FleetTab = 'diario' | 'veiculos' | 'despesas' | 'avarias'

  const isValidTab = (tab: string | null): tab is FleetTab => {
    return tab === 'diario' || tab === 'veiculos' || tab === 'despesas' || tab === 'avarias'
  }

  const { isLoading: authLoading } = useAuth()

  // (a) Inicialize a aba ativa a partir da URL preservando diário, veículos, despesas e avarias
  const [activeTab, setActiveTab] = useState<FleetTab>(() => {
    const tabParam = searchParams.get('tab')
    if (isValidTab(tabParam)) {
      return tabParam
    }
    return 'veiculos'
  })

  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('todos')

  const handleTabChange = (newTab: FleetTab) => {
    setActiveTab(newTab)
    setSearchParams({ tab: newTab }, { replace: true })
  }

  // (b) O guard de permissão SÓ roda depois de a autenticação e os papéis terminarem de hidratar
  // (c) Idempotente: se tabParam já coincide com activeTab, NÃO chamar setSearchParams
  // (d) Bloqueio real mantido para não-gestores, mas SEM apagar a URL com setSearchParams
  const rolesReady = !authLoading && Boolean(role || (user && userRolesList.length > 0) || !user)

  useEffect(() => {
    if (authLoading || !rolesReady) return

    const tabParam = searchParams.get('tab')
    if (isValidTab(tabParam)) {
      if (!isGestao && (tabParam === 'diario' || tabParam === 'avarias')) {
        // Permissão realmente insuficiente confirmada: bloqueia no estado local, sem apagar a URL
        if (activeTab !== 'veiculos') {
          setActiveTab('veiculos')
        }
      } else {
        if (activeTab !== tabParam) {
          setActiveTab(tabParam)
        }
      }
    } else if (!isGestao && (activeTab === 'diario' || activeTab === 'avarias')) {
      setActiveTab('veiculos')
    }
  }, [searchParams, isGestao, authLoading, rolesReady, activeTab])

  // Modais do Diário de Bordo (fluxo do funcionário)
  const [usageDialogOpen, setUsageDialogOpen] = useState(false)
  const [usageDialogType, setUsageDialogType] = useState<VehicleUsageLogType>('Início de Trajeto')
  const [targetVehicleId, setTargetVehicleId] = useState<string>('')

  // ITEM 3: Monitoramento periódico de rodízio SP enquanto houver apontamento de trajeto
  // em curso (Início até Fim de Trajeto, atravessando múltiplas pernas). O hook checa
  // coordenadas a cada ~50s, dispara apenas na transição fora → dentro e degrada
  // silenciosamente sem GPS. Rearma por sessionKey (nova perna = novo sessionKey).
  const rodizioMonitor = useRodizioMonitor({
    enabled: Boolean(activeSession),
    placa: activeSession?.vehicle?.placa,
    sessionKey: activeSession?.originLogId || '',
    logId: activeSession?.originLogId || '',
  })
  const [cienciaMonitorRegistrando, setCienciaMonitorRegistrando] = useState(false)

  const handleConfirmRodizioMonitor = async (logId: string) => {
    if (!logId) return
    setCienciaMonitorRegistrando(true)
    try {
      await registerRodizioCienciaOnLog({ logId, origem: 'monitoramento' })
      toast({
        title: 'Ciência registrada no apontamento',
        description: 'Ciência de rodízio (monitoramento) gravada no trajeto em curso.',
      })
    } catch (err) {
      console.warn('Erro ao registrar ciência de rodízio (monitoramento):', err)
      toast({
        title: 'Não foi possível registrar a ciência',
        description: 'Verifique sua conexão e tente novamente.',
        variant: 'destructive',
      })
      throw err
    } finally {
      setCienciaMonitorRegistrando(false)
    }
  }
  const [employees, setEmployees] = useState<EmployeeModel[]>([])

  // Modal de Abastecimento
  const [refuelDialogOpen, setRefuelDialogOpen] = useState(false)

  // Parâmetro de custo de deslocamento por km (R$/km)
  const [custoDeslocamentoKm, setCustoDeslocamentoKmState] = useState<number>(1.2)
  const [editingCustoKm, setEditingCustoKm] = useState<string>('1,20')
  const [savingCustoKm, setSavingCustoKm] = useState(false)
  const [showConfigCusto, setShowConfigCusto] = useState(false)

  // Dialog de Zerar Odômetro do Veículo
  const [resetOdometerDialogOpen, setResetOdometerDialogOpen] = useState(false)
  const [vehicleToReset, setVehicleToReset] = useState<VehicleModel | null>(null)
  const [resetMotivo, setResetMotivo] = useState('')
  const [submittingResetOdometer, setSubmittingResetOdometer] = useState(false)

  // Dialogs de Cadastro de Veículo e Despesas (gestão)
  const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false)
  const [editingVehicle, setEditingVehicle] = useState<VehicleModel | null>(null)
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false)

  // Permissão de gestão (Admin, Gestor, Supervisor ou permissão explícita no módulo 'frota')
  const canManage =
    isGestao ||
    role === 'Admin' ||
    hasRole('Supervisor') ||
    hasPermission('frota', 'incluir') ||
    hasPermission('frota', 'editar')

  const [vehicleForm, setVehicleForm] = useState({
    placa: '',
    marca_modelo: '',
    tipo: 'Hatch' as VehicleType,
    ano: new Date().getFullYear(),
    combustivel_padrao: 'Flex' as any,
    km_atual: 0,
    status: 'Disponível' as any,
    observacoes: '',
    categoria_propriedade: 'Proprio' as VehicleOwnershipCategory,
    funcionario_vinculado: '',
    tem_seguro: false,
    seguradora: '',
    contato_sinistro: '',
    numero_apolice: '',
    validade_apolice: '',
  })

  const [expenseForm, setExpenseForm] = useState({
    veiculo: '',
    tipo: 'Combustível' as any,
    data: new Date().toISOString().split('T')[0],
    valor: 0,
    km_registro: 0,
    litros: 0,
    descricao: '',
    fornecedor: '',
    motorista_responsavel: '',
    observacoes: '',
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [vRes, eRes, tRes, sRes, statsRes, empRes, locsRes, custoKmVal, uLogsRes, procRes] =
        await Promise.all([
          listVehicles(),
          pb.collection('vehicle_expenses').getFullList<VehicleExpenseModel>({
            sort: '-data',
            expand: 'veiculo',
          }),
          listVehicleTimeline(),
          user?.id ? getUserActiveVehicleSession(user.id) : Promise.resolve(null),
          calculateVehiclesConsumption(),
          pb
            .collection('employees')
            .getFullList<EmployeeModel>({
              filter: 'status != "Demitido" && status != "Desligado"',
              sort: 'nome',
            })
            .catch(() => []),
          fetchAllKnownLocations().catch(() => []),
          getCustoDeslocamentoKm().catch(() => 1.2),
          pb
            .collection('vehicle_usage_logs')
            .getFullList<VehicleUsageLogModel>({
              sort: '-data_hora',
              expand: 'veiculo,usuario',
            })
            .catch(() => [] as VehicleUsageLogModel[]),
          listSinistroProcedures().catch(() => [] as VehicleSinistroProcedureModel[]),
        ])

      setVehicles(vRes)
      setExpenses(eRes)
      setTimeline(tRes)
      setActiveSession(sRes)
      setConsumptionStats(statsRes)
      setKnownLocations(locsRes)
      setCustoDeslocamentoKmState(custoKmVal)
      setEditingCustoKm(custoKmVal.toFixed(2).replace('.', ','))
      setUsageLogs(uLogsRes)
      setSinistroProcedures(procRes)
      // Ordenação alfabética pt-BR (acentos/pontuação corretos) para o seletor de funcionários
      setEmployees(sortByNome(empRes, (e) => e.nome))

      if (vRes.length > 0 && !expenseForm.veiculo) {
        setExpenseForm((prev) => ({ ...prev, veiculo: vRes[0].id }))
      }
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro', description: 'Falha ao carregar frota.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [user?.id])

  // Abertura rápida do formulário de Trajeto para o funcionário
  // (ITEM 2: a chegada NÃO encerra a jornada — após 'Registrar Chegada' o botão Iniciar
  // permanece habilitado para abrir uma NOVA perna/destino no mesmo dia de trabalho.
  // O encerramento continua sendo a ação explícita separada 'Fim de Trajeto'.)
  const handleOpenUsageDialog = (tipo: VehicleUsageLogType, vehicleId?: string) => {
    // Se o usuário já tiver trajeto ativo e tentar Iniciar um veículo DIFERENTE, orienta amigavelmente
    if (
      tipo === 'Início de Trajeto' &&
      activeSession &&
      vehicleId &&
      vehicleId !== activeSession.vehicle.id
    ) {
      toast({
        title: 'Trajeto em andamento',
        description: `Você já está com o veículo ${activeSession.vehicle.placa} em uso. Para registrar novo destino do mesmo veículo, use "Iniciar" (nova perna) ou "Finalizar Trajeto" para encerrar o dia.`,
        variant: 'destructive',
      })
      return
    }

    setUsageDialogType(tipo)
    // Se há sessão ativa e a ação for Chegada, Fim ou Início (retomar perna), o veículo é automaticamente o da sessão
    if (
      activeSession &&
      (tipo === 'Chegada a Destino' || tipo === 'Fim de Trajeto' || tipo === 'Início de Trajeto')
    ) {
      setTargetVehicleId(activeSession.vehicle.id)
    } else {
      setTargetVehicleId(
        vehicleId || (selectedVehicleFilter !== 'todos' ? selectedVehicleFilter : ''),
      )
    }
    setUsageDialogOpen(true)
  }

  // Abertura do formulário de Abastecimento para o funcionário
  const handleOpenRefuelDialog = (vehicleId?: string) => {
    // Se o usuário tiver um trajeto ativo, o veículo vem automaticamente da sessão
    if (activeSession) {
      setTargetVehicleId(activeSession.vehicle.id)
    } else {
      setTargetVehicleId(
        vehicleId || (selectedVehicleFilter !== 'todos' ? selectedVehicleFilter : ''),
      )
    }
    setRefuelDialogOpen(true)
  }

  const handleSaveCustoKmConfig = async () => {
    const parsed = parseFloat(editingCustoKm.replace(',', '.'))
    if (isNaN(parsed) || parsed <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor numérico válido maior que zero (ex.: 1,20).',
        variant: 'destructive',
      })
      return
    }

    setSavingCustoKm(true)
    try {
      const updated = await updateCustoDeslocamentoKm(parsed)
      setCustoDeslocamentoKmState(updated)
      setEditingCustoKm(updated.toFixed(2).replace('.', ','))
      setShowConfigCusto(false)
      toast({
        title: 'Parâmetro salvo!',
        description: `Custo de deslocamento atualizado para ${formatCurrency(updated)}/km.`,
      })
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao atualizar parâmetro de custo.',
        variant: 'destructive',
      })
    } finally {
      setSavingCustoKm(false)
    }
  }

  const handleOpenResetOdometerDialog = (v: VehicleModel) => {
    setVehicleToReset(v)
    setResetMotivo('')
    setResetOdometerDialogOpen(true)
  }

  const handleConfirmResetOdometer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vehicleToReset) return
    if (!resetMotivo.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description:
          'Informe o motivo da zeragem do odômetro (ex.: troca de painel, reinício de ciclo).',
        variant: 'destructive',
      })
      return
    }

    setSubmittingResetOdometer(true)
    try {
      await resetVehicleOdometer({
        veiculoId: vehicleToReset.id,
        motivo: resetMotivo,
        usuarioNome: user?.name || user?.email || 'Gestor',
      })
      toast({
        title: 'Odômetro zerado com sucesso!',
        description: `O odômetro de ${vehicleToReset.placa} agora é 0 km. O histórico foi preservado na base.`,
      })
      setResetOdometerDialogOpen(false)
      setVehicleToReset(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao zerar odômetro',
        description: err?.message || 'Falha ao executar a zeragem do veículo.',
        variant: 'destructive',
      })
    } finally {
      setSubmittingResetOdometer(false)
    }
  }

  const handleOpenVehicleDialog = (v?: VehicleModel) => {
    if (v) {
      setEditingVehicle(v)
      setVehicleForm({
        placa: v.placa,
        marca_modelo: v.marca_modelo,
        tipo: (v.tipo as VehicleType) || 'Hatch',
        ano: v.ano || 2022,
        combustivel_padrao: v.combustivel_padrao || 'Flex',
        km_atual: v.km_atual || 0,
        status: v.status || 'Disponível',
        observacoes: v.observacoes || '',
        categoria_propriedade: v.categoria_propriedade || 'Proprio',
        funcionario_vinculado: v.funcionario_vinculado || '',
        tem_seguro: v.categoria_propriedade === 'Particular' ? false : Boolean(v.tem_seguro),
        seguradora: v.seguradora || '',
        contato_sinistro: v.contato_sinistro || '',
        numero_apolice: v.numero_apolice || '',
        validade_apolice: v.validade_apolice ? v.validade_apolice.split('T')[0] : '',
      })
    } else {
      setEditingVehicle(null)
      setVehicleForm({
        placa: '',
        marca_modelo: '',
        tipo: 'Hatch',
        ano: new Date().getFullYear(),
        combustivel_padrao: 'Flex',
        km_atual: 0,
        status: 'Disponível',
        observacoes: '',
        categoria_propriedade: 'Proprio',
        funcionario_vinculado: '',
        tem_seguro: false,
        seguradora: '',
        contato_sinistro: '',
        numero_apolice: '',
        validade_apolice: '',
      })
    }
    setVehicleDialogOpen(true)
  }

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vehicleForm.placa.trim() || !vehicleForm.marca_modelo.trim()) {
      toast({
        title: 'Atenção',
        description: 'Placa e Modelo são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload: any = {
        ...vehicleForm,
        // Se for Particular, seguro não é controlado
        tem_seguro:
          vehicleForm.categoria_propriedade === 'Particular' ? false : vehicleForm.tem_seguro,
        seguradora:
          vehicleForm.categoria_propriedade === 'Particular' ? '' : vehicleForm.seguradora,
        numero_apolice:
          vehicleForm.categoria_propriedade === 'Particular' ? '' : vehicleForm.numero_apolice,
        contato_sinistro:
          vehicleForm.categoria_propriedade === 'Particular' ? '' : vehicleForm.contato_sinistro,
        validade_apolice:
          vehicleForm.categoria_propriedade === 'Particular'
            ? ''
            : vehicleForm.validade_apolice || null,
        funcionario_vinculado: vehicleForm.funcionario_vinculado || null,
      }

      if (editingVehicle) {
        await pb.collection('vehicles').update(editingVehicle.id, payload)
        toast({ title: 'Veículo atualizado!' })
      } else {
        await pb.collection('vehicles').create(payload)
        toast({ title: 'Veículo cadastrado na frota!' })
      }
      setVehicleDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!expenseForm.veiculo || expenseForm.valor <= 0 || !expenseForm.descricao.trim()) {
      toast({
        title: 'Atenção',
        description: 'Veículo, descrição e valor são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      await pb.collection('vehicle_expenses').create(expenseForm)
      if (expenseForm.km_registro > 0) {
        const currentV = vehicles.find((v) => v.id === expenseForm.veiculo)
        if (currentV && expenseForm.km_registro > (currentV.km_atual || 0)) {
          await pb.collection('vehicles').update(currentV.id, {
            km_atual: expenseForm.km_registro,
          })
        }
      }
      toast({ title: 'Gasto registrado com sucesso!' })
      setExpenseDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar gasto', description: err?.message, variant: 'destructive' })
    }
  }

  const fleetCostSummary = calculateFleetCostMetrics(expenses, timeline)
  const totalGastos = fleetCostSummary.totalGastosDiretos
  const gastosCombustivel = fleetCostSummary.gastosCombustivel
  const custoDeslocamentoProjetos = fleetCostSummary.custoDeslocamentoProjetos
  const custoDeslocamentoOperacional = fleetCostSummary.custoDeslocamentoOperacional
  const totalKmSegmentos = fleetCostSummary.totalKmSegmentos

  return (
    <div className="space-y-4 sm:space-y-5 max-w-7xl w-full min-w-0 max-w-full overflow-x-hidden mx-auto pb-24 lg:pb-16">
      {/* Painel Retrátil de Configurações de Custos de Frota (mesmo padrão do painel de custos do formulário de obras) */}
      {canManage && showConfigCusto && (
        <Card className="border-teal-200 bg-teal-50/70 shadow-xs animate-in fade-in duration-200">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-teal-200/80">
              <span className="font-bold text-teal-900 text-xs flex items-center gap-1.5">
                <Fuel className="h-4 w-4 text-teal-700" />
                Parâmetro Global de Custo de Deslocamento da Frota
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditingCustoKm('1,20')}
                className="h-6 text-[10px] text-teal-800 hover:text-teal-950 gap-1"
              >
                <RotateCcw className="h-3 w-3" /> Restaurar Padrão (R$ 1,20/km)
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-teal-950">
                  Custo por Quilômetro Rodado (R$ / km)
                </Label>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-teal-800">R$</span>
                  <Input
                    type="text"
                    value={editingCustoKm}
                    onChange={(e) => setEditingCustoKm(e.target.value)}
                    placeholder="1,20"
                    className="h-8 text-xs font-mono font-bold bg-white"
                  />
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">/ km</span>
                </div>
                <span className="text-[10px] text-teal-800 leading-tight block">
                  Substitui cálculo derivado de abastecimentos. Custo = km_rodado × custo_por_km.
                </span>
              </div>

              <div className="text-xs text-slate-600 bg-white/70 p-2.5 rounded border border-teal-200">
                <span className="font-semibold text-slate-700 block">Impacto automático:</span>
                Diário de bordo, alocação de custos em projetos (OS) e despesas operacionais da
                frota.
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  onClick={handleSaveCustoKmConfig}
                  disabled={savingCustoKm}
                  className="h-8 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold w-full"
                >
                  {savingCustoKm ? 'Salvando...' : 'Salvar Parâmetro'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowConfigCusto(false)}
                  className="h-8 text-xs border-slate-300"
                >
                  Fechar
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Top Header: No celular textos legíveis ≥16px e botões ergonômicos 48px; desktop 100% intocado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full min-w-0">
        <div className="w-full min-w-0">
          <h2 className="text-2xl lg:text-xl font-black lg:font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Car className="h-7 w-7 lg:h-6 lg:w-6 text-blue-900 shrink-0" />
            <span className="truncate">Diário de Bordo & Controle de Frota</span>
          </h2>
          <p className="text-base lg:text-xs text-slate-600 lg:text-slate-500 font-medium lg:font-normal mt-0.5 break-words">
            Registro de uso por funcionário, conferência de km inicial/final, relato de avarias com
            fotos e comprovantes de abastecimento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          <Button
            size="sm"
            variant="outline"
            onClick={loadData}
            className="text-base lg:text-xs min-h-[48px] lg:min-h-0 h-12 lg:h-9 px-3 sm:px-4 border-slate-300 font-semibold flex-1 sm:flex-none min-w-0"
            title="Atualizar dados"
          >
            <RotateCcw className="h-4 w-4 lg:h-3.5 lg:w-3.5 mr-1.5 shrink-0" />
            <span className="truncate">Atualizar</span>
          </Button>

          {canManage && (
            <>
              <Button
                size="sm"
                variant={showConfigCusto ? 'default' : 'outline'}
                onClick={() => setShowConfigCusto(!showConfigCusto)}
                className={`text-base lg:text-xs min-h-[48px] lg:min-h-0 h-12 lg:h-9 px-3 sm:px-4 border-slate-300 font-semibold flex-1 sm:flex-none min-w-0 ${
                  showConfigCusto ? 'bg-teal-700 hover:bg-teal-800 text-white' : 'hover:bg-slate-50'
                }`}
                title="Configurar Custo de Deslocamento R$/km"
              >
                <Fuel className="mr-1.5 h-4 w-4 lg:h-3.5 lg:w-3.5 text-teal-700 fill-teal-100 shrink-0" />{' '}
                <span className="truncate">
                  Custo R$/Km ({formatCurrency(custoDeslocamentoKm)}/km)
                </span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setExpenseDialogOpen(true)}
                className="text-base lg:text-xs min-h-[48px] lg:min-h-0 h-12 lg:h-9 px-3 sm:px-4 border-slate-300 hover:bg-slate-50 font-semibold flex-1 sm:flex-none min-w-0"
              >
                <Wrench className="mr-1.5 h-4 w-4 lg:h-3.5 lg:w-3.5 text-blue-900 shrink-0" />{' '}
                <span className="truncate">Manutenção / Outro</span>
              </Button>
              <Button
                size="sm"
                onClick={() => handleOpenVehicleDialog()}
                className="bg-slate-900 hover:bg-slate-950 text-white font-semibold text-base lg:text-xs min-h-[48px] lg:min-h-0 h-12 lg:h-9 px-3 sm:px-4 flex-1 sm:flex-none min-w-0"
              >
                <Plus className="mr-1.5 h-4 w-4 lg:h-3.5 lg:w-3.5 shrink-0" />
                <span className="truncate">Novo Veículo</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* CARD DE SESSÃO ATIVA / TRAJETO EM ANDAMENTO (QUANDO HOUVER SESSÃO DO USUÁRIO ATUAL)
          Ergonomia mobile rigorosa: fontes ≥16px, botões 50-56px com alto contraste.
          No mobile, este é o único centro de comando do trajeto — sem redundância! */}
      {activeSession && (
        <Card className="border-emerald-500/40 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 text-white shadow-xl overflow-hidden animate-in fade-in rounded-2xl w-full min-w-0">
          <CardContent className="p-4 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/30 pb-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 shrink-0">
                  <Car className="h-8 w-8 lg:h-7 lg:w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm lg:text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Trajeto em Andamento • Em Uso
                    </span>
                    <span className="relative flex h-3 w-3 lg:h-2.5 lg:w-2.5 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 lg:h-2.5 lg:w-2.5 bg-emerald-500"></span>
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 mt-0.5 flex-wrap min-w-0">
                    <span className="font-mono text-emerald-200 shrink-0">
                      {activeSession.vehicle.placa}
                    </span>
                    <span className="text-base sm:text-base font-semibold text-slate-100 truncate min-w-0">
                      — {activeSession.vehicle.marca_modelo}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <Badge className="bg-emerald-500/25 text-emerald-200 border-emerald-400/50 text-sm lg:text-xs py-1.5 px-3 font-semibold truncate max-w-full">
                  Atrelado a você até finalização
                </Badge>
              </div>
            </div>

            {/* Métricas da Sessão: Km Inicial, Km Atual e Horário de Início (Fontes ≥16px, legíveis sem zoom no sol) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-0.5 w-full min-w-0">
              <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between sm:block gap-2 min-w-0">
                <span className="text-sm lg:text-xs text-slate-200 font-semibold block shrink-0">
                  Km de Partida
                </span>
                <span className="font-mono font-black text-xl sm:text-xl text-white truncate text-right sm:text-left">
                  {activeSession.initialKm.toLocaleString('pt-BR')} km
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between sm:block gap-2 min-w-0">
                <span className="text-sm lg:text-xs text-slate-200 font-semibold block shrink-0">
                  Km Atual do Veículo
                </span>
                <span className="font-mono font-black text-xl sm:text-xl text-emerald-300 truncate text-right sm:text-left">
                  {activeSession.currentKm.toLocaleString('pt-BR')} km
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between sm:block gap-2 min-w-0">
                <span className="text-sm lg:text-xs text-slate-200 font-semibold block shrink-0">
                  Horário de Início
                </span>
                <span
                  className="font-semibold text-base sm:text-base text-slate-100 truncate text-right sm:text-left min-w-0"
                  title={
                    activeSession.startedAt
                      ? formatDateTime(activeSession.startedAt)
                      : 'Em andamento'
                  }
                >
                  {activeSession.startedAt
                    ? formatDateTime(activeSession.startedAt)
                    : 'Em andamento'}
                </span>
              </div>
            </div>

            {/* Ações Rápidas da Sessão Ativa: No mobile com botões 52-56px com alto contraste */}
            {(() => {
              const isChegadaLast = activeSession.lastLogType === 'Chegada a Destino'
              return (
                <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full min-w-0">
                  <Button
                    type="button"
                    disabled={isChegadaLast}
                    onClick={() =>
                      handleOpenUsageDialog('Chegada a Destino', activeSession.vehicle.id)
                    }
                    className={`min-h-[54px] lg:min-h-[50px] w-full sm:flex-1 min-w-0 font-bold text-base shadow-md rounded-xl ${
                      !isChegadaLast
                        ? 'bg-amber-600 hover:bg-amber-500 text-white active:scale-95 transition-transform'
                        : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <Navigation className="h-5 w-5 mr-2 shrink-0" />
                    <span className="truncate">Registrar Chegada</span>
                  </Button>
                  <Button
                    type="button"
                    disabled={!isChegadaLast}
                    onClick={() =>
                      handleOpenUsageDialog('Início de Trajeto', activeSession.vehicle.id)
                    }
                    className={`min-h-[54px] lg:min-h-[50px] w-full sm:flex-1 min-w-0 font-bold text-base shadow-md rounded-xl ${
                      isChegadaLast
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-2 ring-indigo-300 animate-pulse active:scale-95 transition-transform'
                        : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <Play className="h-5 w-5 mr-2 fill-current shrink-0" />
                    <span className="truncate">Retomar Trajeto</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleOpenRefuelDialog(activeSession.vehicle.id)}
                    className="min-h-[54px] lg:min-h-[50px] w-full sm:w-auto min-w-0 bg-gradient-to-r from-orange-600 to-amber-700 hover:from-orange-500 hover:to-amber-600 text-white font-bold text-base shadow-md px-5 rounded-xl active:scale-95 transition-transform"
                  >
                    <Fuel className="h-5 w-5 mr-2 shrink-0" />
                    <span className="truncate">Abastecer</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={() =>
                      handleOpenUsageDialog('Fim de Trajeto', activeSession.vehicle.id)
                    }
                    className="min-h-[54px] lg:min-h-[50px] w-full sm:flex-1 min-w-0 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base shadow-md rounded-xl active:scale-95 transition-transform"
                  >
                    <CheckCircle2 className="h-5 w-5 mr-2 shrink-0" />
                    <span className="truncate">Finalizar Trajeto</span>
                  </Button>
                </div>
              )
            })()}

            {/* Navegação GPS empilhada abaixo das ações principais para caber no topo e rolar para detalhes */}
            {(() => {
              const vehicleUsageLogs = timeline.filter(
                (item) => item.source === 'usage' && item.veiculoId === activeSession.vehicle.id,
              )

              const lastOriginLog = activeSession.originLogId
                ? vehicleUsageLogs.find((item) => item.id === activeSession.originLogId)
                : undefined

              const latestStartLog = vehicleUsageLogs.find(
                (item) => item.tipo_registro === 'Início de Trajeto',
              )

              const latestLog = vehicleUsageLogs[0]

              const targetLog =
                latestStartLog &&
                (!latestLog ||
                  latestLog.id === latestStartLog.id ||
                  latestLog.tipo_registro === 'Início de Trajeto')
                  ? latestStartLog
                  : latestLog || lastOriginLog

              if (!targetLog) return null

              const matchedLocation = targetLog.destino_conhecido_id
                ? knownLocations.find((l) => l.id === targetLog.destino_conhecido_id)
                : undefined

              const latitude =
                matchedLocation?.latitude ??
                (targetLog.latitude != null && !isNaN(targetLog.latitude)
                  ? targetLog.latitude
                  : null)

              const longitude =
                matchedLocation?.longitude ??
                (targetLog.longitude != null && !isNaN(targetLog.longitude)
                  ? targetLog.longitude
                  : null)

              const addressText =
                matchedLocation?.enderecoTexto ||
                targetLog.destino_texto ||
                targetLog.localizacao_texto ||
                targetLog.destino ||
                undefined

              const title =
                matchedLocation?.label ||
                matchedLocation?.nome ||
                targetLog.destino ||
                targetLog.destino_texto ||
                undefined

              const navTarget: NavigationTarget = {
                latitude,
                longitude,
                addressText,
                title,
              }

              if (!navTarget.latitude && !navTarget.longitude && !navTarget.addressText) {
                return null
              }

              return (
                <div className="pt-2 border-t border-emerald-500/20 w-full min-w-0">
                  <FleetNavigationActions
                    target={navTarget}
                    variant="card"
                    customTitle="Navegação da perna em curso"
                    showAppOpenNotice={true}
                    className="w-full min-w-0"
                  />
                </div>
              )
            })()}

            {/* Nota orientadora com contraste e tamanho legíveis (≥16px no mobile) */}
            <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-100 flex items-start gap-2.5">
              <Info className="h-5 w-5 shrink-0 text-emerald-300 mt-0.5" />
              <p className="text-base lg:text-xs leading-relaxed">
                Registrar uma chegada <strong className="text-white">não encerra</strong> o trajeto:
                use "Retomar Trajeto" para ir a outro destino. O encerramento definitivo do dia é
                "Finalizar Trajeto".
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* PAINEL DE AÇÕES DO CONDUTOR:
          - DESKTOP (≥1024px): 100% INTACTO como antes (4 botões em grid).
          - MOBILE (<1024px):
              * SE HOUVER SESSÃO ATIVA: Ocultado no celular para ELIMINAR a redundância reportada pelo usuário!
                (O cartão verde acima já tem as 4 ações com feedback direto e a barra inferior tem o atalho).
              * SE NÃO HOUVER SESSÃO ATIVA: Exibe painel simplificado e focado com botão grande de "Iniciar Trajeto"
                e "Abastecer", com texto base ≥16px e alvos ≥56px. */}
      {/* 1. VISÃO DESKTOP (≥1024px) — 100% INTACTA */}
      <Card className="hidden lg:block border-blue-900/30 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white shadow-md overflow-hidden rounded-2xl">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-teal-300 block">
                Operação em Campo • Diário de Bordo
              </span>
              <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 mt-0.5">
                Controle Rápido do Condutor
              </h3>
              <p className="text-sm text-blue-100/90 mt-1">
                Olá, <strong>{user?.name || user?.email}</strong>. Toque na ação desejada:
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-teal-500/20 text-teal-300 border-teal-500/40 text-xs sm:text-sm py-1 px-3">
                {vehicles.filter((v) => v.status === 'Disponível').length} Veículos Disponíveis
              </Badge>
            </div>
          </div>

          {/* 4 Botões Principais de Ação Desktop */}
          {(() => {
            const hasSession = Boolean(activeSession)
            const isChegadaLast = activeSession?.lastLogType === 'Chegada a Destino'

            const canIniciarTrajeto = !hasSession
            const canRegistrarChegada = hasSession && !isChegadaLast
            const canRetomarTrajeto = hasSession && isChegadaLast
            const canFinalizarTrajeto = hasSession

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {!hasSession ? (
                  <Button
                    type="button"
                    disabled={!canIniciarTrajeto}
                    onClick={() => handleOpenUsageDialog('Início de Trajeto')}
                    className={`min-h-[56px] py-3.5 px-4 font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center transition-transform active:scale-95 ${
                      canIniciarTrajeto
                        ? 'bg-blue-600 hover:bg-blue-500 text-white ring-2 ring-white/20'
                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                    }`}
                  >
                    <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                      <Play className="h-5 w-5 fill-white" />
                    </div>
                    <div className="text-left">
                      <div className="text-base font-bold leading-tight">Iniciar Trajeto</div>
                      <div className="text-xs text-blue-100 font-normal">Km inicial + destino</div>
                    </div>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={!canRetomarTrajeto}
                    onClick={() =>
                      handleOpenUsageDialog('Início de Trajeto', activeSession.vehicle.id)
                    }
                    className={`min-h-[56px] py-3.5 px-4 font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center transition-transform active:scale-95 ${
                      canRetomarTrajeto
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-2 ring-white/20 animate-pulse'
                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                    }`}
                  >
                    <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                      <Play className="h-5 w-5 fill-white" />
                    </div>
                    <div className="text-left">
                      <div className="text-base font-bold leading-tight">Retomar Trajeto</div>
                      <div className="text-xs text-indigo-100 font-normal">
                        {canRetomarTrajeto ? 'Nova perna / destino' : 'Aguardando chegada'}
                      </div>
                    </div>
                  </Button>
                )}

                <Button
                  type="button"
                  disabled={!canRegistrarChegada}
                  onClick={() => handleOpenUsageDialog('Chegada a Destino')}
                  className={`min-h-[56px] py-3.5 px-4 font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center transition-transform active:scale-95 ${
                    canRegistrarChegada
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                  }`}
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                    <Navigation className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-base font-bold leading-tight">Registrar Chegada</div>
                    <div className="text-xs text-amber-100 font-normal">
                      {canRegistrarChegada
                        ? `Destino (${activeSession?.vehicle.placa})`
                        : !hasSession
                          ? 'Inicie o trajeto 1º'
                          : 'Chegada já marcada'}
                    </div>
                  </div>
                </Button>

                <Button
                  type="button"
                  disabled={!canFinalizarTrajeto}
                  onClick={() => handleOpenUsageDialog('Fim de Trajeto')}
                  className={`min-h-[56px] py-3.5 px-4 font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center transition-transform active:scale-95 ${
                    canFinalizarTrajeto
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                  }`}
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-base font-bold leading-tight">Finalizar Trajeto</div>
                    <div className="text-xs text-emerald-100 font-normal">
                      {canFinalizarTrajeto
                        ? `Liberar ${activeSession?.vehicle.placa}`
                        : 'Sem trajeto ativo'}
                    </div>
                  </div>
                </Button>

                <Button
                  type="button"
                  onClick={() => handleOpenRefuelDialog()}
                  className="min-h-[56px] py-3.5 px-4 bg-gradient-to-r from-orange-600 to-amber-700 hover:from-orange-500 hover:to-amber-600 text-white font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center transition-transform active:scale-95"
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                    <Fuel className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-base font-bold leading-tight">Abastecer</div>
                    <div className="text-xs text-orange-100 font-normal">
                      {activeSession
                        ? `Direto p/ ${activeSession.vehicle.placa}`
                        : 'Km, R$, L e foto'}
                    </div>
                  </div>
                </Button>
              </div>
            )
          })()}
        </CardContent>
      </Card>

      {/* 2. VISÃO MOBILE (<1024px) QUANDO NÃO HÁ SESSÃO ATIVA:
          Foco limpo, fontes ≥16px, botões grandes e sem poluição visual.
          (Se houver sessão ativa, este card NÃO é renderizado no celular para eliminar a redundância) */}
      {!activeSession && (
        <Card className="block lg:hidden border-blue-900/40 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white shadow-xl overflow-hidden rounded-2xl">
          <CardContent className="p-4 space-y-4">
            <div className="border-b border-white/10 pb-3">
              <span className="text-sm font-bold uppercase tracking-wider text-teal-300 block">
                Operação em Campo • Diário de Bordo
              </span>
              <h3 className="text-xl font-black text-white mt-1">Controle Rápido do Condutor</h3>
              <p className="text-base text-blue-100 font-medium mt-1">
                Olá, <strong>{user?.name || user?.email}</strong>.
              </p>
              <div className="mt-2">
                <Badge className="bg-teal-500/25 text-teal-200 border-teal-400/50 text-sm py-1 px-3 font-semibold">
                  {vehicles.filter((v) => v.status === 'Disponível').length} Veículos Disponíveis
                </Badge>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <Button
                type="button"
                onClick={() => handleOpenUsageDialog('Início de Trajeto')}
                className="w-full min-h-[58px] py-4 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center justify-center gap-3 shadow-lg rounded-xl text-center active:scale-95 transition-transform"
              >
                <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                  <Play className="h-6 w-6 fill-white" />
                </div>
                <div className="text-left">
                  <div className="text-lg font-bold leading-tight">Iniciar Novo Trajeto</div>
                  <div className="text-sm text-blue-100 font-normal">
                    Selecionar veículo, km e destino
                  </div>
                </div>
              </Button>

              <Button
                type="button"
                onClick={() => handleOpenRefuelDialog()}
                className="w-full min-h-[54px] py-3.5 px-4 bg-gradient-to-r from-orange-600 to-amber-700 hover:from-orange-500 hover:to-amber-600 text-white font-bold flex items-center justify-center gap-3 shadow-md rounded-xl text-center active:scale-95 transition-transform"
              >
                <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                  <Fuel className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <div className="text-base font-bold leading-tight">Registrar Abastecimento</div>
                  <div className="text-sm text-orange-100 font-normal">
                    Km, valor, litros e foto
                  </div>
                </div>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards Rápidos: No celular com fontes ≥16px e números grandes com excelente contraste */}
      {isGestao ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Frota Ativa
                </div>
                <div className="text-2xl lg:text-xl font-black text-slate-900 mt-0.5">
                  {vehicles.length} veículos
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  {timeline.length} logs registrados
                </div>
              </div>
              <Car className="h-8 w-8 lg:h-7 lg:w-7 text-blue-900/40" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Custo Desloc. Projetos
                </div>
                <div className="text-xl lg:text-lg font-black text-indigo-900 mt-0.5">
                  {formatCurrency(custoDeslocamentoProjetos)}
                </div>
                <div className="text-sm lg:text-[10px] text-indigo-800 lg:text-indigo-700 mt-1 font-semibold">
                  Alocado em projetos OS
                </div>
              </div>
              <History className="h-8 w-8 lg:h-7 lg:w-7 text-indigo-600/40" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Deslocamento Operac.
                </div>
                <div className="text-xl lg:text-lg font-black text-amber-950 lg:text-amber-900 mt-0.5">
                  {formatCurrency(custoDeslocamentoOperacional)}
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  {totalKmSegmentos} km apontados
                </div>
              </div>
              <Fuel className="h-8 w-8 lg:h-7 lg:w-7 text-amber-600/40" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Combustível Total
                </div>
                <div className="text-xl lg:text-lg font-black text-slate-900 mt-0.5">
                  {formatCurrency(gastosCombustivel)}
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  Geral: {formatCurrency(totalGastos)}
                </div>
              </div>
              <Wrench className="h-8 w-8 lg:h-7 lg:w-7 text-slate-600/40" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Frota Cadastrada
                </div>
                <div className="text-2xl lg:text-xl font-black text-slate-900 mt-0.5">
                  {vehicles.length} veículos
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  Veículos RD
                </div>
              </div>
              <Car className="h-8 w-8 lg:h-7 lg:w-7 text-blue-900/40" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Disponíveis p/ Uso
                </div>
                <div className="text-2xl lg:text-xl font-black text-emerald-700 mt-0.5">
                  {vehicles.filter((v) => v.status === 'Disponível').length} livres
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  Prontos p/ rota
                </div>
              </div>
              <CheckCircle2 className="h-8 w-8 lg:h-7 lg:w-7 text-emerald-600/40" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm col-span-2 md:col-span-1">
            <CardContent className="p-4 sm:p-3.5 flex items-center justify-between">
              <div>
                <div className="text-sm lg:text-[11px] font-semibold text-slate-700 lg:text-slate-500">
                  Em Uso / Campo
                </div>
                <div className="text-2xl lg:text-xl font-black text-blue-900 mt-0.5">
                  {vehicles.filter((v) => v.status === 'Em Uso').length} em rota
                </div>
                <div className="text-sm lg:text-[10px] text-slate-600 lg:text-slate-500 mt-1 font-medium">
                  {activeSession ? 'Você está em trajeto' : 'Nenhum trajeto seu ativo'}
                </div>
              </div>
              <Navigation className="h-8 w-8 lg:h-7 lg:w-7 text-blue-600/40" />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Abas de Navegação: No mobile altura ≥48px e texto ≥16px */}
      <Tabs
        value={activeTab}
        onValueChange={(val: any) => handleTabChange(val as FleetTab)}
        className="w-full space-y-4 pt-1"
      >
        <TabsList className="bg-slate-200/80 p-1.5 w-full sm:w-auto flex flex-wrap h-auto min-h-[52px] lg:min-h-[48px] rounded-xl gap-1">
          {/* Somente a Gestão tem acesso ao Diário de Bordo / Histórico completo */}
          {isGestao && (
            <TabsTrigger
              value="diario"
              className="text-base lg:text-xs flex-1 sm:flex-none min-h-[46px] lg:min-h-[42px] font-bold lg:font-semibold data-[state=active]:bg-white rounded-lg transition-all"
            >
              <History className="h-5 w-5 lg:h-4 lg:w-4 mr-2" /> Diário de Bordo ({timeline.length})
            </TabsTrigger>
          )}
          <TabsTrigger
            value="veiculos"
            className="text-base lg:text-xs flex-1 sm:flex-none min-h-[46px] lg:min-h-[42px] font-bold lg:font-semibold data-[state=active]:bg-white rounded-lg transition-all"
          >
            <Car className="h-5 w-5 lg:h-4 lg:w-4 mr-2" /> Veículos ({vehicles.length})
          </TabsTrigger>
          <TabsTrigger
            value="despesas"
            className="text-base lg:text-xs flex-1 sm:flex-none min-h-[46px] lg:min-h-[42px] font-bold lg:font-semibold data-[state=active]:bg-white rounded-lg transition-all"
          >
            <Fuel className="h-5 w-5 lg:h-4 lg:w-4 mr-2" /> Gastos ({expenses.length})
          </TabsTrigger>
          {isGestao && (
            <TabsTrigger
              value="avarias"
              className="text-base lg:text-xs flex-1 sm:flex-none min-h-[46px] lg:min-h-[42px] font-bold lg:font-semibold data-[state=active]:bg-white rounded-lg transition-all text-rose-900"
            >
              <ShieldAlert className="h-5 w-5 lg:h-4 lg:w-4 mr-2 text-rose-600" /> Avarias &amp;
              Sinistros
            </TabsTrigger>
          )}
        </TabsList>

        {/* TAB 1: DIÁRIO DE BORDO & HISTÓRICO DE USO (RESTRITO À GESTÃO) */}
        {isGestao && (
          <TabsContent value="diario">
            <VehicleTimelineView
              timeline={timeline}
              vehicles={vehicles}
              selectedVehicleId={selectedVehicleFilter}
              onSelectVehicleId={setSelectedVehicleFilter}
              onRefresh={loadData}
              canManage={canManage}
              currentUserId={user?.id}
            />
          </TabsContent>
        )}

        {/* TAB 2: VEÍCULOS */}
        <TabsContent value="veiculos" className="pt-1">
          {/* VISÃO DESKTOP (≥1024px): 100% IDÊNTICA, PIXEL A PIXEL */}
          <div className="hidden lg:block">
            <Card className="border-slate-200 shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Placa</th>
                        <th className="px-4 py-3">Marca / Modelo</th>
                        <th className="px-4 py-3">Tipo</th>
                        <th className="px-4 py-3">Seguro / Apólice</th>
                        <th className="px-4 py-3 text-right">Km Atual</th>
                        <th className="px-4 py-3 text-center">Combustível</th>
                        <th className="px-4 py-3 text-center">Média Consumo</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações Rápidas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vehicles.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono font-bold text-blue-900">{v.placa}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {v.marca_modelo} ({v.ano})
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant="outline"
                              className={`font-medium ${
                                v.tipo === 'Hatch'
                                  ? 'bg-sky-50 text-sky-800 border-sky-300'
                                  : v.tipo === 'Sedan'
                                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                                    : v.tipo === 'SUV'
                                      ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
                                      : v.tipo === 'Mini Furgão'
                                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                                        : v.tipo === 'Furgão'
                                          ? 'bg-orange-50 text-orange-800 border-orange-300'
                                          : v.tipo === 'Van'
                                            ? 'bg-purple-50 text-purple-800 border-purple-300'
                                            : v.tipo?.includes('Pickup')
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                              : v.tipo === 'Caminhão' || v.tipo === 'VUC'
                                                ? 'bg-stone-100 text-stone-800 border-stone-300'
                                                : v.tipo === 'Moto'
                                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                                  : 'border-slate-300 text-slate-700 bg-slate-50'
                              }`}
                            >
                              {v.tipo || 'Hatch'}
                            </Badge>
                          </td>
                          {/* Seguro / Apólice */}
                          <td className="px-4 py-3">
                            {(() => {
                              const ins = getVehicleInsuranceStatus(v)
                              if (!ins.hasInsurance) {
                                return (
                                  <Badge
                                    variant="outline"
                                    className="border-slate-200 text-slate-400 bg-slate-50 font-normal text-[11px]"
                                  >
                                    Sem Seguro
                                  </Badge>
                                )
                              }

                              return (
                                <div className="space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {ins.isVencido ? (
                                      <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-bold px-1.5 py-0.2 flex items-center gap-1">
                                        <ShieldAlert className="h-3 w-3 text-rose-600" />
                                        {ins.statusMessage}
                                      </Badge>
                                    ) : ins.isAlerta30Dias ? (
                                      <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] font-bold px-1.5 py-0.2 flex items-center gap-1">
                                        <ShieldAlert className="h-3 w-3 text-amber-600" />
                                        {ins.statusMessage}
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-medium px-1.5 py-0.2 flex items-center gap-1">
                                        <ShieldCheck className="h-3 w-3 text-emerald-600" />
                                        Ativo
                                      </Badge>
                                    )}
                                    <span className="font-semibold text-slate-900 text-xs">
                                      {ins.seguradora || 'Seguradora'}
                                    </span>
                                  </div>

                                  <div className="text-[11px] text-slate-500 space-y-0.5 font-mono">
                                    {ins.numeroApolice && (
                                      <div
                                        className="truncate max-w-[190px]"
                                        title={`Apólice: ${ins.numeroApolice}`}
                                      >
                                        Apólice:{' '}
                                        <span className="font-semibold text-slate-700">
                                          {ins.numeroApolice}
                                        </span>
                                      </div>
                                    )}
                                    {ins.validadeStr && (
                                      <div className="text-[10px] text-slate-500">
                                        Validade:{' '}
                                        <span className="font-medium text-slate-700">
                                          {formatDate(ins.validadeStr)}
                                        </span>
                                      </div>
                                    )}
                                    {ins.contatoSinistro && (
                                      <div
                                        className="text-[10px] text-blue-900 flex items-center gap-1 truncate max-w-[190px]"
                                        title={`Sinistro: ${ins.contatoSinistro}`}
                                      >
                                        <Phone className="h-2.5 w-2.5 shrink-0" />
                                        <span>{ins.contatoSinistro}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )
                            })()}
                          </td>

                          <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                            <div>
                              {v.km_atual ? `${v.km_atual.toLocaleString('pt-BR')} km` : '0 km'}
                            </div>
                            {Boolean(v.km_base_odometro && v.km_base_odometro > 0) && (
                              <div className="text-[10px] text-slate-400 font-normal">
                                Base: {v.km_base_odometro.toLocaleString('pt-BR')} km
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center text-slate-600">
                            {v.combustivel_padrao}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {(() => {
                              const stat = consumptionStats.get(v.id)
                              if (stat && stat.mediaKmL !== null) {
                                return (
                                  <div className="inline-flex flex-col items-center">
                                    <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 font-mono font-bold text-[11px] px-2 py-0.5">
                                      {stat.mediaKmL} km/l
                                    </Badge>
                                    <span className="text-[10px] text-slate-500 mt-0.5">
                                      {stat.totalLitros}L acum. ({stat.abastecimentosCount} abst.)
                                    </span>
                                  </div>
                                )
                              }
                              return (
                                <span
                                  className="text-slate-400 font-mono font-medium text-xs"
                                  title="Necessário ao menos 2 abastecimentos consecutivos para calcular km/l"
                                >
                                  —
                                </span>
                              )
                            })()}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <Badge
                                className={
                                  v.status === 'Disponível'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : v.status === 'Em Uso'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-amber-100 text-amber-800'
                                }
                              >
                                {v.status}
                              </Badge>
                              {v.categoria_propriedade === 'Particular' && (
                                <Badge
                                  variant="outline"
                                  className="border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-semibold px-1.5 py-0"
                                  title="Veículo particular: isento de controle de apólice de seguro"
                                >
                                  Particular
                                </Badge>
                              )}
                              {v.categoria_propriedade === 'Alugado' && (
                                <Badge
                                  variant="outline"
                                  className="border-violet-300 bg-violet-50 text-violet-800 text-[10px] font-semibold px-1.5 py-0"
                                  title="Veículo alugado / locado"
                                >
                                  Alugado
                                </Badge>
                              )}
                              {v.categoria_propriedade === 'Leasing' && (
                                <Badge
                                  variant="outline"
                                  className="border-teal-300 bg-teal-50 text-teal-800 text-[10px] font-semibold px-1.5 py-0"
                                  title="Veículo em leasing"
                                >
                                  Leasing
                                </Badge>
                              )}
                              {v.status === 'Em Uso' && (
                                <span className="text-[10px] text-slate-500 font-medium">
                                  {v.usuario_em_uso === user?.id
                                    ? 'Com você'
                                    : v.expand?.usuario_em_uso?.name ||
                                      v.expand?.usuario_em_uso?.email ||
                                      'Em uso'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {/* Botão Usar / Iniciar Trajeto ou Finalizar */}
                              {v.status === 'Em Uso' && v.usuario_em_uso === user?.id ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenUsageDialog('Fim de Trajeto', v.id)}
                                  className="text-[11px] h-7 px-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50 font-bold"
                                  title="Finalizar Trajeto com este veículo"
                                >
                                  <CheckCircle2 className="h-3 w-3 mr-1" /> Finalizar
                                </Button>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    (Boolean(activeSession) &&
                                      activeSession?.vehicle.id !== v.id) ||
                                    (v.status === 'Em Uso' && v.usuario_em_uso !== user?.id)
                                  }
                                  onClick={() => handleOpenUsageDialog('Início de Trajeto', v.id)}
                                  className={`text-[11px] h-7 px-2 border-blue-200 text-blue-900 hover:bg-blue-50 ${
                                    v.status === 'Em Uso' && v.usuario_em_uso !== user?.id
                                      ? 'opacity-40 cursor-not-allowed'
                                      : ''
                                  }`}
                                  title={
                                    v.status === 'Em Uso' && v.usuario_em_uso !== user?.id
                                      ? 'Veículo em uso por outro condutor'
                                      : 'Iniciar Trajeto com este veículo'
                                  }
                                >
                                  <Play className="h-3 w-3 mr-1" /> Usar
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenRefuelDialog(v.id)}
                                className="text-[11px] h-7 px-2 border-amber-200 text-amber-900 hover:bg-amber-50"
                                title="Abastecer este veículo"
                              >
                                <Fuel className="h-3 w-3 mr-1" /> Abastecer
                              </Button>
                              {canManage && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenResetOdometerDialog(v)}
                                  className="text-[11px] h-7 px-2 border-slate-300 text-slate-700 hover:bg-slate-100 font-medium"
                                  title="Zerar odômetro preservando histórico acumulado"
                                >
                                  <RotateCcw className="h-3 w-3 mr-1 text-slate-500" /> Zerar Km
                                </Button>
                              )}
                              {canManage && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenVehicleDialog(v)}
                                  className="text-xs text-slate-600 hover:text-slate-900 h-7 px-2 font-medium"
                                >
                                  Editar
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* VISÃO MOBILE-FIRST (<1024px): CARDS VERTICAIS ERGONÔMICOS COM TOQUES ≥44PX */}
          <div className="block lg:hidden space-y-3">
            {vehicles.map((v) => {
              const ins = getVehicleInsuranceStatus(v)
              const stat = consumptionStats.get(v.id)
              const isEmUsoComigo = v.status === 'Em Uso' && v.usuario_em_uso === user?.id
              const isEmUsoComOutro = v.status === 'Em Uso' && v.usuario_em_uso !== user?.id
              const isUsarDisabled =
                (Boolean(activeSession) && activeSession?.vehicle.id !== v.id) || isEmUsoComOutro

              return (
                <Card key={`mobile-veh-${v.id}`} className={MOBILE_CARD_CLASS}>
                  {/* Cabeçalho do Card: Placa, Modelo, Ano e Badges de Status/Tipo */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xl text-blue-950 tracking-wider">
                          {v.placa}
                        </span>
                        <Badge
                          className={`text-xs px-2.5 py-0.5 font-semibold ${
                            v.status === 'Disponível'
                              ? 'bg-emerald-100 text-emerald-800'
                              : v.status === 'Em Uso'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {v.status}
                        </Badge>
                      </div>
                      <h4 className="font-bold text-slate-900 text-base">
                        {v.marca_modelo}{' '}
                        <span className="text-slate-500 font-normal">({v.ano})</span>
                      </h4>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <Badge
                        variant="outline"
                        className="font-medium text-xs px-2.5 py-1 bg-slate-50 border-slate-300 text-slate-700"
                      >
                        {v.tipo || 'Hatch'}
                      </Badge>
                      {v.categoria_propriedade === 'Particular' && (
                        <Badge
                          variant="outline"
                          className="border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold px-2 py-0.5"
                        >
                          Particular
                        </Badge>
                      )}
                      {v.categoria_propriedade === 'Alugado' && (
                        <Badge
                          variant="outline"
                          className="border-violet-300 bg-violet-50 text-violet-800 text-xs font-semibold px-2 py-0.5"
                        >
                          Alugado
                        </Badge>
                      )}
                      {v.categoria_propriedade === 'Leasing' && (
                        <Badge
                          variant="outline"
                          className="border-teal-300 bg-teal-50 text-teal-800 text-xs font-semibold px-2 py-0.5"
                        >
                          Leasing
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Informações Operacionais Claras em Stack Vertical Descomplicado */}
                  <div className="space-y-3 bg-slate-50/80 p-3.5 rounded-xl border border-slate-100 text-sm">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 block uppercase font-medium">
                          Odômetro Atual
                        </span>
                        <strong className="font-mono text-slate-900 text-lg font-black">
                          {v.km_atual ? `${v.km_atual.toLocaleString('pt-BR')} km` : '0 km'}
                        </strong>
                        {Boolean(v.km_base_odometro && v.km_base_odometro > 0) && (
                          <span className="text-xs text-slate-400 block font-mono">
                            Base: {v.km_base_odometro.toLocaleString('pt-BR')} km
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="text-xs text-slate-500 block uppercase font-medium">
                          Combustível / Média
                        </span>
                        <span className="font-semibold text-slate-800 text-sm block">
                          {v.combustivel_padrao}
                        </span>
                        {stat && stat.mediaKmL !== null ? (
                          <span className="text-xs font-mono font-bold text-emerald-800 block">
                            {stat.mediaKmL} km/l ({stat.abastecimentosCount} abst.)
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 block">— sem média</span>
                        )}
                      </div>
                    </div>

                    {/* Status de Em Uso com Condutor */}
                    {v.status === 'Em Uso' && (
                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                        <span className="text-slate-600 font-medium">Condutor atual:</span>
                        <span className="font-bold text-blue-900 text-sm">
                          {isEmUsoComigo
                            ? 'Você (em trajeto)'
                            : v.expand?.usuario_em_uso?.name ||
                              v.expand?.usuario_em_uso?.email ||
                              'Em uso por terceiro'}
                        </span>
                      </div>
                    )}

                    {/* Seguro e Apólice */}
                    <div className="pt-2 border-t border-slate-200/80">
                      <span className="text-xs text-slate-500 block uppercase font-medium mb-1">
                        Seguro & Apólice
                      </span>
                      {!ins.hasInsurance ? (
                        <span className="text-slate-500 text-xs">
                          {v.categoria_propriedade === 'Particular'
                            ? 'Particular (isento de apólice)'
                            : 'Sem seguro cadastrado'}
                        </span>
                      ) : (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            {ins.isVencido ? (
                              <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-bold px-2 py-0.5">
                                Vencido
                              </Badge>
                            ) : ins.isAlerta30Dias ? (
                              <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-xs font-bold px-2 py-0.5">
                                Vencendo
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-xs font-medium px-2 py-0.5">
                                Ativo
                              </Badge>
                            )}
                            <span className="font-semibold text-slate-900 text-sm">
                              {ins.seguradora || 'Seguradora'}
                            </span>
                          </div>
                          {ins.validadeStr && (
                            <span className="text-xs font-mono text-slate-600">
                              Validade: {formatDate(ins.validadeStr)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ações Rápidas Mobile com Alvos Táteis Grandes ≥48px */}
                  <div className="flex flex-col gap-2.5 pt-1">
                    {/* Botão Primário: Usar / Finalizar em destaque total */}
                    {isEmUsoComigo ? (
                      <Button
                        type="button"
                        onClick={() => handleOpenUsageDialog('Fim de Trajeto', v.id)}
                        className={`min-h-[50px] w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base flex items-center justify-center gap-2 rounded-xl active:scale-95 transition-transform shadow-xs`}
                      >
                        <CheckCircle2 className="h-5 w-5" /> Finalizar Trajeto
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={isUsarDisabled}
                        onClick={() => handleOpenUsageDialog('Início de Trajeto', v.id)}
                        className={`min-h-[50px] w-full bg-blue-900 hover:bg-blue-800 text-white font-bold text-base flex items-center justify-center gap-2 rounded-xl active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed shadow-xs`}
                      >
                        <Play className="h-5 w-5 fill-current" /> Iniciar Trajeto
                      </Button>
                    )}

                    {/* Botão Secundário: Abastecer */}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleOpenRefuelDialog(v.id)}
                      className={`min-h-[48px] w-full border-amber-400 bg-amber-50/50 text-amber-950 hover:bg-amber-100 font-bold text-base flex items-center justify-center gap-2 rounded-xl active:scale-95 transition-transform`}
                    >
                      <Fuel className="h-5 w-5 text-amber-700" /> Abastecer Veículo
                    </Button>

                    {/* Ações de Gestão (Zerar Km e Editar) quando autorizado */}
                    {canManage && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleOpenResetOdometerDialog(v)}
                          className={`min-h-[44px] border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 rounded-lg`}
                        >
                          <RotateCcw className="h-4 w-4 text-slate-500" /> Zerar Km
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleOpenVehicleDialog(v)}
                          className={`min-h-[44px] border-slate-300 text-slate-800 hover:bg-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 rounded-lg`}
                        >
                          Editar Cadastro
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        </TabsContent>

        {/* TAB 3: GASTOS GERAIS */}
        <TabsContent value="despesas" className="pt-1">
          {/* VISÃO DESKTOP (≥1024px): 100% IDÊNTICA, PIXEL A PIXEL */}
          <div className="hidden lg:block">
            <Card className="border-slate-200 shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Data</th>
                        <th className="px-4 py-3">Veículo</th>
                        <th className="px-4 py-3">Tipo</th>
                        <th className="px-4 py-3">Descrição / Fornecedor</th>
                        <th className="px-4 py-3 text-right">Km / Litros</th>
                        <th className="px-4 py-3 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {expenses.map((e) => (
                        <tr key={e.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 text-slate-600">{formatDate(e.data)}</td>
                          <td className="px-4 py-3 font-mono font-bold text-blue-900">
                            {e.expand?.veiculo?.placa || '-'}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant="outline"
                              className={
                                e.tipo === 'Combustível'
                                  ? 'border-amber-300 text-amber-800 bg-amber-50'
                                  : e.tipo?.includes('Sinistro')
                                    ? 'border-rose-300 text-rose-800 bg-rose-50'
                                    : 'border-blue-300 text-blue-800 bg-blue-50'
                              }
                            >
                              {e.tipo}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-slate-800">
                            <div className="font-medium">{e.descricao}</div>
                            {e.fornecedor && (
                              <div className="text-[11px] text-slate-400">{e.fornecedor}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-600">
                            {e.km_registro ? `${e.km_registro} km` : ''}
                            {e.litros ? ` (${e.litros} L)` : ''}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(e.valor)}
                          </td>
                        </tr>
                      ))}
                      {expenses.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            Nenhum registro de gasto registrado ainda.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* VISÃO MOBILE-FIRST (<1024px): CARDS VERTICAIS ERGONÔMICOS E LEGÍVEIS */}
          <div className="block lg:hidden space-y-3">
            {expenses.map((e) => (
              <Card key={`mobile-exp-${e.id}`} className={MOBILE_CARD_CLASS}>
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <span className="font-mono font-black text-blue-950 text-base">
                      {e.expand?.veiculo?.placa || 'Sem Placa'}
                    </span>
                    <span className="text-xs text-slate-500 block font-mono">
                      {formatDate(e.data)}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-xs px-2.5 py-0.5 ${
                      e.tipo === 'Combustível'
                        ? 'border-amber-300 text-amber-800 bg-amber-50'
                        : e.tipo?.includes('Sinistro')
                          ? 'border-rose-300 text-rose-800 bg-rose-50'
                          : 'border-blue-300 text-blue-800 bg-blue-50'
                    }`}
                  >
                    {e.tipo}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800 leading-snug">{e.descricao}</p>
                  {e.fornecedor && (
                    <span className="text-xs text-slate-500 block">Fornecedor: {e.fornecedor}</span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-sm">
                  <span className="font-mono text-slate-500 text-xs">
                    {e.km_registro ? `${e.km_registro} km` : ''}
                    {e.litros ? ` (${e.litros} L)` : ''}
                  </span>
                  <span className="font-mono font-black text-slate-900 text-base">
                    {formatCurrency(e.valor)}
                  </span>
                </div>
              </Card>
            ))}

            {expenses.length === 0 && (
              <Card className="p-8 text-center text-slate-400 text-sm">
                Nenhum registro de gasto registrado ainda.
              </Card>
            )}
          </div>
        </TabsContent>

        {/* TAB 4: AVARIAS & SINISTROS (GESTAO EXCLUSIVA) */}
        {isGestao && (
          <TabsContent value="avarias" className="pt-1 space-y-4">
            {/* Barra superior de ações da aba Avarias & Sinistros */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-rose-100 text-rose-800">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Gestão Operacional de Sinistros & Avarias
                  </h3>
                  <p className="text-xs text-slate-500">
                    Registro com câmera ao vivo ou galeria, acompanhamento contínuo e quitação
                  </p>
                </div>
              </div>

              {canManage && (
                <Button
                  type="button"
                  onClick={() => setRegisterSinistroModalOpen(true)}
                  className="bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs h-10 sm:h-9 px-4 gap-2 shrink-0 shadow-sm"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Registrar Sinistro
                </Button>
              )}
            </div>

            <SinistroPendenciasCard
              sinistroLogs={usageLogs.filter(
                (l) =>
                  l.is_sinistro === true ||
                  l.tipo_avaria === 'sinistro' ||
                  l.avaria_detectada === true,
              )}
              procedures={sinistroProcedures}
              vehicles={vehicles}
              canManage={canManage}
              onOpenSinistroProcedure={(log) => {
                setSelectedSinistroLogForProcedure(log)
                setSinistroModalOpen(true)
              }}
            />
          </TabsContent>
        )}
      </Tabs>

      {/* DIALOG DE TRAJETO / DIÁRIO DE BORDO */}
      {user?.id && (
        <VehicleUsageLogDialog
          open={usageDialogOpen}
          onClose={() => setUsageDialogOpen(false)}
          onSuccess={loadData}
          defaultType={usageDialogType}
          vehicles={vehicles}
          userId={user.id}
          selectedVehicleId={targetVehicleId}
          activeSession={activeSession}
        />
      )}

      {/* DIALOG DE ZERAR ODÔMETRO (GUARD canManage) */}
      <Dialog open={resetOdometerDialogOpen} onOpenChange={setResetOdometerDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              Zerar Odômetro do Veículo
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleConfirmResetOdometer} className="space-y-3 pt-2">
            {vehicleToReset && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="font-bold text-amber-950">
                  {vehicleToReset.marca_modelo} — Placa:{' '}
                  <span className="font-mono">{vehicleToReset.placa}</span>
                </div>
                <div className="text-amber-900">
                  Odômetro atual:{' '}
                  <strong>{(vehicleToReset.km_atual || 0).toLocaleString('pt-BR')} km</strong>
                </div>
                {Boolean(
                  vehicleToReset.km_base_odometro && vehicleToReset.km_base_odometro > 0,
                ) && (
                  <div className="text-[11px] text-amber-800">
                    Corte base anterior acumulado:{' '}
                    {vehicleToReset.km_base_odometro.toLocaleString('pt-BR')} km
                  </div>
                )}
                <p className="text-[11px] text-amber-800 leading-tight pt-1">
                  Ao confirmar, o odômetro exibido será reiniciado em <strong>0 km</strong>. O valor
                  atual será transferido para a base acumulada de corte, preservando todo o
                  histórico de uso e auditoria. O próximo apontamento deste veículo será considerado
                  primeiro apontamento e não gerará custo contra 0.
                </p>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Motivo da Zeragem *</Label>
              <textarea
                value={resetMotivo}
                onChange={(e) => setResetMotivo(e.target.value)}
                placeholder="Ex.: Troca de painel / odômetro, manutenção estrutural, reinício de ciclo operacional."
                required
                rows={3}
                className="w-full text-xs p-2 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetOdometerDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submittingResetOdometer}
                className="bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
              >
                {submittingResetOdometer ? 'Zerando...' : 'Confirmar Zeragem'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG DE ABASTECIMENTO COM RECIBO */}
      {user?.id && (
        <VehicleRefuelingDialog
          open={refuelDialogOpen}
          onClose={() => setRefuelDialogOpen(false)}
          onSuccess={loadData}
          vehicles={vehicles}
          userId={user.id}
          selectedVehicleId={targetVehicleId}
          activeSession={activeSession}
        />
      )}

      {/* MODAL DE REGISTRAR NOVO SINISTRO (EXCLUSIVO GESTÃO) */}
      {isGestao && user?.id && (
        <RegisterSinistroModal
          open={registerSinistroModalOpen}
          onOpenChange={setRegisterSinistroModalOpen}
          vehicles={vehicles}
          currentUser={{
            id: user.id,
            name: user.name || user.email || 'Gestor',
            role: role || 'Gestor',
          }}
          onSuccess={() => {
            loadData()
          }}
        />
      )}

      {/* MODAL DE PROCEDIMENTOS DE SINISTRO (EXCLUSIVO GESTÃO) */}
      {isGestao && (
        <SinistroProcedureModal
          open={sinistroModalOpen}
          onOpenChange={setSinistroModalOpen}
          usageLog={selectedSinistroLogForProcedure}
          canManage={canManage}
          currentUser={{ id: user?.id || '', name: user?.name || user?.email || 'Gestor' }}
          onProcedureUpdated={(updated) => {
            setSinistroProcedures((prev) => {
              const idx = prev.findIndex((p) => p.id === updated.id)
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = updated
                return next
              }
              return [updated, ...prev]
            })
            loadData()
          }}
        />
      )}

      {/* DIALOG CADASTRO DE VEÍCULO (GESTOR) */}
      <Dialog open={vehicleDialogOpen} onOpenChange={setVehicleDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingVehicle ? 'Editar Veículo' : 'Cadastrar Veículo na Frota'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveVehicle} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Placa *</Label>
                <Input
                  value={vehicleForm.placa}
                  onChange={(e) =>
                    setVehicleForm({ ...vehicleForm, placa: e.target.value.toUpperCase() })
                  }
                  placeholder="ABC-1234"
                  required
                  className="h-9 text-xs font-mono font-bold uppercase"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Veículo *</Label>
                <Select
                  value={vehicleForm.tipo}
                  onValueChange={(val: VehicleType) =>
                    setVehicleForm({ ...vehicleForm, tipo: val })
                  }
                  required
                >
                  <SelectTrigger className="h-9 text-xs font-medium">
                    <SelectValue placeholder="Selecione o tipo..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {VEHICLE_TYPE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Marca / Modelo *</Label>
              <Input
                value={vehicleForm.marca_modelo}
                onChange={(e) => setVehicleForm({ ...vehicleForm, marca_modelo: e.target.value })}
                placeholder="Ex: Fiat Strada Endurance 1.4"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ano</Label>
                <Input
                  type="number"
                  value={vehicleForm.ano}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      ano: parseInt(e.target.value, 10) || new Date().getFullYear(),
                    })
                  }
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Km Atual</Label>
                <Input
                  type="number"
                  value={vehicleForm.km_atual}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      km_atual: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Combustível</Label>
                <Select
                  value={vehicleForm.combustivel_padrao}
                  onValueChange={(val: any) =>
                    setVehicleForm({ ...vehicleForm, combustivel_padrao: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Flex">Flex</SelectItem>
                    <SelectItem value="Gasolina">Gasolina</SelectItem>
                    <SelectItem value="Etanol">Etanol</SelectItem>
                    <SelectItem value="Diesel">Diesel</SelectItem>
                    <SelectItem value="Elétrico">Elétrico</SelectItem>
                    <SelectItem value="GNV">GNV</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* ITEM C: PROPRIEDADE DO VEÍCULO + FUNCIONÁRIO/TÉCNICO VINCULADO */}
            <div className="border border-blue-200 rounded-lg p-3 bg-blue-50/60 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <User className="h-4 w-4 text-blue-900" />
                  Propriedade do Veículo
                </Label>
                <Select
                  value={vehicleForm.categoria_propriedade || 'Proprio'}
                  onValueChange={(val: VehicleOwnershipCategory) => {
                    setVehicleForm({ ...vehicleForm, categoria_propriedade: val })
                    // Se mudou para Particular, remove o vínculo de seguro automaticamente
                    if (val === 'Particular') {
                      setVehicleForm((prev) => ({
                        ...prev,
                        categoria_propriedade: val,
                        tem_seguro: false,
                      }))
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione a propriedade..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Proprio">Próprio (Empresa)</SelectItem>
                    <SelectItem value="Particular">Particular (sem controle de seguro)</SelectItem>
                    <SelectItem value="Alugado">Alugado</SelectItem>
                    <SelectItem value="Leasing">Leasing</SelectItem>
                  </SelectContent>
                </Select>
                {vehicleForm.categoria_propriedade === 'Particular' && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2 flex items-start gap-1.5">
                    <Info className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Veículo <strong>Particular</strong>: <strong>Sem controle de seguro</strong>{' '}
                      (apólice não é exigida e não gera alertas). Os demais controles (diário de
                      bordo, abastecimento, km, manutenção e documentação) continuam ativos
                      normalmente.
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Funcionário/Técnico vinculado (uso principal)
                </Label>
                <Select
                  value={vehicleForm.funcionario_vinculado || ''}
                  onValueChange={(val) =>
                    setVehicleForm({ ...vehicleForm, funcionario_vinculado: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione o funcionário/técnico..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="none">— Sem vínculo fixo —</SelectItem>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id} className="text-xs">
                        {emp.nome || `Funcionário ${emp.id.slice(0, 6)}`}
                        {emp.cargo ? ` — ${emp.cargo}` : ''}
                        {emp.tipo_contrato === 'Contratado' ? ' (Contratado)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-slate-500">
                  Indique o técnico/funcionário que normalmente usa o veículo (inclusive veículos
                  particulares cedidos a contratados).
                </p>
              </div>
            </div>

            {/* SEÇÃO DE SEGURO DO VEÍCULO */}
            <div
              className={`border rounded-lg p-3 space-y-3 ${
                vehicleForm.categoria_propriedade === 'Particular'
                  ? 'bg-slate-100 border-slate-200 opacity-75'
                  : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              {vehicleForm.categoria_propriedade === 'Particular' && (
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                  <Info className="h-4 w-4 text-slate-500" />
                  Sem controle de seguro (veículo particular isento de apólice)
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label
                    htmlFor="tem-seguro-switch"
                    className="text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shield className="h-4 w-4 text-blue-900" />
                    O veículo possui seguro?
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Ative para registrar dados da apólice e alertas de renovação
                  </p>
                </div>
                <Switch
                  id="tem-seguro-switch"
                  checked={vehicleForm.tem_seguro}
                  onCheckedChange={(checked) =>
                    setVehicleForm({ ...vehicleForm, tem_seguro: checked })
                  }
                />
              </div>

              {vehicleForm.tem_seguro && vehicleForm.categoria_propriedade !== 'Particular' && (
                <div className="pt-2 border-t border-slate-200/80 space-y-3 animate-in fade-in duration-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Seguradora *</Label>
                      <Input
                        value={vehicleForm.seguradora}
                        onChange={(e) =>
                          setVehicleForm({ ...vehicleForm, seguradora: e.target.value })
                        }
                        placeholder="Ex: Porto Seguro, Tokio Marine, Allianz"
                        required={vehicleForm.tem_seguro}
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Número da Apólice
                      </Label>
                      <Input
                        value={vehicleForm.numero_apolice}
                        onChange={(e) =>
                          setVehicleForm({ ...vehicleForm, numero_apolice: e.target.value })
                        }
                        placeholder="Ex: 0531.02.1234567"
                        className="h-9 text-xs font-mono bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                        <Phone className="h-3 w-3 text-slate-500" />
                        Contato p/ Sinistros
                      </Label>
                      <Input
                        value={vehicleForm.contato_sinistro}
                        onChange={(e) =>
                          setVehicleForm({ ...vehicleForm, contato_sinistro: e.target.value })
                        }
                        placeholder="Telefone e/ou nome do corretor"
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-slate-500" />
                        Data de Validade da Apólice *
                      </Label>
                      <Input
                        type="date"
                        value={vehicleForm.validade_apolice}
                        onChange={(e) =>
                          setVehicleForm({ ...vehicleForm, validade_apolice: e.target.value })
                        }
                        required={vehicleForm.tem_seguro}
                        className="h-9 text-xs bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVehicleDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Veículo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG REGISTRAR DESPESA / MANUTENÇÃO (GESTOR) */}
      <Dialog open={expenseDialogOpen} onOpenChange={setExpenseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Registrar Gasto de Frota / Sinistro
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveExpense} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Veículo *</Label>
              <Select
                value={expenseForm.veiculo}
                onValueChange={(val) => setExpenseForm({ ...expenseForm, veiculo: val })}
              >
                <SelectTrigger className="h-9 text-xs font-mono">
                  <SelectValue placeholder="Selecione o veículo..." />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.placa} — {v.marca_modelo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Gasto</Label>
                <Select
                  value={expenseForm.tipo}
                  onValueChange={(val: any) => setExpenseForm({ ...expenseForm, tipo: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Combustível">Combustível</SelectItem>
                    <SelectItem value="Manutenção Preventiva">Manutenção Preventiva</SelectItem>
                    <SelectItem value="Manutenção Corretiva">Manutenção Corretiva</SelectItem>
                    <SelectItem value="Sinistro / Acidente">Sinistro / Acidente</SelectItem>
                    <SelectItem value="Pedágio">Pedágio</SelectItem>
                    <SelectItem value="IPVA / Seguro / Taxas">IPVA / Seguro / Taxas</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data *</Label>
                <Input
                  type="date"
                  value={expenseForm.data}
                  onChange={(e) => setExpenseForm({ ...expenseForm, data: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Gasto / Ocorrência *
              </Label>
              <Input
                value={expenseForm.descricao}
                onChange={(e) => setExpenseForm({ ...expenseForm, descricao: e.target.value })}
                placeholder="Ex: Troca de óleo e filtro 5W30"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Valor (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={expenseForm.valor || ''}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      valor: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="0,00"
                  required
                  className="h-9 text-xs font-bold font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Km no Momento</Label>
                <Input
                  type="number"
                  value={expenseForm.km_registro || ''}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      km_registro: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  placeholder="Ex: 48500"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Litros</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={expenseForm.litros || ''}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      litros: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="Litros"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Oficina / Posto / Fornecedor
              </Label>
              <Input
                value={expenseForm.fornecedor}
                onChange={(e) => setExpenseForm({ ...expenseForm, fornecedor: e.target.value })}
                placeholder="Ex: Oficina Mecânica Express"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setExpenseDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Registrar Gasto
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* BARRA FIXA MOBILE NO RODAPÉ (<1024px) PARA AÇÃO PRINCIPAL CONTEXTUAL DO MOMENTO */}
      <MobileStickyBottomBar>
        {activeSession ? (
          (() => {
            const isChegadaLast = activeSession.lastLogType === 'Chegada a Destino'
            return (
              <div className="flex items-center gap-2">
                {!isChegadaLast ? (
                  <Button
                    type="button"
                    onClick={() =>
                      handleOpenUsageDialog('Chegada a Destino', activeSession.vehicle.id)
                    }
                    className="flex-1 min-h-[52px] h-13 bg-amber-600 hover:bg-amber-500 text-white font-bold text-base shadow-lg rounded-xl flex items-center justify-center gap-2 active:scale-95 transition-transform"
                  >
                    <Navigation className="h-5 w-5" />
                    Registrar Chegada ({activeSession.vehicle.placa})
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() =>
                      handleOpenUsageDialog('Início de Trajeto', activeSession.vehicle.id)
                    }
                    className="flex-1 min-h-[52px] h-13 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-base shadow-lg rounded-xl flex items-center justify-center gap-2 active:scale-95 transition-transform ring-2 ring-indigo-400 animate-pulse"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    Retomar Trajeto ({activeSession.vehicle.placa})
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenUsageDialog('Fim de Trajeto', activeSession.vehicle.id)}
                  className="min-h-[52px] h-13 px-4 bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-600 font-bold text-base shadow-md rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                  title="Finalizar Trajeto"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Fim</span>
                </Button>
              </div>
            )
          })()
        ) : (
          <Button
            type="button"
            onClick={() => handleOpenUsageDialog('Início de Trajeto')}
            className="w-full min-h-[52px] h-13 bg-blue-900 hover:bg-blue-800 text-white font-bold text-base shadow-lg rounded-xl flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <Play className="h-5 w-5 fill-current" />
            Iniciar Novo Trajeto
          </Button>
        )}
      </MobileStickyBottomBar>

      {/* ITEM 3: Pop-up "ENTRANDO EM ÁREA DE RODÍZIO" — ciência obrigatória do apontamento
          em curso, registrada com origem 'monitoramento'. Sem re-disparo para o mesmo
          evento de entrada (garantido pelo hook via sessionKey). */}
      {rodizioMonitor.alert && (
        <RodizioEntryAlertModal
          alert={rodizioMonitor.alert}
          onConfirm={handleConfirmRodizioMonitor}
          onClearAlert={() => rodizioMonitor.clearAlert()}
        />
      )}
    </div>
  )
}
