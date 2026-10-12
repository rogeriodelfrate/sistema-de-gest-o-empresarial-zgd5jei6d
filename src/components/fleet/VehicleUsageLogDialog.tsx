import React, { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Badge } from '@/components/ui/badge'
import {
  Car,
  Play,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  Camera,
  Image as ImageIcon,
  X,
  Gauge,
  Loader2,
} from 'lucide-react'
import { VehicleModel, VehicleUsageLogType } from '@/types/erp'
import {
  createVehicleUsageLog,
  getLatestVehicleKm,
  ActiveVehicleSession,
  checkVehicleInUseByOther,
} from '@/services/vehicleFleetService'
import { formatDateTime } from '@/lib/formatters'
import {
  captureCurrentCoordinates,
  GeoLocationResult,
  KnownLocation,
  fetchAllKnownLocations,
} from '@/services/geolocationService'
import LocationChip from '@/components/common/LocationChip'
import LiveCameraCaptureModal from '@/components/service-orders/LiveCameraCaptureModal'
import { useToast } from '@/hooks/use-toast'

interface VehicleUsageLogDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: () => void
  defaultType?: VehicleUsageLogType
  vehicles: VehicleModel[]
  userId: string
  selectedVehicleId?: string
  activeSession?: ActiveVehicleSession | null
}

