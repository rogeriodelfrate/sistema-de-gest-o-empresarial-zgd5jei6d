import React, { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Play,
  Navigation,
  CheckCircle2,
  Fuel,
  AlertTriangle,
  Camera,
  Trash2,
  Calendar,
  User,
  Car,
  FileText,
  Clock,
  Gauge,
  Receipt,
  Eye,
  Filter,
  Briefcase,
  Layers,
} from 'lucide-react'
import {
  CombinedTimelineItem,
  resolveFleetFileUrl,
  deleteVehicleUsageLog,
  deleteVehicleRefueling,
} from '@/services/vehicleFleetService'
import { VehicleModel, VehicleAvariaPonto, VehicleUsageLogModel } from '@/types/erp'
import VehicleDamageDiagram from '@/components/fleet/VehicleDamageDiagram'
import { SinistroProcedureModal } from '@/components/fleet/SinistroProcedureModal'
import { ShieldAlert, Paperclip, Download, ExternalLink } from 'lucide-react'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import {
  FleetAvariaAnexo,
  CATEGORIA_LABELS,
  resolveAvariaAnexoUrl,
  listAvariaAnexosByUsageLog,
  listAvariaAnexosCountByUsageLogs,
} from '@/services/fleetDamageAttachmentService'
import {
  KnownLocation,
  fetchAllKnownLocations,
  formatDistance,
} from '@/services/geolocationService'
import LocationChip from '@/components/common/LocationChip'
import { useToast } from '@/hooks/use-toast'
import { sortByNome } from '@/lib/sortUtils'

interface VehicleTimelineViewProps {
  timeline: CombinedTimelineItem[]
  vehicles: VehicleModel[]
  selectedVehicleId: string
  onSelectVehicleId: (id: string) => void
  onRefresh: () => void
  canManage: boolean // Admin ou Gestor
  currentUserId?: string
}

