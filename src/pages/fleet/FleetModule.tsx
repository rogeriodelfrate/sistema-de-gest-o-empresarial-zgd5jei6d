import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  VehicleModel,
  VehicleExpenseModel,
  VehicleUsageLogType,
  VehicleType,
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
import { useRodizioMonitor } from '@/hooks/use-rodizio-monitor'
import { registerRodizioCienciaOnLog } from '@/services/rodizioCienciaService'
import { FleetNavigationActions } from '@/components/fleet/FleetNavigationActions'
import { NavigationTarget } from '@/lib/fleetNavigation'
import { KnownLocation, fetchAllKnownLocations } from '@/services/geolocationService'

export default function FleetModule() {
  const { user, role, isAdmin, isGestor, isSupervisor, isCoordenador, hasRole, hasPermission } =
    useAuth()
  const { toast } = useToast()

  // Gestão da Frota: Admin, Gestor, Supervisor, Coordenador (mesmo padrão DpRhPage, EmployeesModule e ServiceOrderForm)
  const isGestao = Boolean(isAdmin || isGestor || isSupervisor || isCoordenador)

  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [expenses, setExpenses] = useState<VehicleExpenseModel[]>([])
  const [timeline, setTimeline] = useState<CombinedTimelineItem[]>([])
  const [consumptionStats, setConsumptionStats] = useState<Map<string, VehicleConsumptionStats>>(
    new Map(),
  )
  const [activeSession, setActiveSession] = useState<ActiveVehicleSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])

  // Filtros: funcionários/técnicos comuns não têm acesso ao diário de bordo/histórico geral
  const [activeTab, setActiveTab] = useState<'diario' | 'veiculos' | 'despesas'>(() =>
    isGestao ? 'diario' : 'veiculos',
  )
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('todos')

  // Se o estado de autenticação carregar e o usuário for comum mas a aba atual for 'diario', redireciona para 'veiculos'
  useEffect(() => {
    if (!isGestao && activeTab === 'diario') {
      setActiveTab('veiculos')
    }
  }, [isGestao, activeTab])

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
      const [vRes, eRes, tRes, sRes, statsRes, empRes, locsRes, custoKmVal] = await Promise.all([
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
      ])

      setVehicles(vRes)
      setExpenses(eRes)
      setTimeline(tRes)
      setActiveSession(sRes)
      setConsumptionStats(statsRes)
      setKnownLocations(locsRes)
      setCustoDeslocamentoKmState(custoKmVal)
      setEditingCustoKm(custoKmVal.toFixed(2).replace('.', ','))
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
    <div className="space-y-4 sm:space-y-5 max-w-7xl mx-auto pb-24 lg:pb-16">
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

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Car className="h-6 w-6 text-blue-900" /> Diário de Bordo & Controle de Frota
          </h2>
          <p className="text-xs text-slate-500">
            Registro de uso por funcionário, conferência de km inicial/final, relato de avarias com
            fotos e comprovantes de abastecimento.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={loadData}
            className="text-xs h-9 border-slate-300"
            title="Atualizar dados"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" /> Atualizar
          </Button>

          {canManage && (
            <>
              <Button
                size="sm"
                variant={showConfigCusto ? 'default' : 'outline'}
                onClick={() => setShowConfigCusto(!showConfigCusto)}
                className={`text-xs h-9 border-slate-300 ${
                  showConfigCusto ? 'bg-teal-700 hover:bg-teal-800 text-white' : 'hover:bg-slate-50'
                }`}
                title="Configurar Custo de Deslocamento R$/km"
              >
                <Fuel className="mr-1.5 h-3.5 w-3.5 text-teal-700 fill-teal-100" /> Custo R$/Km (
                {formatCurrency(custoDeslocamentoKm)}/km)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setExpenseDialogOpen(true)}
                className="text-xs h-9 border-slate-300 hover:bg-slate-50"
              >
                <Wrench className="mr-1.5 h-3.5 w-3.5 text-blue-900" /> Manutenção / Outro
              </Button>
              <Button
                size="sm"
                onClick={() => handleOpenVehicleDialog()}
                className="bg-slate-900 hover:bg-slate-950 text-white font-medium text-xs h-9"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Veículo
              </Button>
            </>
          )}
        </div>
      </div>

      {/* CARD DE SESSÃO ATIVA / TRAJETO EM ANDAMENTO (QUANDO HOUVER SESSÃO DO USUÁRIO ATUAL) */}
      {activeSession && (
        <Card className="border-emerald-500/40 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 text-white shadow-lg overflow-hidden animate-in fade-in">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/30 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                  <Car className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Trajeto em Andamento • Veículo em Uso
                    </span>
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-white flex items-center gap-2">
                    <span className="font-mono text-emerald-200">
                      {activeSession.vehicle.placa}
                    </span>
                    <span className="text-sm font-semibold text-slate-200">
                      — {activeSession.vehicle.marca_modelo}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs py-1 px-2.5">
                  Atrelado a você até finalização
                </Badge>
              </div>
            </div>

            {/* Métricas da Sessão: Km Inicial, Km Atual e Horário de Início */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-0.5">
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                <span className="text-[10px] text-slate-300 block">Km de Partida</span>
                <span className="font-mono font-bold text-sm sm:text-base text-white">
                  {activeSession.initialKm.toLocaleString('pt-BR')} km
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                <span className="text-[10px] text-slate-300 block">Km Atual do Veículo</span>
                <span className="font-mono font-bold text-sm sm:text-base text-emerald-300">
                  {activeSession.currentKm.toLocaleString('pt-BR')} km
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-slate-300 block">Horário de Início</span>
                <span className="font-medium text-xs sm:text-sm text-slate-200">
                  {activeSession.startedAt
                    ? formatDateTime(activeSession.startedAt)
                    : 'Em andamento'}
                </span>
              </div>
            </div>
            <p className="text-[10px] text-emerald-100/80 flex items-center gap-1.5">
              <Info className="h-3 w-3 shrink-0" />
              Registrar uma chegada <strong>não encerra</strong> o trajeto: use "Iniciar Nova Perna"
              para seguir para outro destino (cada perna tem partida/chegada e Km próprios). O
              encerramento do dia continua sendo a ação "Finalizar Trajeto".
            </p>

            {/* NAVEGAÇÃO GPS (GOOGLE MAPS & WAZE) DA PERNA EM CURSO DA SESSÃO ATIVA */}
            {(() => {
              // 1. Localiza os logs de uso do veículo da sessão ativa
              const vehicleUsageLogs = timeline.filter(
                (item) => item.source === 'usage' && item.veiculoId === activeSession.vehicle.id,
              )

              // 2. Tenta encontrar a última partida registrada (Início de Trajeto) para a perna em curso
              // Em múltiplas pernas por dia: a perna em curso é a última partida ainda sem chegada posterior
              // Busca os logs ordenados cronologicamente decrescentes (timeline já vem ordenada desc)
              const lastOriginLog = activeSession.originLogId
                ? vehicleUsageLogs.find((item) => item.id === activeSession.originLogId)
                : undefined

              // Último log de Início de Trajeto (partida mais recente do veículo)
              const latestStartLog = vehicleUsageLogs.find(
                (item) => item.tipo_registro === 'Início de Trajeto',
              )

              // Encontra se há chegada posterior à última partida
              const latestLog = vehicleUsageLogs[0]

              // Se a última partida ainda não tem chegada registrada posterior, o destino da perna em curso é o dessa partida
              // Caso todas as pernas já tenham chegado (aguardando nova perna ou encerramento), usa o último destino apontado
              const targetLog =
                latestStartLog &&
                (!latestLog ||
                  latestLog.id === latestStartLog.id ||
                  latestLog.tipo_registro === 'Início de Trajeto')
                  ? latestStartLog
                  : latestLog || lastOriginLog

              if (!targetLog) return null

              // Resolve local cadastrado (se houver id em destino_conhecido_id)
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
                <div className="pt-1">
                  <FleetNavigationActions
                    target={navTarget}
                    variant="card"
                    customTitle="Navegação da perna em curso"
                    showAppOpenNotice={true}
                  />
                </div>
              )
            })()}

            {/* Ações Rápidas Diretas para a Sessão Ativa (sem re-pergunta do veículo) */}
            {(() => {
              const isChegadaLast = activeSession.lastLogType === 'Chegada a Destino'
              return (
                <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Button
                    type="button"
                    disabled={isChegadaLast}
                    onClick={() =>
                      handleOpenUsageDialog('Chegada a Destino', activeSession.vehicle.id)
                    }
                    className={`flex-1 font-bold h-10 text-xs sm:text-sm shadow-sm ${
                      !isChegadaLast
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'bg-slate-700/60 text-slate-400 border border-slate-600 cursor-not-allowed opacity-60'
                    }`}
                    title={
                      isChegadaLast
                        ? 'Chegada já registrada neste ponto'
                        : 'Registrar Chegada / Destino'
                    }
                  >
                    <Navigation className="h-4 w-4 mr-1.5" /> Registrar Chegada
                  </Button>
                  <Button
                    type="button"
                    disabled={!isChegadaLast}
                    onClick={() =>
                      handleOpenUsageDialog('Início de Trajeto', activeSession.vehicle.id)
                    }
                    className={`flex-1 font-bold h-10 text-xs sm:text-sm shadow-sm ${
                      isChegadaLast
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-1 ring-indigo-400'
                        : 'bg-slate-700/60 text-slate-400 border border-slate-600 cursor-not-allowed opacity-60'
                    }`}
                    title={
                      isChegadaLast
                        ? 'Retomar trajeto / Iniciar nova perna para outro destino'
                        : 'Habilitado após registrar chegada'
                    }
                  >
                    <Play className="h-4 w-4 mr-1.5 fill-current" /> Retomar Trajeto
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleOpenRefuelDialog(activeSession.vehicle.id)}
                    className="bg-orange-600 hover:bg-orange-500 text-white font-bold h-10 text-xs sm:text-sm shadow-sm px-3"
                  >
                    <Fuel className="h-4 w-4 mr-1.5" /> Abastecer
                  </Button>
                  <Button
                    type="button"
                    onClick={() =>
                      handleOpenUsageDialog('Fim de Trajeto', activeSession.vehicle.id)
                    }
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold h-10 text-xs sm:text-sm shadow-sm"
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1.5" /> Finalizar Trajeto
                  </Button>
                </div>
              )
            })()}
          </CardContent>
        </Card>
      )}

      {/* PAINEL DE AÇÕES MOBILE-FIRST DO FUNCIONÁRIO (EXATAMENTE O FLUXO PEDIDO) */}
      <Card className="border-blue-900/30 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white shadow-md overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300 block">
                Operação em Campo • Mobile
              </span>
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                Diário de Bordo do Condutor
              </h3>
              <p className="text-xs text-blue-100/90 mt-0.5">
                Olá, <strong>{user?.name || user?.email}</strong>. Registre suas ações ao assumir,
                parar, abastecer ou devolver o veículo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-teal-500/20 text-teal-300 border-teal-500/40 text-xs py-1 px-2.5">
                {vehicles.filter((v) => v.status === 'Disponível').length} Veículos Disponíveis
              </Badge>
            </div>
          </div>

          {/* 4 Botões Principais de Ação — MÁQUINA DE ESTADOS COM TRAVAS SEQUENCIAIS */}
          {(() => {
            // Máquina de estados prescrita:
            // 1. SEM_TRAJETO (!activeSession): só "Iniciar Trajeto" habilitado (se não alocado a outro). Chegada, Retomar e Finalizar DESLIGADOS.
            // 2. TRAJETO_ATIVO (activeSession && lastLogType !== 'Chegada a Destino'): "Iniciar" e "Nova Perna" desligados; "Registrar Chegada" e "Finalizar Trajeto" HABILITADOS.
            // 3. APÓS CHEGADA (activeSession && lastLogType === 'Chegada a Destino'): "Nova Perna" muda para "Retomar Trajeto" e FICA HABILITADO; "Finalizar Trajeto" habilitado; "Registrar Chegada" desligado; "Iniciar Trajeto" (inicial) desligado.
            const hasSession = Boolean(activeSession)
            const isChegadaLast = activeSession?.lastLogType === 'Chegada a Destino'

            const canIniciarTrajeto = !hasSession
            const canRegistrarChegada = hasSession && !isChegadaLast
            const canRetomarTrajeto = hasSession && isChegadaLast
            const canFinalizarTrajeto = hasSession

            return (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
                {/* 1. Iniciar Trajeto (quando sem sessão) OU Retomar Trajeto (quando com sessão) */}
                {!hasSession ? (
                  <Button
                    type="button"
                    disabled={!canIniciarTrajeto}
                    onClick={() => handleOpenUsageDialog('Início de Trajeto')}
                    className={`h-auto py-3 px-3 sm:px-4 font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm rounded-xl text-center transition-transform active:scale-95 ${
                      canIniciarTrajeto
                        ? 'bg-blue-600 hover:bg-blue-500 text-white ring-2 ring-white/20'
                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                    }`}
                  >
                    <div className="p-2 rounded-lg bg-white/20 text-white">
                      <Play className="h-5 w-5 fill-white" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold leading-tight">
                      Iniciar Trajeto
                    </span>
                    <span className="text-[10px] text-blue-100 font-normal leading-tight hidden sm:block">
                      Km inicial + destino
                    </span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={!canRetomarTrajeto}
                    onClick={() =>
                      handleOpenUsageDialog('Início de Trajeto', activeSession.vehicle.id)
                    }
                    className={`h-auto py-3 px-3 sm:px-4 font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm rounded-xl text-center transition-transform active:scale-95 ${
                      canRetomarTrajeto
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-2 ring-white/20 animate-pulse'
                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                    }`}
                    title={
                      canRetomarTrajeto
                        ? 'Retomar trajeto para novo destino'
                        : 'Desligado durante perna ativa. Habilita após registrar chegada.'
                    }
                  >
                    <div className="p-2 rounded-lg bg-white/20 text-white">
                      <Play className="h-5 w-5 fill-white" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold leading-tight">
                      Retomar Trajeto
                    </span>
                    <span className="text-[10px] text-indigo-100 font-normal leading-tight hidden sm:block">
                      {canRetomarTrajeto ? 'Nova perna / destino' : 'Aguardando chegada'}
                    </span>
                  </Button>
                )}

                {/* 2. Registrar Chegada */}
                <Button
                  type="button"
                  disabled={!canRegistrarChegada}
                  onClick={() => handleOpenUsageDialog('Chegada a Destino')}
                  className={`h-auto py-3 px-3 sm:px-4 font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm rounded-xl text-center transition-transform active:scale-95 ${
                    canRegistrarChegada
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                  }`}
                  title={
                    !hasSession
                      ? 'Desligado: inicie um trajeto primeiro'
                      : isChegadaLast
                        ? 'Chegada já registrada neste ponto'
                        : 'Registrar chegada no destino'
                  }
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white">
                    <Navigation className="h-5 w-5" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold leading-tight">
                    Registrar Chegada
                  </span>
                  <span className="text-[10px] text-amber-100 font-normal leading-tight hidden sm:block">
                    {canRegistrarChegada
                      ? `Destino (${activeSession?.vehicle.placa})`
                      : !hasSession
                        ? 'Inicie o trajeto primeiro'
                        : 'Chegada já marcada'}
                  </span>
                </Button>

                {/* 3. Finalizar Trajeto */}
                <Button
                  type="button"
                  disabled={!canFinalizarTrajeto}
                  onClick={() => handleOpenUsageDialog('Fim de Trajeto')}
                  className={`h-auto py-3 px-3 sm:px-4 font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm rounded-xl text-center transition-transform active:scale-95 ${
                    canFinalizarTrajeto
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-50'
                  }`}
                  title={
                    !hasSession
                      ? 'Desligado: nenhum trajeto em andamento'
                      : 'Finalizar trajeto e liberar veículo'
                  }
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold leading-tight">
                    Finalizar Trajeto
                  </span>
                  <span className="text-[10px] text-emerald-100 font-normal leading-tight hidden sm:block">
                    {canFinalizarTrajeto
                      ? `Liberar ${activeSession?.vehicle.placa}`
                      : 'Sem trajeto ativo'}
                  </span>
                </Button>

                {/* 4. Abastecer */}
                <Button
                  type="button"
                  onClick={() => handleOpenRefuelDialog()}
                  className="h-auto py-3 px-3 sm:px-4 bg-gradient-to-r from-orange-600 to-amber-700 hover:from-orange-500 hover:to-amber-600 text-white font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm rounded-xl text-center transition-transform active:scale-95"
                >
                  <div className="p-2 rounded-lg bg-white/20 text-white">
                    <Fuel className="h-5 w-5" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold leading-tight">Abastecer</span>
                  <span className="text-[10px] text-orange-100 font-normal leading-tight hidden sm:block">
                    {activeSession
                      ? `Direto p/ ${activeSession.vehicle.placa}`
                      : 'Km, R$, L e foto recibo'}
                  </span>
                </Button>
              </div>
            )
          })()}
        </CardContent>
      </Card>

      {/* KPI Cards Rápidos: Gestão vê histórico/custos completos; Técnico comum vê apenas essencial operacional (frota e disponibilidade) */}
      {isGestao ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Frota Ativa</div>
                <div className="text-xl font-black text-slate-900">{vehicles.length} veículos</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {timeline.length} logs registrados
                </div>
              </div>
              <Car className="h-7 w-7 text-blue-900/30" />
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  Custo Desloc. Projetos (OS)
                </div>
                <div className="text-lg font-black text-indigo-900">
                  {formatCurrency(custoDeslocamentoProjetos)}
                </div>
                <div className="text-[10px] text-indigo-700 mt-0.5 font-medium">
                  Alocado em projetos de OS
                </div>
              </div>
              <History className="h-7 w-7 text-indigo-600/30" />
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  Deslocamento Operacional
                </div>
                <div className="text-lg font-bold text-amber-900">
                  {formatCurrency(custoDeslocamentoOperacional)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {totalKmSegmentos} km apontados
                </div>
              </div>
              <Fuel className="h-7 w-7 text-amber-600/30" />
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Combustível Total</div>
                <div className="text-lg font-bold text-slate-900">
                  {formatCurrency(gastosCombustivel)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Geral despesas: {formatCurrency(totalGastos)}
                </div>
              </div>
              <Wrench className="h-7 w-7 text-slate-600/30" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Frota Cadastrada</div>
                <div className="text-xl font-black text-slate-900">{vehicles.length} veículos</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Veículos da empresa</div>
              </div>
              <Car className="h-7 w-7 text-blue-900/30" />
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Disponíveis p/ Uso</div>
                <div className="text-xl font-bold text-emerald-700">
                  {vehicles.filter((v) => v.status === 'Disponível').length} livres
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Prontos para trajeto</div>
              </div>
              <CheckCircle2 className="h-7 w-7 text-emerald-600/30" />
            </CardContent>
          </Card>

          <Card className="border-slate-200 col-span-2 md:col-span-1">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Em Uso / Campo</div>
                <div className="text-xl font-bold text-blue-800">
                  {vehicles.filter((v) => v.status === 'Em Uso').length} em rota
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {activeSession ? 'Você está em trajeto' : 'Nenhum trajeto seu ativo'}
                </div>
              </div>
              <Navigation className="h-7 w-7 text-blue-600/30" />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Abas de Navegação */}
      <Tabs
        value={activeTab}
        onValueChange={(val: any) => setActiveTab(val)}
        className="w-full space-y-4"
      >
        <TabsList className="bg-slate-100 p-1 w-full sm:w-auto flex">
          {/* Somente a Gestão tem acesso ao Diário de Bordo / Histórico completo */}
          {isGestao && (
            <TabsTrigger value="diario" className="text-xs flex-1 sm:flex-none">
              <History className="h-3.5 w-3.5 mr-1" /> Diário de Bordo ({timeline.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="veiculos" className="text-xs flex-1 sm:flex-none">
            <Car className="h-3.5 w-3.5 mr-1" /> Veículos da Frota ({vehicles.length})
          </TabsTrigger>
          <TabsTrigger value="despesas" className="text-xs flex-1 sm:flex-none">
            <Fuel className="h-3.5 w-3.5 mr-1" /> Gastos Gerais ({expenses.length})
          </TabsTrigger>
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
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-base text-blue-950">
                          {v.placa}
                        </span>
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
                      </div>
                      <h4 className="font-semibold text-slate-900 text-sm mt-0.5">
                        {v.marca_modelo}{' '}
                        <span className="text-slate-500 font-normal">({v.ano})</span>
                      </h4>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <Badge
                        variant="outline"
                        className="font-medium text-xs bg-slate-50 border-slate-300 text-slate-700"
                      >
                        {v.tipo || 'Hatch'}
                      </Badge>
                      {v.categoria_propriedade === 'Particular' && (
                        <Badge
                          variant="outline"
                          className="border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-semibold"
                        >
                          Particular
                        </Badge>
                      )}
                      {v.categoria_propriedade === 'Alugado' && (
                        <Badge
                          variant="outline"
                          className="border-violet-300 bg-violet-50 text-violet-800 text-[10px] font-semibold"
                        >
                          Alugado
                        </Badge>
                      )}
                      {v.categoria_propriedade === 'Leasing' && (
                        <Badge
                          variant="outline"
                          className="border-teal-300 bg-teal-50 text-teal-800 text-[10px] font-semibold"
                        >
                          Leasing
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Detalhes Operacionais em Grid 2x2 com Toques Grandes */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
                    <div>
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Odômetro Atual
                      </span>
                      <strong className="font-mono text-slate-900 text-sm">
                        {v.km_atual ? `${v.km_atual.toLocaleString('pt-BR')} km` : '0 km'}
                      </strong>
                      {Boolean(v.km_base_odometro && v.km_base_odometro > 0) && (
                        <span className="text-[10px] text-slate-400 block font-mono">
                          Base: {v.km_base_odometro.toLocaleString('pt-BR')} km
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Combustível / Média
                      </span>
                      <span className="font-medium text-slate-800">{v.combustivel_padrao}</span>
                      {stat && stat.mediaKmL !== null ? (
                        <span className="text-[10px] font-mono font-bold text-emerald-800 block">
                          {stat.mediaKmL} km/l ({stat.abastecimentosCount} abst.)
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 block">— sem média</span>
                      )}
                    </div>

                    {/* Status de Em Uso com Condutor */}
                    {v.status === 'Em Uso' && (
                      <div className="col-span-2 pt-1 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Condutor no momento:</span>
                        <span className="font-bold text-blue-900">
                          {isEmUsoComigo
                            ? 'Você (em trajeto)'
                            : v.expand?.usuario_em_uso?.name ||
                              v.expand?.usuario_em_uso?.email ||
                              'Em uso por terceiro'}
                        </span>
                      </div>
                    )}

                    {/* Seguro e Apólice */}
                    <div className="col-span-2 pt-1 border-t border-slate-200/60">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Seguro & Apólice
                      </span>
                      {!ins.hasInsurance ? (
                        <span className="text-slate-400 text-[11px]">
                          {v.categoria_propriedade === 'Particular'
                            ? 'Particular (isento de apólice)'
                            : 'Sem seguro cadastrado'}
                        </span>
                      ) : (
                        <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
                          <div className="flex items-center gap-1.5">
                            {ins.isVencido ? (
                              <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-bold">
                                Vencido
                              </Badge>
                            ) : ins.isAlerta30Dias ? (
                              <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] font-bold">
                                Vencendo
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-medium">
                                Ativo
                              </Badge>
                            )}
                            <span className="font-semibold text-slate-900 text-xs">
                              {ins.seguradora || 'Seguradora'}
                            </span>
                          </div>
                          {ins.validadeStr && (
                            <span className="text-[10px] font-mono text-slate-500">
                              Validade: {formatDate(ins.validadeStr)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ações Rápidas Mobile com Alvos Táteis ≥44px */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {/* Botão Usar / Finalizar */}
                    {isEmUsoComigo ? (
                      <Button
                        type="button"
                        onClick={() => handleOpenUsageDialog('Fim de Trajeto', v.id)}
                        className={`h-11 ${MOBILE_TOUCH_TARGET} bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 rounded-lg active:scale-95 transition-transform`}
                      >
                        <CheckCircle2 className="h-4 w-4" /> Finalizar Trajeto
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={isUsarDisabled}
                        onClick={() => handleOpenUsageDialog('Início de Trajeto', v.id)}
                        className={`h-11 ${MOBILE_TOUCH_TARGET} bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        <Play className="h-4 w-4 fill-current" /> Iniciar Trajeto
                      </Button>
                    )}

                    {/* Botão Abastecer */}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleOpenRefuelDialog(v.id)}
                      className={`h-11 ${MOBILE_TOUCH_TARGET} border-amber-300 text-amber-900 hover:bg-amber-50 font-bold text-xs flex items-center justify-center gap-1.5 rounded-lg active:scale-95 transition-transform`}
                    >
                      <Fuel className="h-4 w-4 text-amber-600" /> Abastecer
                    </Button>

                    {/* Ações de Gestão (Zerar Km e Editar) quando autorizado */}
                    {canManage && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleOpenResetOdometerDialog(v)}
                          className={`h-10 ${MOBILE_TOUCH_TARGET} border-slate-300 text-slate-700 hover:bg-slate-100 font-medium text-xs flex items-center justify-center gap-1 rounded-lg`}
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-slate-500" /> Zerar Km
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleOpenVehicleDialog(v)}
                          className={`h-10 ${MOBILE_TOUCH_TARGET} border-slate-300 text-slate-800 hover:bg-slate-100 font-semibold text-xs flex items-center justify-center gap-1 rounded-lg`}
                        >
                          Editar Cadastro
                        </Button>
                      </>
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

          {/* VISÃO MOBILE-FIRST (<1024px): CARDS VERTICAIS ERGONÔMICOS */}
          <div className="block lg:hidden space-y-3">
            {expenses.map((e) => (
              <Card key={`mobile-exp-${e.id}`} className={MOBILE_CARD_CLASS}>
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <span className="font-mono font-bold text-blue-950 text-sm">
                      {e.expand?.veiculo?.placa || 'Sem Placa'}
                    </span>
                    <span className="text-[11px] text-slate-500 block font-mono">
                      {formatDate(e.data)}
                    </span>
                  </div>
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
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-800 leading-snug">{e.descricao}</p>
                  {e.fornecedor && (
                    <span className="text-[11px] text-slate-500 block">
                      Fornecedor: {e.fornecedor}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="font-mono text-slate-500">
                    {e.km_registro ? `${e.km_registro} km` : ''}
                    {e.litros ? ` (${e.litros} L)` : ''}
                  </span>
                  <span className="font-mono font-black text-slate-900 text-sm">
                    {formatCurrency(e.valor)}
                  </span>
                </div>
              </Card>
            ))}

            {expenses.length === 0 && (
              <Card className="p-6 text-center text-slate-400 text-xs">
                Nenhum registro de gasto registrado ainda.
              </Card>
            )}
          </div>
        </TabsContent>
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

      {/* BARRA FIXA MOBILE NO RODAPÉ (<1024px) PARA AÇÃO PRINCIPAL RÁPIDA */}
      <MobileStickyBottomBar>
        {activeSession ? (
          <Button
            type="button"
            onClick={() => handleOpenUsageDialog('Chegada a Destino', activeSession.vehicle.id)}
            className={`w-full h-12 ${MOBILE_TOUCH_TARGET} bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm shadow-lg rounded-xl flex items-center justify-center gap-2`}
          >
            <Navigation className="h-5 w-5" />
            Registrar Chegada ({activeSession.vehicle.placa})
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => handleOpenUsageDialog('Início de Trajeto')}
            className={`w-full h-12 ${MOBILE_TOUCH_TARGET} bg-blue-900 hover:bg-blue-800 text-white font-bold text-sm shadow-lg rounded-xl flex items-center justify-center gap-2`}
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