export default function VehicleUsageLogDialog({
  open,
  onClose,
  onSuccess,
  defaultType = 'Início de Trajeto',
  vehicles,
  userId,
  selectedVehicleId,
  activeSession,
}: VehicleUsageLogDialogProps) {
  const { toast } = useToast()

  const [tipoRegistro, setTipoRegistro] = useState<VehicleUsageLogType>(defaultType)
  const [veiculoId, setVeiculoId] = useState<string>('')
  const [km, setKm] = useState<number | ''>('')
  const [lastKm, setLastKm] = useState<number>(0)
  const [loadingLastKm, setLoadingLastKm] = useState(false)
  const [destino, setDestino] = useState('')
  const [houveAvaria, setHouveAvaria] = useState<boolean>(false)
  const [observacoesAvarias, setObservacoesAvarias] = useState('')
  const [fotosAvarias, setFotosAvarias] = useState<string[]>([]) // dataUrls
  const [saving, setSaving] = useState(false)

  // Geolocalização e Locais Conhecidos para cruzamento em tempo real
  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])
  const [geoResult, setGeoResult] = useState<GeoLocationResult | null>(null)
  const [isCapturingGps, setIsCapturingGps] = useState(false)

  // Camera modal & file input
  const [cameraModalOpen, setCameraModalOpen] = useState(false)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)

  // Carrega locais conhecidos ao montar
  useEffect(() => {
    let isMounted = true
    fetchAllKnownLocations().then((locs) => {
      if (isMounted) setKnownLocations(locs)
    })
    return () => {
      isMounted = false
    }
  }, [])

  // Inicializar estado e disparar captura do GPS quando abre o diálogo
  useEffect(() => {
    if (open) {
      setTipoRegistro(defaultType)
      // Se há sessão ativa e a etapa é 'Chegada a Destino' ou 'Fim de Trajeto', fixa automaticamente o veículo da sessão
      let initialVehicle = ''
      if (
        activeSession &&
        (defaultType === 'Chegada a Destino' || defaultType === 'Fim de Trajeto')
      ) {
        initialVehicle = activeSession.vehicle.id
      } else if (selectedVehicleId) {
        initialVehicle = selectedVehicleId
      } else if (activeSession) {
        initialVehicle = activeSession.vehicle.id
      } else if (vehicles.length > 0) {
        // Sugere preferencialmente um veículo disponível
        const firstAvailable = vehicles.find((v) => v.status === 'Disponível')
        initialVehicle = firstAvailable ? firstAvailable.id : vehicles[0].id
      }

      setVeiculoId(initialVehicle)
      setDestino('')
      setHouveAvaria(false)
      setObservacoesAvarias('')
      setFotosAvarias([])
      setGeoResult(null)

      if (initialVehicle) {
        fetchLastKm(initialVehicle)
      }

      // Captura o GPS silenciosamente em background para dar feedback visual imediato ao técnico
      setIsCapturingGps(true)
      captureCurrentCoordinates()
        .then((res) => {
          setGeoResult(res)
        })
        .catch(() => {
          setGeoResult({ withoutGeo: true, error: 'Falha ao obter GPS' })
        })
        .finally(() => {
          setIsCapturingGps(false)
        })
    }
  }, [open, defaultType, selectedVehicleId, vehicles, activeSession])

  const fetchLastKm = async (vId: string) => {
    setLoadingLastKm(true)
    try {
      const currentHighest = await getLatestVehicleKm(vId)
      setLastKm(currentHighest)
      // Sugerir o km atual do veículo se campo vazio
      setKm(currentHighest)
    } catch (err) {
      console.warn('Erro ao consultar km anterior:', err)
      const found = vehicles.find((v) => v.id === vId)
      const fallbackKm = found?.km_atual || 0
      setLastKm(fallbackKm)
      setKm(fallbackKm)
    } finally {
      setLoadingLastKm(false)
    }
  }

  const handleVehicleChange = (vId: string) => {
    setVeiculoId(vId)
    fetchLastKm(vId)
  }

  // Captura de foto ao vivo pela câmera
  const handleCaptureLivePhoto = (photoDataUrl: string) => {
    if (fotosAvarias.length >= 10) {
      toast({
        title: 'Limite atingido',
        description: 'Máximo de 10 fotos por registro.',
        variant: 'destructive',
      })
      return
    }
    setFotosAvarias((prev) => [...prev, photoDataUrl])
    toast({ title: 'Foto de avaria anexada com sucesso!' })
  }

  // Upload pela galeria do aparelho
  const handleGalleryFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    Array.from(files).forEach((file) => {
      if (fotosAvarias.length >= 10) return
      const reader = new FileReader()
      reader.onload = (ev) => {
        const result = ev.target?.result as string
        if (result) {
          setFotosAvarias((prev) => [...prev, result].slice(0, 10))
        }
      }
      reader.readAsDataURL(file)
    })
    e.target.value = ''
  }

  const handleRemovePhoto = (index: number) => {
    setFotosAvarias((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!veiculoId) {
      toast({
        title: 'Selecione um veículo',
        description: 'Indique o veículo utilizado.',
        variant: 'destructive',
      })
      return
    }

    // Regra 1: Se o usuário já tem um trajeto ativo e está tentando iniciar OUTRO trajeto
    if (tipoRegistro === 'Início de Trajeto' && activeSession) {
      toast({
        title: 'Você já possui um trajeto em andamento',
        description: `Finalize o trajeto atual com o veículo ${activeSession.vehicle.placa} antes de iniciar outro.`,
        variant: 'destructive',
      })
      return
    }

    // Regra 2: Se outro usuário estiver usando este veículo no momento
    if (tipoRegistro === 'Início de Trajeto') {
      const inUseCheck = await checkVehicleInUseByOther(veiculoId, userId)
      if (inUseCheck?.inUse) {
        toast({
          title: 'Veículo já está em uso',
          description: `Este veículo está com ${inUseCheck.user?.name || 'outro usuário'} ${
            inUseCheck.startedAt ? `desde ${formatDateTime(inUseCheck.startedAt)}` : ''
          }. Ele só pode ser utilizado após a finalização do trajeto.`,
          variant: 'destructive',
        })
        return
      }
    }

    if (km === '' || isNaN(Number(km)) || Number(km) < 0) {
      toast({
        title: 'Km inválido',
        description: 'Informe uma quilometragem válida.',
        variant: 'destructive',
      })
      return
    }

    const kmNumber = Number(km)
    if (kmNumber < lastKm) {
      toast({
        title: 'Km menor que o anterior',
        description: `O Km informado (${kmNumber} km) não pode ser inferior ao último registrado (${lastKm} km).`,
        variant: 'destructive',
      })
      return
    }

    if (houveAvaria && !observacoesAvarias.trim()) {
      toast({
        title: 'Descreva a avaria',
        description:
          'Como você indicou haver avarias, preencha o relato descritivo das observações.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      // Se por ventura o GPS ainda estiver capturando ou não tiver concluído, tenta uma rápida verificação
      let finalGeo = geoResult
      if (!finalGeo && !isCapturingGps) {
        try {
          finalGeo = await captureCurrentCoordinates()
        } catch {
          finalGeo = { withoutGeo: true }
        }
      }

      await createVehicleUsageLog({
        veiculoId,
        usuarioId: userId,
        tipoRegistro,
        km: kmNumber,
        destino: destino.trim() || undefined,
        houveAvaria,
        observacoesAvarias: observacoesAvarias.trim() || undefined,
        fotosAvariasDataUrls: fotosAvarias,
        latitude: finalGeo?.latitude,
        longitude: finalGeo?.longitude,
        localizacaoPrecisao: finalGeo?.accuracy,
        semGeolocalizacao: finalGeo?.withoutGeo ?? true,
        localizacaoTexto: finalGeo?.addressText,
      })

      toast({
        title: `${tipoRegistro} registrado!`,
        description: `Km registrado: ${kmNumber} km. Diário de bordo atualizado.`,
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar trajeto',
        description: err?.message || 'Falha ao salvar no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedVehicleObj =
    vehicles.find((v) => v.id === veiculoId) ||
    (activeSession?.vehicle.id === veiculoId ? activeSession.vehicle : undefined)

  // Determina se o veículo está fixado pela sessão ativa (para Chegada ou Fim de Trajeto)
  const isVehicleLockedToSession =
    Boolean(activeSession) &&
    (tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Fim de Trajeto')

  // Configuração visual de título e cor conforme o tipo de registro
  const getHeaderInfo = () => {
    switch (tipoRegistro) {
      case 'Início de Trajeto':
        return {
          title: 'Iniciar Trajeto',
          subtitle: 'Assumir veículo, conferir km inicial e relatar avarias pré-existentes',
          icon: Play,
          color: 'from-blue-900 to-indigo-950',
          badgeColor: 'bg-blue-600',
        }
      case 'Chegada a Destino':
        return {
          title: 'Registrar Chegada / Destino',
          subtitle: 'Atualização do odômetro ao chegar em cliente, fornecedor ou parada',
          icon: Navigation,
          color: 'from-amber-700 to-amber-950',
          badgeColor: 'bg-amber-600',
        }
      case 'Fim de Trajeto':
        return {
          title: 'Finalizar Trajeto',
          subtitle: 'Devolução do veículo, km final e conferência de novas avarias',
          icon: CheckCircle2,
          color: 'from-emerald-800 to-teal-950',
          badgeColor: 'bg-emerald-600',
        }
    }
  }

  const header = getHeaderInfo()
  const IconComponent = header.icon

  return (
    <>
      <Dialog open={open} onOpenChange={(val) => !saving && !val && onClose()}>
        <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl max-h-[92vh] flex flex-col">
          {/* Header estilizado mobile-friendly */}
          <div className={`bg-gradient-to-r ${header.color} text-white p-4 shrink-0`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-white/10 backdrop-blur-xs text-white">
                  <IconComponent className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-white">
                    {header.title}
                  </DialogTitle>
                  <p className="text-xs text-slate-200 mt-0.5">{header.subtitle}</p>
                </div>
              </div>
              <Badge className={`${header.badgeColor} text-white border-0 text-[10px]`}>
                {tipoRegistro}
              </Badge>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Seletor do Tipo de Ação (permite alternar diretamente se o usuário mudou de ideia) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Registro</Label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Início de Trajeto')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1 ${
                    tipoRegistro === 'Início de Trajeto'
                      ? 'bg-white text-blue-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Play className="h-3 w-3" /> Início
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Chegada a Destino')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1 ${
                    tipoRegistro === 'Chegada a Destino'
                      ? 'bg-white text-amber-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Navigation className="h-3 w-3" /> Destino
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Fim de Trajeto')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1 ${
                    tipoRegistro === 'Fim de Trajeto'
                      ? 'bg-white text-emerald-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" /> Fim
                </button>
              </div>
            </div>

            {/* Veículo Selecionado: Se estiver na sessão ativa, exibe cartão fixo sem re-perguntar */}
            {isVehicleLockedToSession && selectedVehicleObj ? (
              <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-800 flex items-center gap-1">
                    <Car className="h-3.5 w-3.5" /> Veículo do Trajeto em Andamento
                  </span>
                  <Badge className="bg-blue-600 text-white border-0 text-[10px]">
                    Sessão Ativa
                  </Badge>
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <div>
                    <span className="font-mono font-black text-sm text-blue-950 block">
                      {selectedVehicleObj.placa}
                    </span>
                    <span className="text-xs text-slate-700">
                      {selectedVehicleObj.marca_modelo}
                    </span>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-[10px] text-slate-500 block">Km Atual</span>
                    <span className="text-xs font-bold text-slate-900">
                      {selectedVehicleObj.km_atual || 0} km
                    </span>
                  </div>
                </div>
                <p className="text-[10px] text-blue-900/80 italic pt-0.5">
                  Vinculado automaticamente a você até a finalização do trajeto. Não é necessário
                  selecionar novamente.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Veículo da Frota *</Label>
                  {selectedVehicleObj && (
                    <span className="text-[11px] text-slate-500 font-mono">
                      Atual: <strong>{selectedVehicleObj.km_atual || 0} km</strong>
                    </span>
                  )}
                </div>
                <Select value={veiculoId} onValueChange={handleVehicleChange}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue placeholder="Selecione o veículo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {vehicles.map((v) => {
                      const isEmUsoPorOutro =
                        v.status === 'Em Uso' && v.usuario_em_uso && v.usuario_em_uso !== userId
                      return (
                        <SelectItem
                          key={v.id}
                          value={v.id}
                          className="text-xs"
                          disabled={isEmUsoPorOutro}
                        >
                          <span className="font-mono font-bold text-blue-900">{v.placa}</span> —{' '}
                          {v.marca_modelo} ({v.km_atual || 0} km)
                          {isEmUsoPorOutro
                            ? ' [Em uso por outro]'
                            : v.status === 'Disponível'
                              ? ' [Disponível]'
                              : ''}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Odômetro / Km com Validação */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Gauge className="h-3.5 w-3.5 text-blue-900" />
                  {tipoRegistro === 'Início de Trajeto'
                    ? 'Km Inicial do Veículo *'
                    : tipoRegistro === 'Chegada a Destino'
                      ? 'Km na Chegada ao Destino *'
                      : 'Km Final do Trajeto *'}
                </Label>
                <span className="text-[11px] text-slate-500">
                  {loadingLastKm ? (
                    <span className="animate-pulse">Consultando...</span>
                  ) : (
                    <span>Mínimo: {lastKm.toLocaleString('pt-BR')} km</span>
                  )}
                </span>
              </div>
              <Input
                type="number"
                min={lastKm}
                step={1}
                required
                value={km}
                onChange={(e) => setKm(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                placeholder={`Ex: ${lastKm || 10000}`}
                className={`h-11 text-base font-mono font-bold ${
                  km !== '' && Number(km) < lastKm
                    ? 'border-rose-500 focus-visible:ring-rose-500 bg-rose-50/50'
                    : 'border-slate-300'
                }`}
              />
              {km !== '' && Number(km) < lastKm && (
                <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  Km informado não pode ser menor que o km registrado ({lastKm} km).
                </p>
              )}
            </div>

            {/* Destino / Cliente / Local (especialmente útil para Chegada ou Início) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                {tipoRegistro === 'Chegada a Destino'
                  ? 'Local / Destino Atual (Obrigatório)'
                  : 'Destino Previsto / Cliente (Opcional)'}
              </Label>
              <Input
                value={destino}
                onChange={(e) => setDestino(e.target.value)}
                placeholder="Ex: Cliente Alpha, Av. Paulista 1000 ou Base Operacional"
                className="h-10 text-xs"
                required={tipoRegistro === 'Chegada a Destino'}
              />
            </div>

            {/* Feedback Visual Imediato de Geolocalização (Cruzamento em Tempo Real) */}
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Navigation className="h-3.5 w-3.5 text-blue-800" />
                  Localização Detectada no Momento:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsCapturingGps(true)
                    captureCurrentCoordinates()
                      .then((res) => setGeoResult(res))
                      .finally(() => setIsCapturingGps(false))
                  }}
                  className="text-[11px] text-blue-700 hover:text-blue-900 underline font-medium"
                >
                  Recapturar GPS
                </button>
              </div>

              <div className="pt-0.5">
                <LocationChip
                  latitude={geoResult?.latitude}
                  longitude={geoResult?.longitude}
                  semGeolocalizacao={geoResult?.withoutGeo}
                  accuracy={geoResult?.accuracy}
                  knownLocations={knownLocations}
                  isLoading={isCapturingGps}
                  showAccuracy={true}
                />
              </div>
              <p className="text-[10px] text-slate-500">
                O cruzamento é automático e identifica clientes, unidades/obras, fornecedores e sede
                num raio de 500m. Não impede o registro.
              </p>
            </div>

            {/* Pergunta de Avarias:
                - No Início de Trajeto: "Relato de avarias ao assumir o veículo"
                - No Fim de Trajeto: "Alguma nova avaria?"
                - No Destino: pergunta opcional se houve incidente no trajeto */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-900 block">
                  {tipoRegistro === 'Fim de Trajeto'
                    ? 'Alguma nova avaria durante o trajeto?'
                    : tipoRegistro === 'Início de Trajeto'
                      ? 'O veículo possui avarias prévias ao assumir?'
                      : 'Houve alguma nova avaria ou ocorrência no trajeto?'}
                </Label>
                <p className="text-[11px] text-slate-500 leading-tight">
                  {tipoRegistro === 'Fim de Trajeto'
                    ? 'Se NÃO, apenas informe o km final. Se SIM, registre observações e fotos.'
                    : 'Se houver arranhões, amassados, lanterna quebrada ou problemas, relate e anexe fotos.'}
                </p>
              </div>

              <RadioGroup
                value={houveAvaria ? 'sim' : 'nao'}
                onValueChange={(val) => setHouveAvaria(val === 'sim')}
                className="flex items-center gap-4 pt-1"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="nao" id="avaria-nao" />
                  <Label htmlFor="avaria-nao" className="text-xs font-medium cursor-pointer">
                    Não (tudo ok)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="sim" id="avaria-sim" />
                  <Label
                    htmlFor="avaria-sim"
                    className="text-xs font-bold text-amber-900 cursor-pointer flex items-center gap-1"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Sim, relatar avarias
                  </Label>
                </div>
              </RadioGroup>

              {/* Se houver avarias: abre campo de observações + fotos */}
              {houveAvaria && (
                <div className="pt-2 border-t border-slate-200 space-y-3 animate-in fade-in">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-800">
                      Relato das Avarias / Observações *
                    </Label>
                    <Textarea
                      rows={3}
                      value={observacoesAvarias}
                      onChange={(e) => setObservacoesAvarias(e.target.value)}
                      placeholder="Descreva detalhadamente: ex: Amassado na lateral direita, lanterna traseira trincada, arranhão no para-choque dianteiro..."
                      className="text-xs"
                      required={houveAvaria}
                    />
                  </div>

                  {/* Fotos das Avarias (câmera ao vivo ou galeria) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800">
                        Fotos das Avarias ({fotosAvarias.length}/10)
                      </Label>
                      <span className="text-[11px] text-slate-500">Câmera ao vivo ou arquivo</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setCameraModalOpen(true)}
                        className="h-9 text-xs flex-1 bg-white border-blue-800 text-blue-900 hover:bg-blue-50"
                      >
                        <Camera className="h-3.5 w-3.5 mr-1 text-blue-700" /> Câmera ao Vivo
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => galleryInputRef.current?.click()}
                        className="h-9 text-xs flex-1 bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                      >
                        <ImageIcon className="h-3.5 w-3.5 mr-1 text-slate-600" /> Galeria / Upload
                      </Button>
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleGalleryFileSelect}
                        className="hidden"
                      />
                    </div>

                    {/* Grid de miniaturas das fotos anexadas */}
                    {fotosAvarias.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                        {fotosAvarias.map((photo, index) => (
                          <div
                            key={index}
                            className="relative group rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100"
                          >
                            <img
                              src={photo}
                              alt={`Avaria ${index + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemovePhoto(index)}
                              className="absolute top-1 right-1 p-1 bg-rose-600/90 hover:bg-rose-700 text-white rounded-full transition-all"
                              title="Remover foto"
                            >
                              <X className="h-3 w-3" />
                            </button>
                            <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/60 text-white text-[9px] font-mono">
                              #{index + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={onClose}
                className="text-xs h-10 flex-1 sm:flex-none"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving || (km !== '' && Number(km) < lastKm)}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs h-10 font-bold flex-1 sm:flex-none"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Salvando...
                  </>
                ) : (
                  `Confirmar ${tipoRegistro}`
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Câmera ao vivo para fotos de avarias */}
      <LiveCameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={handleCaptureLivePhoto}
        title="Fotografar Avaria do Veículo"
      />
    </>
  )
}