export default function VehicleTimelineView({
  timeline,
  vehicles,
  selectedVehicleId,
  onSelectVehicleId,
  onRefresh,
  canManage,
  currentUserId,
}: VehicleTimelineViewProps) {
  const { toast } = useToast()

  // Filtro de funcionário / somente meus
  const [filterMineOnly, setFilterMineOnly] = useState(false)
  const [filterType, setFilterType] = useState<string>('todos')

  // Visualizador de foto expandida (avarias ou recibo)
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false)
  const [activePhotoUrl, setActivePhotoUrl] = useState<string>('')
  const [activePhotoTitle, setActivePhotoTitle] = useState<string>('')

  // Locais conhecidos para cruzamento na timeline
  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])

  // Contagem de anexos por log de uso
  const [anexosCounts, setAnexosCounts] = useState<Record<string, number>>({})

  // Modal para detalhar e listar anexos do evento de avaria/sinistro
  const [anexosModalOpen, setAnexosModalOpen] = useState(false)
  const [selectedAnexosLog, setSelectedAnexosLog] = useState<CombinedTimelineItem | null>(null)
  const [loadingAnexos, setLoadingAnexos] = useState(false)
  const [logAnexosList, setLogAnexosList] = useState<FleetAvariaAnexo[]>([])

  useEffect(() => {
    let isMounted = true
    fetchAllKnownLocations().then((locs) => {
      if (isMounted) setKnownLocations(locs)
    })
    return () => {
      isMounted = false
    }
  }, [])

  // Carregar contagem de anexos para os logs de uso que têm avaria ou sinistro
  useEffect(() => {
    let isMounted = true
    const usageLogIds = timeline
      .filter(
        (i) =>
          i.source === 'usage' && (i.houve_avaria || i.is_sinistro || i.tipo_avaria === 'sinistro'),
      )
      .map((i) => i.id)

    if (usageLogIds.length === 0) {
      setAnexosCounts({})
      return
    }

    listAvariaAnexosCountByUsageLogs(usageLogIds)
      .then((counts) => {
        if (isMounted) setAnexosCounts(counts)
      })
      .catch((err) => {
        console.warn('Erro ao carregar contagem de anexos na timeline:', err)
      })

    return () => {
      isMounted = false
    }
  }, [timeline])

  // Abrir modal de listagem de anexos da avaria
  const handleOpenAnexos = async (item: CombinedTimelineItem) => {
    setSelectedAnexosLog(item)
    setAnexosModalOpen(true)
    setLoadingAnexos(true)
    try {
      const anexos = await listAvariaAnexosByUsageLog(item.id)
      setLogAnexosList(anexos)
    } catch (err) {
      console.warn('Erro ao carregar lista de anexos:', err)
      setLogAnexosList([])
    } finally {
      setLoadingAnexos(false)
    }
  }

  const handleOpenPhoto = (url: string, title: string) => {
    setActivePhotoUrl(url)
    setActivePhotoTitle(title)
    setPhotoViewerOpen(true)
  }

  const handleDeleteItem = async (item: CombinedTimelineItem) => {
    if (!confirm('Deseja realmente excluir este registro do histórico de uso?')) {
      return
    }

    try {
      if (item.source === 'usage') {
        await deleteVehicleUsageLog(item.id)
      } else {
        await deleteVehicleRefueling(item.id)
      }
      toast({ title: 'Registro excluído com sucesso.' })
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: err?.message || 'Falha na exclusão do registro.',
        variant: 'destructive',
      })
    }
  }

  // Subfiltro para avarias pendentes vs consertadas
  const [avariaStatusFilter, setAvariaStatusFilter] = React.useState<
    'todas' | 'pendentes' | 'consertadas'
  >('todas')

  // Estado do diálogo de marcar/editar conserto
  const [consertoModalOpen, setConsertoModalOpen] = React.useState(false)
  const [selectedAvariaItem, setSelectedAvariaItem] = React.useState<CombinedTimelineItem | null>(
    null,
  )
  const [sinistroModalOpen, setSinistroModalOpen] = React.useState(false)
  const [selectedSinistroLog, setSelectedSinistroLog] = React.useState<VehicleUsageLogModel | null>(
    null,
  )
  const [consertoForm, setConsertoForm] = React.useState({
    data: new Date().toISOString().split('T')[0],
    descricao: '',
    custo: '',
    responsavel: '',
  })
  const [submittingConserto, setSubmittingConserto] = React.useState(false)

  const handleOpenConsertoModal = (item: CombinedTimelineItem) => {
    setSelectedAvariaItem(item)
    setConsertoForm({
      data: item.conserto_data
        ? item.conserto_data.split('T')[0]
        : new Date().toISOString().split('T')[0],
      descricao: item.conserto_descricao || '',
      custo:
        item.conserto_custo != null && item.conserto_custo > 0 ? String(item.conserto_custo) : '',
      responsavel: item.conserto_responsavel || (currentUserId ? '' : ''),
    })
    setConsertoModalOpen(true)
  }

  const handleSaveConserto = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAvariaItem) return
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
      const { markVehicleDamageRepaired } = await import('@/services/vehicleFleetService')
      await markVehicleDamageRepaired({
        logId: selectedAvariaItem.id,
        data: consertoForm.data,
        descricao: consertoForm.descricao,
        custo: consertoForm.custo ? parseFloat(consertoForm.custo) : 0,
        responsavel: consertoForm.responsavel,
      })
      toast({
        title: 'Conserto registrado!',
        description: 'A avaria foi marcada como consertada com sucesso.',
      })
      setConsertoModalOpen(false)
      setSelectedAvariaItem(null)
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar conserto',
        description: err?.message || 'Falha ao registrar conserto da avaria.',
        variant: 'destructive',
      })
    } finally {
      setSubmittingConserto(false)
    }
  }

  const handleUnmarkConserto = async (item: CombinedTimelineItem) => {
    if (!confirm('Deseja reabrir esta avaria e desmarcar o conserto?')) return
    try {
      const { unmarkVehicleDamageRepaired } = await import('@/services/vehicleFleetService')
      await unmarkVehicleDamageRepaired(item.id)
      toast({
        title: 'Avaria reaberta',
        description: 'O conserto foi desmarcado e a avaria voltou para pendente.',
      })
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao desmarcar conserto',
        description: err?.message || 'Falha ao desmarcar conserto.',
        variant: 'destructive',
      })
    }
  }

  // Filtragem
  const filteredTimeline = timeline.filter((item) => {
    if (selectedVehicleId && selectedVehicleId !== 'todos') {
      if (item.veiculoId !== selectedVehicleId) return false
    }
    if (filterMineOnly && currentUserId) {
      if (item.usuarioId !== currentUserId) return false
    }
    if (filterType === 'trajetos') {
      if (item.source !== 'usage') return false
    } else if (filterType === 'avarias') {
      if (item.source !== 'usage' || !item.houve_avaria) return false
      if (avariaStatusFilter === 'pendentes' && item.conserto_realizado === true) return false
      if (avariaStatusFilter === 'consertadas' && item.conserto_realizado !== true) return false
    } else if (filterType === 'abastecimentos') {
      if (item.source !== 'refueling') return false
    } else if (filterType === 'divergencias') {
      if (!item.divergencia_detectada) return false
    }
    return true
  })

  // Contadores para badges dos filtros
  const totalTrajetos = timeline.filter((i) => i.source === 'usage').length
  const totalAvarias = timeline.filter((i) => i.source === 'usage' && i.houve_avaria).length
  const totalAvariasPendentes = timeline.filter(
    (i) => i.source === 'usage' && i.houve_avaria && i.conserto_realizado !== true,
  ).length
  const totalAvariasConsertadas = timeline.filter(
    (i) => i.source === 'usage' && i.houve_avaria && i.conserto_realizado === true,
  ).length
  const totalAbastecimentos = timeline.filter((i) => i.source === 'refueling').length
  const totalDivergencias = timeline.filter((i) => i.divergencia_detectada).length

  // Lista de veículos ordenada com segurança e resiliência
  const sortedVehicles = React.useMemo(
    () =>
      sortByNome(vehicles, (v) => {
        const label = `${v?.marca_modelo || ''} ${v?.placa || ''}`.trim()
        return label || v?.placa || 'Veículo'
      }),
    [vehicles],
  )

  return (
    <div className="space-y-4">
      {/* Barra de Filtros Mobile-First */}
      <Card className="border-slate-200 shadow-xs">
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {/* Seletor de Veículo */}
              <div className="w-full sm:w-64">
                <Select value={selectedVehicleId} onValueChange={onSelectVehicleId}>
                  <SelectTrigger className="h-12 lg:h-9 text-base lg:text-xs">
                    <SelectValue placeholder="Todos os veículos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos" className="text-base lg:text-xs">
                      Todos os Veículos da Frota
                    </SelectItem>
                    {sortedVehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id} className="text-base lg:text-xs">
                        <span className="font-mono font-bold text-blue-900">{v.placa}</span> —{' '}
                        {v.marca_modelo || 'Veículo'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Botão "Meus Registros" */}
              <Button
                type="button"
                variant={filterMineOnly ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilterMineOnly(!filterMineOnly)}
                className={`text-sm lg:text-xs min-h-[48px] lg:min-h-0 h-12 lg:h-9 ${
                  filterMineOnly
                    ? 'bg-blue-900 hover:bg-blue-950 text-white font-bold'
                    : 'text-slate-700'
                }`}
              >
                <User className="h-4 w-4 lg:h-3.5 lg:w-3.5 mr-1.5" />
                {filterMineOnly ? 'Meus Registros' : 'Filtrar Meus'}
              </Button>
            </div>

            {/* Totalizador de itens */}
            <div className="text-right text-sm lg:text-xs text-slate-500 font-medium shrink-0">
              {filteredTimeline.length} de {timeline.length} registro(s)
            </div>
          </div>

          {/* Abas rápidas por tipo de evento */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-sm lg:text-xs no-scrollbar">
            <button
              type="button"
              onClick={() => setFilterType('todos')}
              className={`px-3.5 py-2 lg:px-3 lg:py-1.5 min-h-[40px] lg:min-h-0 rounded-full text-sm lg:text-xs font-semibold whitespace-nowrap transition-all ${
                filterType === 'todos'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos ({timeline.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('trajetos')}
              className={`px-3.5 py-2 lg:px-3 lg:py-1.5 min-h-[40px] lg:min-h-0 rounded-full text-sm lg:text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                filterType === 'trajetos'
                  ? 'bg-blue-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Navigation className="h-3.5 w-3.5" /> Trajetos ({totalTrajetos})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('avarias')}
              className={`px-3.5 py-2 lg:px-3 lg:py-1.5 min-h-[40px] lg:min-h-0 rounded-full text-sm lg:text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                filterType === 'avarias'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" /> Avarias ({totalAvarias})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('abastecimentos')}
              className={`px-3.5 py-2 lg:px-3 lg:py-1.5 min-h-[40px] lg:min-h-0 rounded-full text-sm lg:text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                filterType === 'abastecimentos'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Fuel className="h-3.5 w-3.5" /> Abastecimentos ({totalAbastecimentos})
            </button>
            {totalDivergencias > 0 && (
              <button
                type="button"
                onClick={() => setFilterType('divergencias')}
                className={`px-3.5 py-2 lg:px-3 lg:py-1.5 min-h-[40px] lg:min-h-0 rounded-full text-sm lg:text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  filterType === 'divergencias'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" /> Divergências ({totalDivergencias})
              </button>
            )}
          </div>

          {/* Subfiltro de Avarias: Pendentes vs Consertadas */}
          {filterType === 'avarias' && (
            <div className="pt-2 border-t border-slate-100 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-500">Status da avaria:</span>
              <button
                type="button"
                onClick={() => setAvariaStatusFilter('todas')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                  avariaStatusFilter === 'todas'
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Todas ({totalAvarias})
              </button>
              <button
                type="button"
                onClick={() => setAvariaStatusFilter('pendentes')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 ${
                  avariaStatusFilter === 'pendentes'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                <AlertTriangle className="h-3 w-3" /> Avarias Pendentes ({totalAvariasPendentes})
              </button>
              <button
                type="button"
                onClick={() => setAvariaStatusFilter('consertadas')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 ${
                  avariaStatusFilter === 'consertadas'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> Avarias Consertadas ({totalAvariasConsertadas})
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Linha do Tempo Cronológica */}
      {filteredTimeline.length === 0 ? (
        <Card className="border-slate-200 border-dashed">
          <CardContent className="p-8 text-center space-y-2">
            <Car className="h-10 w-10 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700">Nenhum registro encontrado</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Use os botões de ação acima para iniciar um trajeto, atualizar o odômetro no destino
              ou registrar um abastecimento.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="relative pl-4 sm:pl-6 space-y-4 before:absolute before:left-[17px] sm:before:left-[25px] before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
          {filteredTimeline.map((item) => {
            const isUsage = item.source === 'usage'
            const isInicio = item.tipo_registro === 'Início de Trajeto'
            const isDestino = item.tipo_registro === 'Chegada a Destino'
            const isFim = item.tipo_registro === 'Fim de Trajeto'
            const isRefuel = item.source === 'refueling'

            // Configuração do nó da timeline
            let nodeBg = 'bg-blue-600 text-white'
            let NodeIcon = Play
            if (isDestino) {
              nodeBg = 'bg-amber-600 text-white'
              NodeIcon = Navigation
            } else if (isFim) {
              nodeBg = 'bg-emerald-600 text-white'
              NodeIcon = CheckCircle2
            } else if (isRefuel) {
              nodeBg = 'bg-amber-700 text-white'
              NodeIcon = Fuel
            }

            return (
              <div key={item.id} className="relative flex items-start gap-3">
                {/* Ícone na timeline */}
                <div
                  className={`relative z-10 w-8 h-8 rounded-full ${nodeBg} flex items-center justify-center shadow-xs shrink-0 ring-4 ring-white`}
                >
                  <NodeIcon className="h-4 w-4" />
                </div>

                {/* Card de Conteúdo do Registro */}
                <Card className="flex-1 border-slate-200 shadow-xs hover:border-slate-300 transition-all">
                  <CardContent className="p-3 sm:p-4 space-y-2.5">
                    {/* Header do Card: Tipo, Veículo, Km e Data */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isUsage && (
                          <Badge
                            className={
                              isInicio
                                ? 'bg-blue-100 text-blue-900 border-blue-200'
                                : isDestino
                                  ? 'bg-amber-100 text-amber-900 border-amber-200'
                                  : 'bg-emerald-100 text-emerald-900 border-emerald-200'
                            }
                          >
                            {item.tipo_registro}
                          </Badge>
                        )}
                        {isRefuel && (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-200">
                            Abastecimento • {item.tipo_combustivel}
                          </Badge>
                        )}
                        <span className="font-mono font-bold text-xs text-blue-950">
                          {item.veiculoPlaca}
                        </span>
                        {item.veiculoModelo && (
                          <span className="text-xs text-slate-500 hidden sm:inline">
                            ({item.veiculoModelo})
                          </span>
                        )}

                        {/* Localização Geocodificada Cruzada no Início ou Fim de Trajeto */}
                        {isUsage && (
                          <span className="inline-flex items-center">
                            <LocationChip
                              latitude={item.latitude}
                              longitude={item.longitude}
                              semGeolocalizacao={item.sem_geolocalizacao}
                              accuracy={item.localizacao_precisao}
                              knownLocations={knownLocations}
                            />
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono font-bold text-slate-900 text-xs flex items-center gap-1">
                          <Gauge className="h-3.5 w-3.5 text-blue-900" />
                          {item.km.toLocaleString('pt-BR')} km
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(item.data_hora)}
                        </span>
                      </div>
                    </div>

                    {/* Linha do Usuário Responsável */}
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 text-slate-700">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span>Técnico / Responsável:</span>
                        <strong className="text-slate-900">{item.usuarioNome}</strong>
                      </div>

                      {/* Botão de Excluir (somente Admin/Gestor) */}
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteItem(item)}
                          className="h-6 px-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-[11px]"
                          title="Excluir registro (permissão de gestão)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    {/* Detalhes de Destino Declarado e Vínculo com OS */}
                    {isUsage && (item.destino || item.os_numero || item.os_vinculada) && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 p-2.5 rounded-lg space-y-1.5">
                        {item.destino && (
                          <div className="flex items-start gap-1.5">
                            <Navigation className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold text-slate-800">
                                Destino Declarado:
                              </span>{' '}
                              <span className="text-slate-900 font-medium">{item.destino}</span>
                              {item.destino_conhecido_tipo &&
                                item.destino_conhecido_tipo !== 'outro' && (
                                  <Badge
                                    variant="outline"
                                    className={`ml-1.5 text-[10px] py-0 px-1.5 ${
                                      item.destino_conhecido_id?.startsWith('cliente_unidade_') ||
                                      item.destino?.includes('—')
                                        ? 'bg-teal-100 text-teal-800 border-teal-300 font-semibold'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    {item.destino_conhecido_tipo === 'empresa'
                                      ? 'Sede'
                                      : item.destino_conhecido_id?.startsWith('cliente_unidade_')
                                        ? 'Unidade'
                                        : item.destino_conhecido_tipo === 'cliente'
                                          ? 'Cliente'
                                          : item.destino_conhecido_tipo === 'fornecedor'
                                            ? 'Fornecedor'
                                            : 'Residência'}
                                  </Badge>
                                )}
                            </div>
                          </div>
                        )}

                        {/* Justificativa de Chegada Divergente */}
                        {item.justificativa_chegada && (
                          <div className="bg-amber-50 border border-amber-300 rounded-lg p-2.5 space-y-1.5 mt-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                                <span>Chegada com Coordenadas Divergentes do Destino</span>
                              </div>
                              <Badge className="bg-amber-700 text-white border-0 text-[10px]">
                                {item.justificativa_chegada}
                              </Badge>
                            </div>
                            {item.distancia_destino_metros != null && (
                              <div className="text-[11px] text-amber-900">
                                Distância até o destino planejado:{' '}
                                <strong>~{formatDistance(item.distancia_destino_metros)}</strong>
                              </div>
                            )}
                            {item.justificativa_texto && (
                              <div className="text-xs text-slate-800 italic bg-white/80 p-1.5 rounded border border-amber-200">
                                Detalhamento: "{item.justificativa_texto}"
                              </div>
                            )}
                          </div>
                        )}

                        {/* PARTE 1: Auditoria de Divergência de Local / KM registrada na saída */}
                        {item.divergencia_detectada && (
                          <div className="bg-amber-50 border border-amber-300 rounded-lg p-2.5 space-y-2 mt-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                                <span>Divergência Registrada no Início do Trajeto</span>
                              </div>
                              <Badge className="bg-amber-700 text-white border-0 text-[10px]">
                                {item.divergencia_tipo === 'local_e_km'
                                  ? 'Local e Km Divergentes'
                                  : item.divergencia_tipo === 'local'
                                    ? 'Local Divergente'
                                    : 'Km Divergente'}
                              </Badge>
                            </div>

                            {/* Detalhe da divergência */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-800">
                              {(item.divergencia_km_anterior !== undefined ||
                                item.divergencia_km_informado !== undefined) && (
                                <div className="bg-white/80 p-2 rounded border border-amber-200">
                                  <span className="font-semibold text-slate-600 block">
                                    Quilometragem Comparada:
                                  </span>
                                  <span>
                                    Última Parada:{' '}
                                    <strong className="font-mono">
                                      {item.divergencia_km_anterior?.toLocaleString('pt-BR') || '-'}{' '}
                                      km
                                    </strong>
                                  </span>
                                  <br />
                                  <span>
                                    Informado na Partida:{' '}
                                    <strong className="font-mono text-amber-900">
                                      {item.divergencia_km_informado?.toLocaleString('pt-BR') ||
                                        '-'}{' '}
                                      km
                                    </strong>
                                  </span>
                                </div>
                              )}

                              {(item.divergencia_local_anterior ||
                                item.divergencia_local_informado) && (
                                <div className="bg-white/80 p-2 rounded border border-amber-200">
                                  <span className="font-semibold text-slate-600 block">
                                    Local Comparado:
                                  </span>
                                  <span className="truncate block">
                                    Última Parada: {item.divergencia_local_anterior || '-'}
                                  </span>
                                  <span className="text-amber-900 font-medium truncate block">
                                    Local Atual: {item.divergencia_local_informado || '-'}
                                  </span>
                                  {item.divergencia_distancia_metros ? (
                                    <span className="text-[10px] text-amber-700 font-bold block">
                                      Distância calculada: ~
                                      {formatDistance(item.divergencia_distancia_metros)}
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </div>

                            {/* Motivo apontado pelo técnico */}
                            <div className="bg-white p-2 rounded border border-amber-300 text-xs space-y-1">
                              <div className="flex items-center justify-between text-[11px] flex-wrap gap-1">
                                <span className="font-bold text-slate-800">
                                  Motivo Declarado pelo Técnico:
                                </span>
                                <Badge
                                  variant="outline"
                                  className="text-[10px] bg-amber-100 text-amber-900 border-amber-300 font-bold"
                                >
                                  {item.divergencia_motivo_codigo || 'NÃO ESPECIFICADO'}
                                </Badge>
                              </div>
                              {item.divergencia_motivo_outro && (
                                <p className="text-slate-800 italic bg-amber-50/50 p-1.5 rounded text-[11px] border border-amber-100">
                                  "{item.divergencia_motivo_outro}"
                                </p>
                              )}
                              <div className="text-[10px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
                                <span>
                                  Respondido por: <strong>{item.usuarioNome}</strong>
                                </span>
                                {item.divergencia_respondida_em && (
                                  <span>em {formatDateTime(item.divergencia_respondida_em)}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Vínculo com Ordem de Serviço e Custo de Deslocamento */}
                        <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-slate-200/60 text-[11px]">
                          {item.os_numero || item.os_vinculada ? (
                            <div className="flex items-center gap-1.5 text-indigo-900 font-medium">
                              <Briefcase className="h-3.5 w-3.5 text-indigo-700" />
                              <span>Vinculada à OS:</span>
                              <strong className="font-mono bg-indigo-100 text-indigo-950 px-1.5 py-0.5 rounded">
                                {item.os_numero || 'OS Vinculada'}
                              </strong>
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px]">
                                Custo de Projeto
                              </Badge>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-slate-500">
                              <Layers className="h-3.5 w-3.5 text-slate-400" />
                              <span>Sem OS vinculada •</span>
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-slate-100 text-slate-700"
                              >
                                Custo Operacional
                              </Badge>
                            </div>
                          )}

                          {item.km_rodado_segmento && item.km_rodado_segmento > 0 ? (
                            <div className="font-mono text-slate-700">
                              <span>Segmento: </span>
                              <strong>{item.km_rodado_segmento} km</strong>
                              {item.custo_deslocamento && item.custo_deslocamento > 0 ? (
                                <span className="text-emerald-700 font-bold ml-1.5">
                                  ({formatCurrency(item.custo_deslocamento)})
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {/* Detalhes de Abastecimento (litros, valor, posto e recibo) */}
                    {isRefuel && (
                      <div className="bg-amber-50/60 border border-amber-200/80 rounded-lg p-3 space-y-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Valor Total</span>
                            <strong className="text-emerald-700 text-sm font-bold font-mono">
                              {formatCurrency(item.valor_total || 0)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Litros</span>
                            <strong className="text-slate-900 font-mono">{item.litros} L</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Preço Médio/L</span>
                            <span className="text-slate-700 font-mono">
                              {item.valor_total && item.litros
                                ? `R$ ${(item.valor_total / item.litros).toFixed(2)}`
                                : '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Posto</span>
                            <span className="text-slate-700 truncate block">
                              {item.posto_combustivel || 'Não informado'}
                            </span>
                          </div>
                        </div>

                        {item.observacoes && (
                          <div className="text-xs text-slate-600 italic border-t border-amber-200/60 pt-1.5">
                            "{item.observacoes}"
                          </div>
                        )}

                        {/* Foto do Recibo — thumbnail VISÍVEL + botão ampliar
                            (corrige "a foto do recibo não fica visível em
                            lugar nenhum" no abastecimento salvo) */}
                        {item.foto_recibo && (
                          <div className="pt-1 flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                const fullUrl = resolveFleetFileUrl(
                                  'vehicle_refuelings',
                                  item.id,
                                  item.foto_recibo!,
                                )
                                handleOpenPhoto(
                                  fullUrl,
                                  `Recibo de Abastecimento - ${item.veiculoPlaca}`,
                                )
                              }}
                              aria-label="Ampliar a foto do recibo do abastecimento"
                              className="shrink-0 rounded-lg overflow-hidden border border-amber-300 bg-white hover:ring-2 hover:ring-amber-400 transition-all"
                              title="Ampliar foto do recibo"
                            >
                              <img
                                src={resolveFleetFileUrl(
                                  'vehicle_refuelings',
                                  item.id,
                                  item.foto_recibo!,
                                )}
                                alt={`Recibo do abastecimento do veículo ${item.veiculoPlaca}`}
                                width={112}
                                height={84}
                                loading="lazy"
                                className="h-[84px] w-[112px] object-cover"
                              />
                            </button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const fullUrl = resolveFleetFileUrl(
                                  'vehicle_refuelings',
                                  item.id,
                                  item.foto_recibo!,
                                )
                                handleOpenPhoto(
                                  fullUrl,
                                  `Recibo de Abastecimento - ${item.veiculoPlaca}`,
                                )
                              }}
                              className="h-7 text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                            >
                              <Eye className="h-3 w-3 mr-1" /> Ampliar Foto do Recibo
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Detalhes de Avarias Relatadas */}
                    {isUsage &&
                      item.houve_avaria &&
                      (() => {
                        // Parser tolerante dos pontos gravados em avarias_pontos_json
                        let pontosList: VehicleAvariaPonto[] = []
                        if (Array.isArray(item.avarias_pontos_json)) {
                          pontosList = item.avarias_pontos_json
                        } else if (typeof item.avarias_pontos_json === 'string') {
                          try {
                            pontosList = JSON.parse(item.avarias_pontos_json)
                          } catch {
                            pontosList = []
                          }
                        }

                        const isSinistro =
                          item.tipo_avaria === 'sinistro' || Boolean(item.is_sinistro)
                        const isExterna =
                          !isSinistro &&
                          (item.tipo_avaria === 'externa' || (pontosList && pontosList.length > 0))
                        const isInterna = !isSinistro && item.tipo_avaria === 'interna'

                        return (
                          <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                                <span>
                                  {isSinistro
                                    ? 'Sinistro / Acidente Relatado'
                                    : 'Avaria Relatada no Trajeto'}
                                </span>
                                {item.conserto_realizado ? (
                                  <Badge className="bg-emerald-600 text-white border-0 text-[10px] flex items-center gap-1">
                                    <CheckCircle2 className="h-3 w-3" /> Conserto Concluído
                                  </Badge>
                                ) : (
                                  <Badge className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px]">
                                    Pendente de Reparo
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {item.tipo_avaria || item.is_sinistro ? (
                                  <div className="flex items-center gap-1.5">
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-bold ${
                                        isSinistro
                                          ? 'bg-rose-700 text-white border-rose-800'
                                          : isExterna
                                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                                            : 'bg-indigo-100 text-indigo-900 border-indigo-300'
                                      }`}
                                    >
                                      {isSinistro
                                        ? '🚨 Sinistro / Acidente'
                                        : isExterna
                                          ? '🚗 Avaria Externa'
                                          : '💺 Avaria Interna'}
                                    </Badge>
                                    {isSinistro && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                          setSelectedSinistroLog(
                                            item as unknown as VehicleUsageLogModel,
                                          )
                                          setSinistroModalOpen(true)
                                        }}
                                        className="h-6 px-2 text-[10px] bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 font-bold flex items-center gap-1"
                                      >
                                        <ShieldAlert className="h-3 w-3 text-rose-600" />
                                        Ficha Gestor
                                      </Button>
                                    )}
                                  </div>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] bg-slate-100 text-slate-700 border-slate-300"
                                  >
                                    Registro Geral
                                  </Badge>
                                )}

                                {/* Indicador e Botão de Anexos de Avaria / Sinistro (BO, orçamentos, vistorias) */}
                                {anexosCounts[item.id] > 0 ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenAnexos(item)}
                                    className="h-6 px-2 text-[10px] bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100 font-semibold flex items-center gap-1"
                                    title="Ver documentos anexados à ocorrência"
                                  >
                                    <Paperclip className="h-3 w-3 text-indigo-700" />
                                    <span>{anexosCounts[item.id]} anexo(s)</span>
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleOpenAnexos(item)}
                                    className="h-6 px-1.5 text-[10px] text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 flex items-center gap-1"
                                    title="Ver ou anexar documentos (BO, orçamentos, laudos)"
                                  >
                                    <Paperclip className="h-3 w-3" />
                                    <span>Anexos</span>
                                  </Button>
                                )}
                                {canManage &&
                                  (item.conserto_realizado ? (
                                    <div className="flex items-center gap-1">
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleOpenConsertoModal(item)}
                                        className="h-6 px-2 text-[10px] border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                                      >
                                        Editar Conserto
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleUnmarkConserto(item)}
                                        className="h-6 px-1.5 text-[10px] text-slate-500 hover:text-rose-600"
                                        title="Reabrir avaria"
                                      >
                                        Reabrir
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenConsertoModal(item)}
                                      className="h-6 px-2 text-[10px] bg-white border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-bold"
                                    >
                                      <CheckCircle2 className="h-3 w-3 mr-1" /> Marcar Conserto
                                      Realizado
                                    </Button>
                                  ))}
                              </div>
                            </div>

                            {/* Informações do Conserto Realizado */}
                            {item.conserto_realizado && (
                              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-xs space-y-1">
                                <div className="flex items-center justify-between flex-wrap gap-1">
                                  <span className="font-bold text-emerald-900 flex items-center gap-1">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                    Dados do Conserto Realizado:
                                  </span>
                                  {item.conserto_data && (
                                    <span className="text-[11px] text-emerald-800 font-mono">
                                      Data: {formatDate(item.conserto_data)}
                                    </span>
                                  )}
                                </div>
                                {item.conserto_descricao && (
                                  <p className="text-slate-800 text-[11px] bg-white/80 p-1.5 rounded border border-emerald-100 leading-snug">
                                    <strong>Descrição:</strong> {item.conserto_descricao}
                                  </p>
                                )}
                                <div className="flex items-center gap-4 text-[11px] text-emerald-950 flex-wrap pt-0.5">
                                  {item.conserto_custo != null && item.conserto_custo > 0 && (
                                    <span>
                                      <strong>Custo:</strong> {formatCurrency(item.conserto_custo)}
                                    </span>
                                  )}
                                  {item.conserto_responsavel && (
                                    <span>
                                      <strong>Responsável / Oficina:</strong>{' '}
                                      {item.conserto_responsavel}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Se for externa e tiver pontos: exibe diagrama em miniatura com os marcadores */}
                            {isExterna && pontosList.length > 0 && (
                              <div className="p-2.5 bg-white rounded-lg border border-rose-200/80 space-y-2">
                                <span className="text-[11px] font-bold text-slate-800 block">
                                  Localização no Veículo (Diagrama):
                                </span>
                                <div className="flex justify-center">
                                  <VehicleDamageDiagram
                                    pontos={pontosList}
                                    readOnly={true}
                                    compact={true}
                                    vehicleType={
                                      item.veiculoTipo ||
                                      (selectedVehicleId && selectedVehicleId !== 'todos'
                                        ? vehicles.find((v) => v.id === selectedVehicleId)?.tipo
                                        : vehicles.find((v) => v.id === item.veiculoId)?.tipo)
                                    }
                                    vehicleModel={item.veiculoModelo}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Observações / Descrição das avarias */}
                            {item.observacoes_avarias && (
                              <div className="space-y-0.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  {isSinistro ? 'Relato do Sinistro:' : 'Relato das Observações:'}
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap bg-white/70 p-2 rounded border border-rose-100">
                                  {item.observacoes_avarias}
                                </p>
                              </div>
                            )}

                            {/* Pessoas envolvidas (no sinistro) */}
                            {item.avaria_pessoas_envolvidas &&
                              item.avaria_pessoas_envolvidas.length > 0 && (
                                <div className="space-y-1 bg-white/80 p-2 rounded border border-rose-200">
                                  <span className="text-[11px] font-bold text-slate-800 block">
                                    Pessoas Envolvidas ({item.avaria_pessoas_envolvidas.length}):
                                  </span>
                                  <div className="space-y-1">
                                    {item.avaria_pessoas_envolvidas.map((pes, pI) => (
                                      <div
                                        key={pI}
                                        className="text-xs text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-0.5 bg-slate-50 p-1.5 rounded"
                                      >
                                        <span className="font-semibold text-slate-900">
                                          {pes.nome || `Pessoa #${pI + 1}`}
                                        </span>
                                        {pes.documento && (
                                          <span className="text-[11px] text-slate-600">
                                            Doc: {pes.documento}
                                          </span>
                                        )}
                                        {pes.cnh && (
                                          <span className="text-[11px] text-slate-600 font-mono">
                                            CNH: {pes.cnh}
                                          </span>
                                        )}
                                        {pes.telefone && (
                                          <span className="text-[11px] text-slate-600">
                                            Tel: {pes.telefone}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Veículos envolvidos (no sinistro) */}
                            {item.avaria_veiculos_envolvidos &&
                              item.avaria_veiculos_envolvidos.length > 0 && (
                                <div className="space-y-1 bg-white/80 p-2 rounded border border-rose-200">
                                  <span className="text-[11px] font-bold text-slate-800 block">
                                    Veículos Envolvidos (Outra Parte) (
                                    {item.avaria_veiculos_envolvidos.length}):
                                  </span>
                                  <div className="space-y-1">
                                    {item.avaria_veiculos_envolvidos.map((vei, vI) => (
                                      <div
                                        key={vI}
                                        className="text-xs text-slate-700 flex items-center gap-2 bg-slate-50 p-1.5 rounded"
                                      >
                                        <span className="font-semibold text-slate-900">
                                          {vei.modelo || `Veículo #${vI + 1}`}
                                        </span>
                                        {vei.placa && (
                                          <span className="font-mono font-bold text-blue-900 text-[11px] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                            {vei.placa}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Galeria de Fotos de Avarias */}
                            {item.fotos_avarias && item.fotos_avarias.length > 0 && (
                              <div className="pt-1 space-y-1.5">
                                <span className="text-[11px] font-semibold text-slate-700 block">
                                  Fotos Anexadas ({item.fotos_avarias.length}):
                                </span>
                                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                                  {item.fotos_avarias.map((filename, fIdx) => {
                                    const photoUrl = resolveFleetFileUrl(
                                      'vehicle_usage_logs',
                                      item.id,
                                      filename,
                                    )
                                    return (
                                      <div
                                        key={fIdx}
                                        onClick={() =>
                                          handleOpenPhoto(
                                            photoUrl,
                                            `Avaria #${fIdx + 1} - ${item.veiculoPlaca}`,
                                          )
                                        }
                                        className="relative w-16 h-16 rounded-md overflow-hidden border border-rose-300 bg-black/10 shrink-0 cursor-pointer hover:opacity-90 transition-all group"
                                      >
                                        <img
                                          src={photoUrl}
                                          alt={`Avaria ${fIdx + 1}`}
                                          className="w-full h-full object-cover"
                                        />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                                          <Eye className="h-4 w-4 text-white" />
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })()}

                    {/* Sem avarias */}
                    {isUsage && !item.houve_avaria && (
                      <div className="text-[11px] text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        <span>Sem novas avarias registradas.</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )
          })}
        </div>
      )}

      {/* Diálogo de Marcar / Editar Conserto de Avaria */}
      <Dialog open={consertoModalOpen} onOpenChange={setConsertoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Registrar Conserto de Avaria
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveConserto} className="space-y-3 pt-2">
            {selectedAvariaItem && (
              <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-800">
                  Veículo:{' '}
                  <span className="font-mono text-blue-900 font-bold">
                    {selectedAvariaItem.veiculoPlaca}
                  </span>{' '}
                  — {selectedAvariaItem.veiculoModelo}
                </div>
                <div className="text-[11px] text-slate-500">
                  Data do registro: {formatDateTime(selectedAvariaItem.data_hora)}
                </div>
                {selectedAvariaItem.observacoes_avarias && (
                  <div className="text-[11px] text-slate-700 italic border-l-2 border-slate-300 pl-2 mt-1">
                    "{selectedAvariaItem.observacoes_avarias}"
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

      {/* Ficha de Procedimentos do Sinistro */}
      <SinistroProcedureModal
        open={sinistroModalOpen}
        onOpenChange={setSinistroModalOpen}
        usageLog={selectedSinistroLog}
        canManage={canManage}
        currentUser={currentUserId ? { id: currentUserId, name: '' } : undefined}
        onProcedureUpdated={() => {
          onRefresh()
        }}
      />

      {/* Diálogo de Listagem e Download de Anexos da Avaria / Sinistro */}
      <Dialog open={anexosModalOpen} onOpenChange={setAnexosModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-indigo-700" />
              Documentos Anexados à Ocorrência
            </DialogTitle>
          </DialogHeader>

          {selectedAnexosLog && (
            <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-xs space-y-1">
              <div className="font-semibold text-slate-800 flex items-center justify-between">
                <span>
                  Viatura:{' '}
                  <strong className="font-mono text-blue-900">
                    {selectedAnexosLog.veiculoPlaca}
                  </strong>{' '}
                  ({selectedAnexosLog.veiculoModelo || 'Veículo'})
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  {formatDateTime(selectedAnexosLog.data_hora)}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Condutor: <strong>{selectedAnexosLog.usuarioNome || 'Não informado'}</strong>
              </p>
              {selectedAnexosLog.observacoes_avarias && (
                <p className="text-[11px] text-slate-500 italic truncate">
                  "{selectedAnexosLog.observacoes_avarias}"
                </p>
              )}
            </div>
          )}

          <div className="space-y-2 py-2 max-h-[360px] overflow-y-auto">
            {loadingAnexos ? (
              <div className="text-center py-6 text-xs text-slate-400">
                Carregando documentos anexados...
              </div>
            ) : logAnexosList.length === 0 ? (
              <div className="text-center py-6 border border-dashed border-slate-200 rounded-lg space-y-2">
                <Paperclip className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Nenhum anexo registrado diretamente nesta avaria
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  Documentos como Boletim de Ocorrência (BO), orçamentos de reparo, laudos e
                  comprovantes podem ser anexados na Ficha do Gestor do Sinistro.
                </p>
                {selectedAnexosLog &&
                  (selectedAnexosLog.tipo_avaria === 'sinistro' ||
                    selectedAnexosLog.is_sinistro) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAnexosModalOpen(false)
                        setSelectedSinistroLog(selectedAnexosLog as unknown as VehicleUsageLogModel)
                        setSinistroModalOpen(true)
                      }}
                      className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 mt-1"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 mr-1 text-rose-600" />
                      Abrir Ficha Gestor de Sinistro
                    </Button>
                  )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {logAnexosList.map((anexo) => {
                  const url = resolveAvariaAnexoUrl(anexo)
                  const categoriaLabel = CATEGORIA_LABELS[anexo.categoria] || 'Documento'
                  const tamanhoKb = anexo.tamanho_bytes
                    ? `${(anexo.tamanho_bytes / 1024).toFixed(1)} KB`
                    : null

                  return (
                    <div
                      key={anexo.id}
                      className="p-3 bg-white hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="p-2 rounded bg-indigo-50 text-indigo-700 shrink-0">
                          <Paperclip className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {anexo.titulo || anexo.nome_original || 'Documento'}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-500 mt-0.5">
                            <Badge
                              variant="outline"
                              className="text-[9px] px-1.5 py-0 bg-slate-100 text-slate-700 border-slate-200"
                            >
                              {categoriaLabel}
                            </Badge>
                            {tamanhoKb && <span>• {tamanhoKb}</span>}
                            <span>• {formatDateTime(anexo.created)}</span>
                            {anexo.usuario_nome && <span>• Por {anexo.usuario_nome}</span>}
                          </div>
                          {anexo.observacoes && (
                            <p className="text-[11px] text-slate-600 italic mt-1 line-clamp-2">
                              "{anexo.observacoes}"
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Abrir
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-400">Sem URL</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAnexosModalOpen(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Visualizador de Foto Expandida em Modal */}
      <Dialog open={photoViewerOpen} onOpenChange={setPhotoViewerOpen}>
        <DialogContent className="max-w-2xl p-0 overflow-hidden rounded-xl bg-slate-950 text-white">
          <DialogHeader className="p-3 bg-slate-900 border-b border-slate-800">
            <DialogTitle className="text-sm font-bold text-white">
              {activePhotoTitle || 'Visualizar Imagem'}
            </DialogTitle>
          </DialogHeader>
          <div className="p-4 flex items-center justify-center min-h-[300px] max-h-[75vh]">
            {activePhotoUrl ? (
              <img
                src={activePhotoUrl}
                alt="Foto"
                className="max-h-[70vh] max-w-full object-contain rounded-md"
              />
            ) : (
              <span className="text-xs text-slate-400">Imagem indisponível</span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
