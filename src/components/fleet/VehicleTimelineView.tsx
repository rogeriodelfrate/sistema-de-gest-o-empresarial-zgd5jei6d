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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
import { VehicleModel, VehicleAvariaPonto } from '@/types/erp'
import VehicleDamageDiagram from '@/components/fleet/VehicleDamageDiagram'
import { formatCurrency, formatDateTime } from '@/lib/formatters'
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

  useEffect(() => {
    let isMounted = true
    fetchAllKnownLocations().then((locs) => {
      if (isMounted) setKnownLocations(locs)
    })
    return () => {
      isMounted = false
    }
  }, [])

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
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Todos os veículos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os Veículos da Frota</SelectItem>
                    {sortedVehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id} className="text-xs">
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
                className={`text-xs h-9 ${
                  filterMineOnly
                    ? 'bg-blue-900 hover:bg-blue-950 text-white font-bold'
                    : 'text-slate-700'
                }`}
              >
                <User className="h-3.5 w-3.5 mr-1" />
                {filterMineOnly ? 'Mostrando Meus Registros' : 'Filtrar Meus Registros'}
              </Button>
            </div>

            {/* Totalizador de itens */}
            <div className="text-right text-xs text-slate-500 font-medium shrink-0">
              {filteredTimeline.length} de {timeline.length} registro(s)
            </div>
          </div>

          {/* Abas rápidas por tipo de evento */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
            <button
              type="button"
              onClick={() => setFilterType('todos')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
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
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1 ${
                filterType === 'trajetos'
                  ? 'bg-blue-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Navigation className="h-3 w-3" /> Trajetos ({totalTrajetos})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('avarias')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1 ${
                filterType === 'avarias'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <AlertTriangle className="h-3 w-3" /> Avarias com Fotos ({totalAvarias})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('abastecimentos')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1 ${
                filterType === 'abastecimentos'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Fuel className="h-3 w-3" /> Abastecimentos ({totalAbastecimentos})
            </button>
            {totalDivergencias > 0 && (
              <button
                type="button"
                onClick={() => setFilterType('divergencias')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1 ${
                  filterType === 'divergencias'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                }`}
              >
                <AlertTriangle className="h-3 w-3" /> Divergências ({totalDivergencias})
              </button>
            )}
          </div>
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

                        {/* Foto do Recibo */}
                        {item.foto_recibo && (
                          <div className="pt-1 flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-amber-950 flex items-center gap-1">
                              <Receipt className="h-3.5 w-3.5 text-amber-700" /> Comprovante /
                              Recibo:
                            </span>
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
                              <Eye className="h-3 w-3 mr-1" /> Ver Foto do Recibo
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

                        const isExterna =
                          item.tipo_avaria === 'externa' || (pontosList && pontosList.length > 0)
                        const isInterna = item.tipo_avaria === 'interna'

                        return (
                          <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                                <span>Avaria Relatada no Trajeto</span>
                              </div>
                              {item.tipo_avaria ? (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-bold ${
                                    isExterna
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : 'bg-indigo-100 text-indigo-900 border-indigo-300'
                                  }`}
                                >
                                  {isExterna ? '🚗 Avaria Externa' : '💺 Avaria Interna'}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] bg-slate-100 text-slate-700 border-slate-300"
                                >
                                  Registro Geral
                                </Badge>
                              )}
                            </div>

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
                                  Relato das Observações:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap bg-white/70 p-2 rounded border border-rose-100">
                                  {item.observacoes_avarias}
                                </p>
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
