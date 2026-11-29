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
  Paperclip,
  FileText,
  Trash2,
  RefreshCw,
} from 'lucide-react'
import {
  FleetAvariaAnexoCategoria,
  CATEGORIA_LABELS,
} from '@/services/fleetDamageAttachmentService'
import pb from '@/lib/pocketbase/client'
import {
  VehicleModel,
  VehicleUsageLogType,
  VehicleAvariaTipo,
  VehicleAvariaPonto,
  VehicleAvariaPessoaEnvolvida,
  VehicleAvariaVeiculoEnvolvido,
  VehicleDivergenciaMotivoCodigo,
  ServiceOrderModel,
} from '@/types/erp'
import VehicleDamageDiagram from '@/components/fleet/VehicleDamageDiagram'
import { FleetNavigationActions } from '@/components/fleet/FleetNavigationActions'
import { NavigationTarget } from '@/lib/fleetNavigation'
import { Checkbox } from '@/components/ui/checkbox'
import {
  createVehicleUsageLog,
  getLatestVehicleKm,
  ActiveVehicleSession,
  checkVehicleInUseByOther,
} from '@/services/vehicleFleetService'
import { formatDateTime } from '@/lib/formatters'
import {
  captureCurrentCoordinates,
  getFreshPosition,
  calculateHaversineDistance,
  formatDistance,
  geocodeAddress,
  GeoLocationResult,
  KnownLocation,
  fetchAllKnownLocations,
} from '@/services/geolocationService'
import { checkRodizioSp, RodizioCheckResult } from '@/lib/rodizioSp'
import {
  getLastVehicleStopLog,
  checkChegadaDestinationProximity,
} from '@/services/vehicleLocationCheck'
import LocationChip from '@/components/common/LocationChip'

import { comprimirImagemParaDataUrl } from '@/lib/imagem'
import { useToast } from '@/hooks/use-toast'
import { compareStringsPtBr, sortByNome } from '@/lib/sortUtils'
import { ShieldAlert, MapPin, CheckCircle, Info } from 'lucide-react'
import { MOBILE_TOUCH_TARGET, MOBILE_INPUT_CLASS } from '@/components/mobile/MobileErgonomics'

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
  const [tipoAvaria, setTipoAvaria] = useState<VehicleAvariaTipo>('externa')
  const [pessoasEnvolvidas, setPessoasEnvolvidas] = useState<VehicleAvariaPessoaEnvolvida[]>([])
  const [veiculosEnvolvidos, setVeiculosEnvolvidos] = useState<VehicleAvariaVeiculoEnvolvido[]>([])
  const [avariasPontos, setAvariasPontos] = useState<VehicleAvariaPonto[]>([])
  const [observacoesAvarias, setObservacoesAvarias] = useState('')
  const [fotosAvarias, setFotosAvarias] = useState<string[]>([]) // dataUrls
  const [anexosAvarias, setAnexosAvarias] = useState<
    Array<{
      file: File
      titulo: string
      categoria: FleetAvariaAnexoCategoria
    }>
  >([])
  const anexosInputRef = useRef<HTMLInputElement | null>(null)
  const [saving, setSaving] = useState(false)

  // Estados para item a: Validação de Local de Início vs Última Parada & Km Manual
  const [isKmManualRequired, setIsKmManualRequired] = useState<boolean>(false)
  const [kmManualMotivo, setKmManualMotivo] = useState<string>('')
  const [distanceToLastStop, setDistanceToLastStop] = useState<number | null>(null)
  const [lastStopRecord, setLastStopRecord] = useState<any>(null)
  const [checkingLastStop, setCheckingLastStop] = useState<boolean>(false)

  // Estados PARTE 1: Modal de Justificativa de Divergência de Local / KM
  const [divergenciaModalOpen, setDivergenciaModalOpen] = useState<boolean>(false)
  const [divergenciaInfo, setDivergenciaInfo] = useState<{
    temDivergenciaLocal: boolean
    temDivergenciaKm: boolean
    tipo: 'local' | 'km' | 'local_e_km'
    kmAnterior: number
    kmInformado: number
    localAnterior: string
    localInformado: string
    distanciaMetros: number | null
  } | null>(null)
  const [divergenciaMotivoCodigo, setDivergenciaMotivoCodigo] =
    useState<VehicleDivergenciaMotivoCodigo>('USO POR OUTRA EQUIPE')
  const [divergenciaMotivoOutro, setDivergenciaMotivoOutro] = useState<string>('')
  const [divergenciaConfirmadaPayload, setDivergenciaConfirmadaPayload] = useState<{
    codigo: VehicleDivergenciaMotivoCodigo
    outro?: string
  } | null>(null)

  // Estados para item b: Rodízio SP
  const [rodizioResult, setRodizioResult] = useState<RodizioCheckResult | null>(null)
  const [cienciaRodizio, setCienciaRodizio] = useState<boolean>(false)

  // POP-UP BLOQUEANTE DE RODÍZIO (Destino ou Veículo em área/horário de restrição)
  const [rodizioPopupModalOpen, setRodizioPopupModalOpen] = useState<boolean>(false)
  const [rodizioPopupAccepted, setRodizioPopupAccepted] = useState<boolean>(false)

  // DESTINO DIVERGENTE NA CHEGADA: modal bloqueante com opções prescritas
  const [chegadaDivergenciaModalOpen, setChegadaDivergenciaModalOpen] = useState<boolean>(false)
  const [chegadaDivergenciaDistancia, setChegadaDivergenciaDistancia] = useState<number>(0)
  const [chegadaJustificativaOpcao, setChegadaJustificativaOpcao] =
    useState<string>('MUDANÇA DE TRAJETO')
  const [chegadaJustificativaOutro, setChegadaJustificativaOutro] = useState<string>('')
  const [chegadaConfirmadaPayload, setChegadaConfirmadaPayload] = useState<{
    opcao: string
    outro?: string
    distancia: number
  } | null>(null)

  // Estados ITEM 1: Aviso de Rodízio SP pelo DESTINO do apontamento
  const [destinoRodizioResult, setDestinoRodizioResult] = useState<RodizioCheckResult | null>(null)
  const [destinoRodizioFonte, setDestinoRodizioFonte] = useState<
    'cadastrado' | 'geocodificado' | null
  >(null)
  const [destinoGeocodeFalhou, setDestinoGeocodeFalhou] = useState<boolean>(false)
  const [destinoGeocodeCoords, setDestinoGeocodeCoords] = useState<{
    latitude: number
    longitude: number
  } | null>(null)
  const [destinoManualDentroRodizio, setDestinoManualDentroRodizio] = useState<boolean>(false)
  const [destinoCienciaRodizio, setDestinoCienciaRodizio] = useState<boolean>(false)
  const [avaliandoDestinoRodizio, setAvaliandoDestinoRodizio] = useState<boolean>(false)
  const destinoRodizioSeqRef = useRef(0)

  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])
  const [geoResult, setGeoResult] = useState<GeoLocationResult | null>(null)
  const [isCapturingGps, setIsCapturingGps] = useState(false)
  const [isGpsImprecise, setIsGpsImprecise] = useState(false)
  const [chegadaIgnorarImprecisaoGps, setChegadaIgnorarImprecisaoGps] = useState(false)

  // Camera modal & file input
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)

  // Destino conhecido selecionado vs outro local
  const [selectedLocationKey, setSelectedLocationKey] = useState<string>('outro')
  const [destinoTextoLivre, setDestinoTextoLivre] = useState<string>('')

  // Coordenadas resolvidas do destino (cadastrado ou geocodificado)
  const destinoGeoCoordinates = React.useMemo<{ lat: number; lng: number } | null>(() => {
    if (selectedLocationKey && selectedLocationKey !== 'outro') {
      const loc = knownLocations.find((l) => l.id === selectedLocationKey)
      if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
        return { lat: loc.latitude, lng: loc.longitude }
      }
    }
    if (destinoGeocodeCoords) {
      return { lat: destinoGeocodeCoords.latitude, lng: destinoGeocodeCoords.longitude }
    }
    return null
  }, [selectedLocationKey, knownLocations, destinoGeocodeCoords])

  // Ordenação alfabética pt-BR defensiva usando marca_modelo e placa com fallback seguro
  const sortedVehicles = React.useMemo(
    () =>
      sortByNome(vehicles, (v) => {
        const modelo = (v as any)?.marca_modelo || (v as any)?.modelo || ''
        const placa = v?.placa || ''
        return `${modelo} ${placa}`.trim() || placa || 'Veículo'
      }),
    [vehicles],
  )

  // Vínculo com Ordem de Serviço
  const [vinculadaOs, setVinculadaOs] = useState<boolean>(false)
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [selectedOsId, setSelectedOsId] = useState<string>('')
  const [loadingOs, setLoadingOs] = useState<boolean>(false)
  const [osSearchQuery, setOsSearchQuery] = useState<string>('')

  // Carrega locais conhecidos e Ordens de Serviço abertas/em andamento ao montar
  useEffect(() => {
    let isMounted = true
    fetchAllKnownLocations().then((locs) => {
      if (isMounted) setKnownLocations(locs)
    })

    setLoadingOs(true)
    pb.collection('service_orders')
      .getFullList<ServiceOrderModel>({
        filter: 'status != "Concluida" && status != "Cancelada"',
        sort: '-numero',
        expand: 'cliente',
      })
      .then((osList) => {
        if (isMounted) setServiceOrders(osList)
      })
      .catch((err) => {
        console.warn('Erro ao carregar Ordens de Serviço:', err)
      })
      .finally(() => {
        if (isMounted) setLoadingOs(false)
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

      // Pré-preenchimento automático do destino para Chegada ou Fim de trajeto a partir da sessão ativa (largada)
      const isChegadaOuFim = defaultType === 'Chegada a Destino' || defaultType === 'Fim de Trajeto'
      let initialLocationKey = 'outro'
      let initialDestinoLivre = ''
      let initialDestinoTexto = ''
      let initialGeocodeCoords: { latitude: number; longitude: number } | null = null

      if (isChegadaOuFim && activeSession) {
        if (activeSession.lastLogDestinoConhecidoId) {
          initialLocationKey = activeSession.lastLogDestinoConhecidoId
        }
        if (activeSession.lastLogDestinoTexto) {
          initialDestinoLivre = activeSession.lastLogDestinoTexto
        }
        if (activeSession.lastLogDestino) {
          initialDestinoTexto = activeSession.lastLogDestino
          if (!initialDestinoLivre && initialLocationKey === 'outro') {
            initialDestinoLivre = activeSession.lastLogDestino
          }
        }
        if (
          typeof activeSession.lastLogDestinoLatitude === 'number' &&
          typeof activeSession.lastLogDestinoLongitude === 'number' &&
          activeSession.lastLogDestinoLatitude !== 0 &&
          activeSession.lastLogDestinoLongitude !== 0 &&
          !isNaN(activeSession.lastLogDestinoLatitude) &&
          !isNaN(activeSession.lastLogDestinoLongitude)
        ) {
          initialGeocodeCoords = {
            latitude: activeSession.lastLogDestinoLatitude,
            longitude: activeSession.lastLogDestinoLongitude,
          }
        }
      }

      setDestino(initialDestinoTexto)
      setSelectedLocationKey(initialLocationKey)
      setDestinoTextoLivre(initialDestinoLivre)
      setDestinoGeocodeCoords(initialGeocodeCoords)
      setVinculadaOs(false)
      setSelectedOsId('')
      setOsSearchQuery('')
      setHouveAvaria(false)
      setTipoAvaria('externa')
      setPessoasEnvolvidas([])
      setVeiculosEnvolvidos([])
      setAvariasPontos([])
      setObservacoesAvarias('')
      setFotosAvarias([])
      setAnexosAvarias([])
      setGeoResult(null)
      setIsKmManualRequired(false)
      setKmManualMotivo('')
      setDistanceToLastStop(null)
      setLastStopRecord(null)
      setRodizioResult(null)
      setDivergenciaModalOpen(false)
      setDivergenciaInfo(null)
      setDivergenciaMotivoCodigo('USO POR OUTRA EQUIPE')
      setDivergenciaMotivoOutro('')
      setDivergenciaConfirmadaPayload(null)
      setCienciaRodizio(false)
      setDestinoRodizioResult(null)
      setDestinoRodizioFonte(null)
      setDestinoGeocodeFalhou(false)
      setDestinoGeocodeCoords(null)
      setDestinoManualDentroRodizio(false)
      setDestinoCienciaRodizio(false)
      setRodizioPopupModalOpen(false)
      setRodizioPopupAccepted(false)
      setChegadaDivergenciaModalOpen(false)
      setChegadaDivergenciaDistancia(0)
      setChegadaJustificativaOpcao('MUDANÇA DE TRAJETO')
      setChegadaJustificativaOutro('')
      setChegadaConfirmadaPayload(null)

      if (initialVehicle) {
        fetchLastKm(initialVehicle)
      }
      if (initialVehicle && activeSession && initialVehicle === activeSession.vehicle.id) {
        evaluateLocationAndRodizio(initialVehicle, defaultType, null)
      }

      // Captura o GPS em background: para Chegada a Destino ou Fim de Trajeto, busca posição FRESCA precisa (getFreshPosition)
      // sem reaproveitar cache da sessão nem coordenada desatualizada de saída
      handleObterLocalizacaoFresca(initialVehicle, defaultType)
    }
  }, [open, defaultType, selectedVehicleId, vehicles, activeSession])

  // Obtém localização fresca e precisa com tentativa contínua até 10-15s
  const handleObterLocalizacaoFresca = async (
    targetVehicleId?: string,
    currentTipo: VehicleUsageLogType = tipoRegistro,
  ) => {
    setIsCapturingGps(true)
    setIsGpsImprecise(false)
    try {
      const res = await getFreshPosition({
        maxAccuracy: 50,
        timeoutMs: 12000,
        maxAttempts: 5,
      })
      setGeoResult(res)
      setIsGpsImprecise(Boolean(res.isImprecise || (res.accuracy != null && res.accuracy > 50)))
      const vId = targetVehicleId || veiculoId
      if (vId) {
        evaluateLocationAndRodizio(vId, currentTipo, res)
      }
    } catch {
      const fallbackGeo: GeoLocationResult = {
        withoutGeo: true,
        error: 'Falha ao obter GPS fresco',
      }
      setGeoResult(fallbackGeo)
      setIsGpsImprecise(true)
      const vId = targetVehicleId || veiculoId
      if (vId) {
        evaluateLocationAndRodizio(vId, currentTipo, fallbackGeo)
      }
    } finally {
      setIsCapturingGps(false)
    }
  }

  const fetchLastKm = async (vId: string) => {
    setLoadingLastKm(true)
    try {
      const currentHighest = await getLatestVehicleKm(vId)
      setLastKm(currentHighest)
      // Sugerir o km atual do veículo se campo vazio (se for > 0)
      if (currentHighest > 0) {
        setKm(currentHighest)
      } else {
        setKm('')
      }
    } catch (err) {
      console.warn('Erro ao consultar km anterior:', err)
      const found = vehicles.find((v) => v.id === vId)
      const fallbackKm = found?.km_atual || 0
      setLastKm(fallbackKm)
      if (fallbackKm > 0) {
        setKm(fallbackKm)
      } else {
        setKm('')
      }
    } finally {
      setLoadingLastKm(false)
    }
  }

  // Avalia divergência de local para km manual e calcula rodízio SP
  const evaluateLocationAndRodizio = async (
    vId: string,
    tipo: VehicleUsageLogType,
    currentGeo: GeoLocationResult | null,
  ) => {
    const selectedVeh = vehicles.find((v) => v.id === vId)
    // Avaliar rodízio SP
    const rodizio = checkRodizioSp({
      placa: selectedVeh?.placa,
      latitude: currentGeo?.latitude,
      longitude: currentGeo?.longitude,
      date: new Date(),
    })
    setRodizioResult(rodizio)

    // Avaliar local da última parada se for "Início de Trajeto"
    if (tipo === 'Início de Trajeto' && vId) {
      setCheckingLastStop(true)
      try {
        const lastStop = await getLastVehicleStopLog(vId)
        setLastStopRecord(lastStop)

        if (!lastStop) {
          // Sem registro anterior: Exigir km manual
          setIsKmManualRequired(true)
          setKmManualMotivo('Sem registro anterior de parada para este veículo')
          setDistanceToLastStop(null)
          setKm('') // força digitação manual
        } else if (
          typeof lastStop.latitude === 'number' &&
          typeof lastStop.longitude === 'number' &&
          typeof currentGeo?.latitude === 'number' &&
          typeof currentGeo?.longitude === 'number'
        ) {
          const dist = calculateHaversineDistance(
            currentGeo.latitude,
            currentGeo.longitude,
            lastStop.latitude,
            lastStop.longitude,
          )
          setDistanceToLastStop(dist)

          if (dist > 500) {
            // Distância > ~500 metros: Local diferente do último registro de parada (tolerância de 500m)
            setIsKmManualRequired(true)
            setKmManualMotivo(
              `Local de início diferente da última parada (${formatDistance(dist)} de distância, tolerância 500m)`,
            )
            setKm('') // força digitação manual
          } else {
            // Mesmo local ou dentro da tolerância de 500m: Sugestão automática mantida
            setIsKmManualRequired(false)
            setKmManualMotivo('')
          }
        } else if (lastStop && currentGeo?.withoutGeo) {
          // ITEM 2 (nova perna): sem GPS no momento da abertura, exige a digitação manual do KM
          // sempre que a nova partida não puder ser confirmada no mesmo local da última chegada.
          setIsKmManualRequired(true)
          setKmManualMotivo(
            'Nova partida sem confirmação de GPS: informe o Km real do painel do veículo (deve ser >= última chegada).',
          )
          setKm('')
        } else if (lastStop) {
          // Coordenadas indisponíveis no registro anterior ou no atual:
          // Se não há GPS da última parada para conferir, mantém fluxo seguro
          setIsKmManualRequired(false)
          setKmManualMotivo('')
          setDistanceToLastStop(null)
        }
      } catch (err) {
        console.warn('Erro ao checar última parada do veículo:', err)
      } finally {
        setCheckingLastStop(false)
      }
    } else {
      setIsKmManualRequired(false)
      setKmManualMotivo('')
      setDistanceToLastStop(null)
      setLastStopRecord(null)
    }
  }

  // ITEM 1: Avalia o DESTINO do apontamento na área de rodízio SP (dia/horário da placa).
  // - Destino cadastrado (cliente/unidade/fornecedor/sede/residência): usa as coordenadas já conhecidas.
  // - Endereço livre: geocodifica via geocodeAddress; se falhar, oferece confirmação manual (origem 'destino_manual').
  useEffect(() => {
    if (!open) return
    const seq = ++destinoRodizioSeqRef.current

    const run = async () => {
      setAvaliandoDestinoRodizio(true)
      setDestinoRodizioResult(null)
      setDestinoRodizioFonte(null)
      setDestinoGeocodeFalhou(false)
      setDestinoGeocodeCoords(null)
      setDestinoManualDentroRodizio(false)
      setDestinoCienciaRodizio(false)
      try {
        const placa = vehicles.find((v) => v.id === veiculoId)?.placa
        if (selectedLocationKey && selectedLocationKey !== 'outro') {
          const loc = knownLocations.find((l) => l.id === selectedLocationKey)
          if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
            if (seq !== destinoRodizioSeqRef.current) return
            setDestinoRodizioFonte('cadastrado')
            setDestinoRodizioResult(
              checkRodizioSp({
                placa,
                latitude: loc.latitude,
                longitude: loc.longitude,
                date: new Date(),
              }),
            )
          }
        } else if (destinoTextoLivre.trim().length >= 8) {
          const logradouroLivre = destinoTextoLivre.trim()
          // Tentativa 1: sem cidade/UF fixas para permitir cidades fora de SP (ex.: Paulínia, Campinas, etc.)
          let geo = await geocodeAddress({
            logradouro: logradouroLivre,
          })
          // Tentativa 2: fallback para 'São Paulo' / 'SP' caso a busca aberta não encontre
          if (!geo) {
            geo = await geocodeAddress({
              logradouro: logradouroLivre,
              cidade: 'São Paulo',
              uf: 'SP',
            })
          }
          if (seq !== destinoRodizioSeqRef.current) return
          if (geo) {
            setDestinoRodizioFonte('geocodificado')
            setDestinoGeocodeCoords({
              latitude: geo.latitude,
              longitude: geo.longitude,
            })
            setDestinoRodizioResult(
              checkRodizioSp({
                placa,
                latitude: geo.latitude,
                longitude: geo.longitude,
                date: new Date(),
              }),
            )
          } else {
            // Falha na geocodificação: permite confirmação manual pelo usuário
            setDestinoGeocodeFalhou(true)
            setDestinoGeocodeCoords(null)
          }
        }
      } catch (err) {
        console.warn('Erro ao avaliar rodízio no destino:', err)
        if (seq === destinoRodizioSeqRef.current) {
          setDestinoGeocodeFalhou(true)
          setDestinoGeocodeCoords(null)
        }
      } finally {
        if (seq === destinoRodizioSeqRef.current) setAvaliandoDestinoRodizio(false)
      }
    }

    // Endereço livre: aguarda pequena pausa de digitação antes de geocodificar
    const timer = window.setTimeout(run, selectedLocationKey === 'outro' ? 900 : 0)
    return () => window.clearTimeout(timer)
  }, [open, selectedLocationKey, destinoTextoLivre, veiculoId, vehicles, knownLocations])

  const handleVehicleChange = (vId: string) => {
    setVeiculoId(vId)
    fetchLastKm(vId)
    evaluateLocationAndRodizio(vId, tipoRegistro, geoResult)
  }

  // Captura via câmera NATIVA do aparelho (input capture="environment") — substitui o
  // modal getUserMedia (LiveCameraCaptureModal), que derrubava o webview do PWA Android.
  // Compressão via lib/imagem ANTES de virar preview/anexo (regra do projeto).
  const handleNativeCameraPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    if (fotosAvarias.length >= 10) {
      toast({
        title: 'Limite atingido',
        description: 'Máximo de 10 fotos por registro.',
        variant: 'destructive',
      })
      return
    }

    try {
      const dataUrl = await comprimirImagemParaDataUrl(file)
      setFotosAvarias((prev) => [...prev, dataUrl].slice(0, 10))
      toast({ title: 'Foto de avaria anexada com sucesso!' })
    } catch {
      toast({ title: 'Erro ao processar a foto', variant: 'destructive' })
    }
  }

  // Upload pela galeria do aparelho
  const handleGalleryFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const restantes = 10 - fotosAvarias.length
    const selecionadas = Array.from(files).slice(0, Math.max(0, restantes))

    for (const file of selecionadas) {
      try {
        const result = await comprimirImagemParaDataUrl(file)
        setFotosAvarias((prev) => [...prev, result].slice(0, 10))
      } catch {
        toast({ title: 'Erro ao processar a foto', variant: 'destructive' })
      }
    }
    e.target.value = ''
  }

  const handleRemovePhoto = (index: number) => {
    setFotosAvarias((prev) => prev.filter((_, idx) => idx !== index))
  }

  // Anexar documentos (PDF, imagens, laudos, BO, orçamentos, vistorias)
  const handleAnexosFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const defaultCat: FleetAvariaAnexoCategoria =
      tipoAvaria === 'sinistro' ? 'boletim_ocorrencia' : 'orcamento'

    const novos = Array.from(files).map((f) => {
      // Tenta inferir categoria pelo nome do arquivo
      const lower = f.name.toLowerCase()
      let cat: FleetAvariaAnexoCategoria = defaultCat
      if (lower.includes('bo') || lower.includes('boletim') || lower.includes('ocorrencia')) {
        cat = 'boletim_ocorrencia'
      } else if (lower.includes('orc') || lower.includes('cotacao')) {
        cat = 'orcamento'
      } else if (lower.includes('vistoria') || lower.includes('pericia')) {
        cat = 'vistoria'
      } else if (lower.includes('laudo')) {
        cat = 'laudo_pericia'
      } else if (
        lower.includes('comprovante') ||
        lower.includes('pagamento') ||
        lower.includes('pix')
      ) {
        cat = 'comprovante_pagamento'
      }

      return {
        file: f,
        titulo: f.name.replace(/\.[^/.]+$/, ''), // Nome limpo sem extensão como título inicial
        categoria: cat,
      }
    })

    setAnexosAvarias((prev) => [...prev, ...novos])
    toast({
      title: `${novos.length} documento(s) anexado(s)`,
      description: 'Você pode ajustar a etiqueta e o título de cada anexo antes de salvar.',
    })
    e.target.value = ''
  }

  const handleRemoveAnexo = (index: number) => {
    setAnexosAvarias((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleUpdateAnexo = (
    index: number,
    patch: Partial<{ titulo: string; categoria: FleetAvariaAnexoCategoria }>,
  ) => {
    setAnexosAvarias((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    )
  }

  // Executa o salvamento efetivo do log (chamado diretamente ou após confirmação da divergência)
  const executeSaveLog = async (
    divergenciaConfirmation?: {
      codigo: VehicleDivergenciaMotivoCodigo
      outro?: string
    },
    chegadaConfirmation?: {
      opcao: string
      outro?: string
      distancia: number
    },
  ) => {
    const kmNumber = Number(km)
    const selectedVeh = vehicles.find((v) => v.id === veiculoId)

    // Resolução do Destino (se selecionou endereço conhecido ou texto livre)
    let finalDestinoNome = ''
    let destinoTipo = ''
    let destinoId = ''

    if (selectedLocationKey && selectedLocationKey !== 'outro') {
      const matchedLoc = knownLocations.find((l) => l.id === selectedLocationKey)
      if (matchedLoc) {
        finalDestinoNome = matchedLoc.label || matchedLoc.nome || 'Local Conhecido'
        destinoTipo = matchedLoc.tipo || 'outro'
        destinoId = matchedLoc.id
      }
    } else {
      finalDestinoNome = destinoTextoLivre.trim() || destino.trim()
      destinoTipo = 'outro'
    }

    const selectedOsObj = vinculadaOs
      ? serviceOrders.find((so) => so.id === selectedOsId)
      : undefined

    let descricoesFinal = observacoesAvarias.trim()
    if (houveAvaria && tipoAvaria === 'externa' && !descricoesFinal && avariasPontos.length > 0) {
      descricoesFinal = avariasPontos
        .map(
          (p, idx) => `#${idx + 1} (${p.zona || 'Local'}): ${p.descricao || 'Marcado no diagrama'}`,
        )
        .join('; ')
    }

    setSaving(true)
    try {
      let finalGeo = geoResult
      if (!finalGeo && !isCapturingGps) {
        try {
          finalGeo = await captureCurrentCoordinates()
        } catch {
          finalGeo = { withoutGeo: true }
        }
      }

      const divData = divergenciaConfirmation ? divergenciaInfo : null

      await createVehicleUsageLog({
        veiculoId,
        usuarioId: userId,
        tipoRegistro,
        km: kmNumber,
        destino: finalDestinoNome || undefined,
        houveAvaria,
        tipoAvaria: houveAvaria ? tipoAvaria : undefined,
        isSinistro: houveAvaria && tipoAvaria === 'sinistro',
        avariaPessoasEnvolvidas: houveAvaria && tipoAvaria === 'sinistro' ? pessoasEnvolvidas : [],
        avariaVeiculosEnvolvidos:
          houveAvaria && tipoAvaria === 'sinistro' ? veiculosEnvolvidos : [],
        avariasPontos: houveAvaria && tipoAvaria === 'externa' ? avariasPontos : [],
        observacoesAvarias: descricoesFinal || undefined,
        fotosAvariasDataUrls: fotosAvarias,
        anexosAvarias: houveAvaria && anexosAvarias.length > 0 ? anexosAvarias : undefined,
        latitude: finalGeo?.latitude,
        longitude: finalGeo?.longitude,
        localizacaoPrecisao: finalGeo?.accuracy,
        semGeolocalizacao: finalGeo?.withoutGeo ?? true,
        localizacaoTexto: finalGeo?.addressText,
        destinoConhecidoTipo: destinoTipo,
        destinoConhecidoId: destinoId,
        destinoTexto: destinoTextoLivre.trim() || undefined,
        osVinculadaId: vinculadaOs ? selectedOsId || undefined : undefined,
        osNumero: selectedOsObj?.numero || undefined,
        // CORREÇÃO NA FONTE: a ciência do DESTINO (destinoCienciaRodizio) também vale como
        // ciência de rodízio do apontamento — antes, destino_dentro_rodizio=true gravava
        // rodizio_origem_ciencia mas deixava ciencia_rodizio=false (bug reportado 13/11/2026).
        dentroRodizio: rodizioResult?.isInsideArea ?? false,
        cienciaRodizio: cienciaRodizio || destinoCienciaRodizio,
        kmManualMotivo: isKmManualRequired ? kmManualMotivo : undefined,
        destinoDentroRodizio: destinoRodizioResult?.isInsideArea ?? false,
        rodizioOrigemCiencia: destinoCienciaRodizio
          ? destinoManualDentroRodizio
            ? 'destino_manual'
            : 'destino'
          : cienciaRodizio
            ? 'inicio'
            : undefined,
        rodizioCienciaData:
          destinoCienciaRodizio || cienciaRodizio ? new Date().toISOString() : undefined,
        // PARTE 1: Auditoria de divergência ao iniciar trajeto
        divergenciaDetectada: Boolean(divergenciaConfirmation && divData),
        divergenciaTipo: divData?.tipo,
        divergenciaKmAnterior: divData?.kmAnterior,
        divergenciaKmInformado: divData?.kmInformado,
        divergenciaLocalAnterior: divData?.localAnterior,
        divergenciaLocalInformado: divData?.localInformado,
        divergenciaDistanciaMetros: divData?.distanciaMetros ?? undefined,
        divergenciaMotivoCodigo: divergenciaConfirmation?.codigo,
        divergenciaMotivoOutro: divergenciaConfirmation?.outro,
        divergenciaRespondidaEm: divergenciaConfirmation ? new Date().toISOString() : undefined,
        // Destino e coordenadas do destino para conferência na chegada
        destinoLatitude:
          destinoGeoCoordinates?.lat ??
          (activeSession &&
          (tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Fim de Trajeto')
            ? activeSession.lastLogDestinoLatitude
            : undefined),
        destinoLongitude:
          destinoGeoCoordinates?.lng ??
          (activeSession &&
          (tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Fim de Trajeto')
            ? activeSession.lastLogDestinoLongitude
            : undefined),
        distanciaDestinoMetros: chegadaConfirmation ? chegadaConfirmation.distancia : undefined,
        justificativaChegada: chegadaConfirmation?.opcao,
        justificativaTexto:
          chegadaConfirmation?.opcao === 'Outro: especificar'
            ? chegadaConfirmation.outro
            : undefined,
        rodizioPopupCiencia: rodizioPopupAccepted,
        rodizioPopupData: rodizioPopupAccepted ? new Date().toISOString() : undefined,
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

    // Regra 1 (ITEM 2): Iniciar com sessão ativa é permitido NO MESMO veículo (nova perna de
    // um dia de trabalho com múltiplos destinos). Só bloqueia se for um veículo diferente.
    if (
      tipoRegistro === 'Início de Trajeto' &&
      activeSession &&
      veiculoId !== activeSession.vehicle.id
    ) {
      toast({
        title: 'Você já possui um trajeto em andamento',
        description: `Finalize o trajeto atual com o veículo ${activeSession.vehicle.placa} antes de iniciar outro veículo. Para novo destino no mesmo veículo, a nova perna é permitida.`,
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
    if (lastKm > 0 && kmNumber < lastKm) {
      toast({
        title: 'Km menor que o anterior',
        description: `O Km informado (${kmNumber} km) não pode ser inferior ao último registrado (${lastKm} km).`,
        variant: 'destructive',
      })
      return
    }

    // Proteção contra diferença astronômica/implausível em um único apontamento (> 1000 km)
    if (tipoRegistro !== 'Início de Trajeto' && lastKm > 0 && kmNumber - lastKm > 1000) {
      toast({
        title: 'Quilometragem implausível',
        description: `A diferença de ${kmNumber - lastKm} km em relação ao último registro (${lastKm} km) excede o limite plausível de 1.000 km. Verifique o odômetro digitado.`,
        variant: 'destructive',
      })
      return
    }

    // Validação Item B: Se veículo está DENTRO da área de rodízio SP durante a restrição da sua placa, ciência é OBRIGATÓRIA
    if (rodizioResult?.isRodizioActiveForVehicle && !cienciaRodizio) {
      toast({
        title: 'Ciência de Rodízio Obrigatória',
        description:
          'O veículo está dentro do Centro Expandido de SP no horário de restrição da placa. Confirme a ciência das regras de rodízio para prosseguir.',
        variant: 'destructive',
      })
      return
    }

    // Validação ITEM 1 e ITEM 3: Pop-up BLOQUEANTE de rodízio SP
    const isRodizioEmRisco =
      Boolean(rodizioResult?.isRodizioActiveForVehicle) ||
      Boolean(destinoRodizioResult?.isRodizioActiveForVehicle) ||
      destinoManualDentroRodizio

    if (isRodizioEmRisco && !rodizioPopupAccepted) {
      setRodizioPopupModalOpen(true)
      return
    }

    // CHECAGEM DE QUALIDADE DE GPS NA CHEGADA / FIM:
    // Se leitura for imprecisa (>50m) ou sem GPS e o usuário NÃO confirmou expressamente registrar mesmo assim,
    // bloqueia e orienta a reobter ou confirmar ciência explícita
    if (
      (tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Fim de Trajeto') &&
      (isGpsImprecise ||
        geoResult?.withoutGeo ||
        (geoResult?.accuracy != null && geoResult.accuracy > 50)) &&
      !chegadaIgnorarImprecisaoGps
    ) {
      toast({
        title: 'Localização imprecisa',
        description: `Precisão do GPS está em ±${Math.round(geoResult?.accuracy || 0)}m ou indisponível. Toque no botão grande "Reobter localização" ou marque a confirmação para registrar mesmo assim.`,
        variant: 'destructive',
      })
      return
    }

    // VALIDAÇÃO DE CHEGADA DIVERGENTE: tolerância de 500m via checkChegadaDestinationProximity
    // Exceção estrita: Veículos com categoria_propriedade === 'Particular' são isentos
    const currentVeh =
      vehicles.find((v) => v.id === veiculoId) ||
      (activeSession?.vehicle.id === veiculoId ? activeSession.vehicle : undefined)
    const isVeiculoParticularChegada = currentVeh?.categoria_propriedade === 'Particular'

    if (
      tipoRegistro === 'Chegada a Destino' &&
      !chegadaConfirmadaPayload &&
      !isVeiculoParticularChegada
    ) {
      // Prioridade de coordenadas do destino:
      // 1. Coordenadas do local conhecido selecionado na chegada (se houver)
      // 2. Coordenadas salvas do local conhecido da largada (activeSession)
      // 3. Coordenadas transportadas pela sessão ativa (activeSession.lastLogDestinoLatitude/Longitude)
      // 4. Coordenadas geocodificadas do destino da chegada
      let targetLat: number | undefined = destinoGeoCoordinates?.lat
      let targetLng: number | undefined = destinoGeoCoordinates?.lng

      if (
        (targetLat == null || targetLat === 0 || isNaN(targetLat)) &&
        activeSession?.lastLogDestinoConhecidoId &&
        activeSession.lastLogDestinoConhecidoId !== 'outro'
      ) {
        const locLargada = knownLocations.find(
          (l) => l.id === activeSession.lastLogDestinoConhecidoId,
        )
        if (
          locLargada &&
          typeof locLargada.latitude === 'number' &&
          typeof locLargada.longitude === 'number' &&
          locLargada.latitude !== 0 &&
          locLargada.longitude !== 0 &&
          !isNaN(locLargada.latitude) &&
          !isNaN(locLargada.longitude)
        ) {
          targetLat = locLargada.latitude
          targetLng = locLargada.longitude
        }
      }

      if (targetLat == null || targetLat === 0 || isNaN(targetLat)) {
        if (
          typeof activeSession?.lastLogDestinoLatitude === 'number' &&
          activeSession.lastLogDestinoLatitude !== 0 &&
          !isNaN(activeSession.lastLogDestinoLatitude)
        ) {
          targetLat = activeSession.lastLogDestinoLatitude
        }
      }
      if (targetLng == null || targetLng === 0 || isNaN(targetLng)) {
        if (
          typeof activeSession?.lastLogDestinoLongitude === 'number' &&
          activeSession.lastLogDestinoLongitude !== 0 &&
          !isNaN(activeSession.lastLogDestinoLongitude)
        ) {
          targetLng = activeSession.lastLogDestinoLongitude
        }
      }

      const proximityResult = checkChegadaDestinationProximity(
        geoResult?.latitude,
        geoResult?.longitude,
        targetLat,
        targetLng,
        500, // tolerância de 500m
      )

      if (proximityResult.hasReference && proximityResult.excedeTolerancia) {
        const dist = proximityResult.distanciaMetros || 0
        setChegadaDivergenciaDistancia(dist)
        setChegadaDivergenciaModalOpen(true)
        return
      }
      // Se proximityResult.hasReference === false (motivo 'sem_referencia'),
      // registra a chegada sem exigir justificativa de divergência
    }

    // Resolução do Destino (se selecionou endereço conhecido ou texto livre)
    let finalDestinoNome = ''
    let destinoTipo = ''
    let destinoId = ''

    if (selectedLocationKey && selectedLocationKey !== 'outro') {
      const matchedLoc = knownLocations.find((l) => l.id === selectedLocationKey)
      if (matchedLoc) {
        finalDestinoNome = matchedLoc.label || matchedLoc.nome || 'Local Conhecido'
        destinoTipo = matchedLoc.tipo || 'outro'
        destinoId = matchedLoc.id
      }
    } else {
      finalDestinoNome = destinoTextoLivre.trim() || destino.trim()
      destinoTipo = 'outro'
    }

    // Se for Início de Trajeto ou Chegada a Destino, destino é obrigatório conforme prescrito
    if (
      (tipoRegistro === 'Início de Trajeto' || tipoRegistro === 'Chegada a Destino') &&
      !finalDestinoNome
    ) {
      toast({
        title: 'Destino obrigatório',
        description:
          tipoRegistro === 'Início de Trajeto'
            ? 'Ao iniciar um trajeto, o condutor deve indicar o destino previsto.'
            : 'Selecione um endereço cadastrado ou digite o local de chegada.',
        variant: 'destructive',
      })
      return
    }

    // Se marcou vinculação com OS, valida seleção
    if (vinculadaOs && !selectedOsId) {
      toast({
        title: 'Selecione a Ordem de Serviço',
        description: 'Você indicou que a visita está vinculada a uma OS. Selecione o número da OS.',
        variant: 'destructive',
      })
      return
    }

    const selectedOsObj = vinculadaOs
      ? serviceOrders.find((so) => so.id === selectedOsId)
      : undefined

    if (houveAvaria) {
      if (tipoAvaria === 'externa') {
        if (avariasPontos.length === 0 && !observacoesAvarias.trim()) {
          toast({
            title: 'Aponte a avaria no diagrama',
            description:
              'Para avaria externa, toque no desenho do veículo para indicar o local ou descreva no campo de texto.',
            variant: 'destructive',
          })
          return
        }
      } else if (tipoAvaria === 'interna') {
        // Interna: requer descrição
        if (!observacoesAvarias.trim()) {
          toast({
            title: 'Descreva a avaria interna',
            description: 'Preencha o relato descritivo da avaria interna.',
            variant: 'destructive',
          })
          return
        }
      } else if (tipoAvaria === 'sinistro') {
        // Sinistro / Acidente: requer descrição dos fatos
        if (!observacoesAvarias.trim()) {
          toast({
            title: 'Descreva o sinistro',
            description: 'Preencha o relato do sinistro/acidente (o que houve, circunstâncias).',
            variant: 'destructive',
          })
          return
        }
      }
    }

    // PARTE 1: VERIFICAÇÃO DE DIVERGÊNCIA DE LOCAL OU KM AO INICIAR TRAJETO
    // Exceção estrita: Veículos com categoria_propriedade === 'Particular' são TOTALMENTE isentos desta regra
    const currentVehicleObj = vehicles.find((v) => v.id === veiculoId)
    const isVeiculoParticular = currentVehicleObj?.categoria_propriedade === 'Particular'

    if (tipoRegistro === 'Início de Trajeto' && !isVeiculoParticular) {
      // 1. Obtém o último registro de parada deste veículo
      let stopRec = lastStopRecord
      if (!stopRec) {
        try {
          stopRec = await getLastVehicleStopLog(veiculoId)
          setLastStopRecord(stopRec)
        } catch (_) {
          stopRec = null
        }
      }

      if (stopRec) {
        const kmAnterior = Number(stopRec.km || lastKm || 0)
        const kmAtualInformado = kmNumber
        // Divergência de KM: km digitado maior que o km do último registro de parada
        const temDivergenciaKm = kmAtualInformado > kmAnterior

        // Divergência de Local:
        // Se ambos têm coordenadas GPS e a distância for superior à tolerância de 500m
        let temDivergenciaLocal = false
        let distMetros: number | null = null
        let localAnteriorTexto =
          stopRec.localizacao_texto ||
          stopRec.destino ||
          stopRec.destino_texto ||
          'Última Parada Registrada'
        let localAtualTexto =
          geoResult?.addressText ||
          (geoResult?.latitude && geoResult?.longitude
            ? `Coord: ${geoResult.latitude.toFixed(4)}, ${geoResult.longitude.toFixed(4)}`
            : 'Localização atual capturada')

        if (
          typeof stopRec.latitude === 'number' &&
          typeof stopRec.longitude === 'number' &&
          typeof geoResult?.latitude === 'number' &&
          typeof geoResult?.longitude === 'number'
        ) {
          distMetros = calculateHaversineDistance(
            geoResult.latitude,
            geoResult.longitude,
            stopRec.latitude,
            stopRec.longitude,
          )
          if (distMetros > 500) {
            temDivergenciaLocal = true
          }
        } else if (geoResult?.withoutGeo && stopRec.latitude) {
          // Sem GPS atual quando a parada anterior tinha GPS
          temDivergenciaLocal = true
          localAtualTexto = 'Sem sinal de GPS capturado'
        }

        if (temDivergenciaLocal || temDivergenciaKm) {
          const tipoDiv: 'local' | 'km' | 'local_e_km' =
            temDivergenciaLocal && temDivergenciaKm
              ? 'local_e_km'
              : temDivergenciaLocal
                ? 'local'
                : 'km'

          const info = {
            temDivergenciaLocal,
            temDivergenciaKm,
            tipo: tipoDiv,
            kmAnterior,
            kmInformado: kmAtualInformado,
            localAnterior: localAnteriorTexto,
            localInformado: localAtualTexto,
            distanciaMetros: distMetros ? Math.round(distMetros) : null,
          }

          setDivergenciaInfo(info)

          // Se ainda não houve confirmação pelo modal de justificativa, abre o modal e interrompe
          if (!divergenciaConfirmadaPayload) {
            setDivergenciaModalOpen(true)
            return
          }
        }
      }
    }

    await executeSaveLog(divergenciaConfirmadaPayload || undefined)
  }

  const handleConfirmDivergencia = (e: React.FormEvent) => {
    e.preventDefault()
    if (divergenciaMotivoCodigo === 'OUTRO - INDICAR:' && !divergenciaMotivoOutro.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Digite o motivo da divergência para prosseguir.',
        variant: 'destructive',
      })
      return
    }

    const payload = {
      codigo: divergenciaMotivoCodigo,
      outro:
        divergenciaMotivoCodigo === 'OUTRO - INDICAR:' ? divergenciaMotivoOutro.trim() : undefined,
    }

    setDivergenciaConfirmadaPayload(payload)
    setDivergenciaModalOpen(false)
    executeSaveLog(payload, chegadaConfirmadaPayload || undefined)
  }

  const handleConfirmChegadaDivergencia = (e: React.FormEvent) => {
    e.preventDefault()
    if (chegadaJustificativaOpcao === 'Outro: especificar' && !chegadaJustificativaOutro.trim()) {
      toast({
        title: 'Especificação obrigatória',
        description: 'Digite o motivo específico da divergência de chegada.',
        variant: 'destructive',
      })
      return
    }

    const payload = {
      opcao: chegadaJustificativaOpcao,
      outro:
        chegadaJustificativaOpcao === 'Outro: especificar'
          ? chegadaJustificativaOutro.trim()
          : undefined,
      distancia: chegadaDivergenciaDistancia,
    }

    setChegadaConfirmadaPayload(payload)
    setChegadaDivergenciaModalOpen(false)
    executeSaveLog(divergenciaConfirmadaPayload || undefined, payload)
  }

  const handleAcceptRodizioPopup = () => {
    setRodizioPopupAccepted(true)
    // CORREÇÃO NA FONTE (bug 13/11/2026): quando o risco veio do DESTINO do apontamento
    // (destino dentro do Centro Expandido no dia/horário da placa), a ciência também é
    // persistida como ciência de rodízio do log, com rodizio_origem_ciencia='destino'
    // (ou 'destino_manual' quando a área foi confirmada manualmente) + rodizio_ciencia_data.
    const riscoPeloDestino =
      Boolean(destinoRodizioResult?.isRodizioActiveForVehicle) || destinoManualDentroRodizio
    if (riscoPeloDestino) {
      setDestinoCienciaRodizio(true)
    }
    setRodizioPopupModalOpen(false)
    toast({
      title: 'Ciência de Rodízio confirmada',
      description: riscoPeloDestino
        ? 'Ciência registrada pelo DESTINO do trajeto dentro da área de rodízio (risco de multa).'
        : 'Você registrou ciência do risco de multa e restrição de rodízio SP.',
    })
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
        <DialogContent className="w-full sm:max-w-lg p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl max-h-[95vh] sm:max-h-[92vh] flex flex-col">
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
            {/* AVISO LEGAL LGPD: GEOLOCALIZAÇÃO NO DIÁRIO DE BORDO DA FROTA */}
            <div className="px-3 py-2 rounded-lg bg-blue-50/80 border border-blue-200/80 flex items-center gap-2 text-[11px] text-blue-900 leading-snug">
              <span className="text-sm">🔒</span>
              <span>
                Sua localização será registrada nesta batida para comprovação do local de execução
                (conforme a <strong>Política de Privacidade</strong>).
              </span>
            </div>

            {/* Seletor do Tipo de Ação (permite alternar diretamente se o usuário mudou de ideia) */}
            <div className="space-y-1.5">
              <Label className="text-base lg:text-xs font-bold lg:font-semibold text-slate-800 lg:text-slate-700">
                Tipo de Registro
              </Label>
              <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Início de Trajeto')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`min-h-[48px] py-2.5 px-3 text-base lg:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    tipoRegistro === 'Início de Trajeto'
                      ? 'bg-white text-blue-900 shadow-md font-extrabold ring-2 ring-blue-500/20'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Play className="h-4 w-4" /> Início
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Chegada a Destino')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`min-h-[48px] py-2.5 px-3 text-base lg:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    tipoRegistro === 'Chegada a Destino'
                      ? 'bg-white text-amber-900 shadow-md font-extrabold ring-2 ring-amber-500/20'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Navigation className="h-4 w-4" /> Destino
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipoRegistro('Fim de Trajeto')
                    if (veiculoId) fetchLastKm(veiculoId)
                  }}
                  className={`min-h-[48px] py-2.5 px-3 text-base lg:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    tipoRegistro === 'Fim de Trajeto'
                      ? 'bg-white text-emerald-900 shadow-md font-extrabold ring-2 ring-emerald-500/20'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" /> Fim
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
                  <Label className="text-base lg:text-xs font-bold lg:font-semibold text-slate-800 lg:text-slate-700">
                    Veículo da Frota *
                  </Label>
                  {selectedVehicleObj && (
                    <span className="text-sm lg:text-[11px] text-slate-600 font-mono">
                      Atual:{' '}
                      <strong className="text-slate-900">
                        {selectedVehicleObj.km_atual || 0} km
                      </strong>
                    </span>
                  )}
                </div>
                <Select value={veiculoId} onValueChange={handleVehicleChange}>
                  <SelectTrigger className="min-h-[48px] h-12 text-base lg:text-xs">
                    <SelectValue placeholder="Selecione o veículo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedVehicles.map((v) => {
                      const isEmUsoPorOutro =
                        v.status === 'Em Uso' && v.usuario_em_uso && v.usuario_em_uso !== userId
                      return (
                        <SelectItem
                          key={v.id}
                          value={v.id}
                          className="text-base lg:text-xs py-2.5"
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

            {/* ITEM A: Odômetro / Km com Validação de Divergência de Local */}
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
                  ) : lastKm > 0 ? (
                    <span>Mínimo: {lastKm.toLocaleString('pt-BR')} km</span>
                  ) : (
                    <span>1º apontamento deste veículo</span>
                  )}
                </span>
              </div>

              {/* Aviso se o KM manual for exigido por divergência de local ou ausência de parada anterior */}
              {tipoRegistro === 'Início de Trajeto' && isKmManualRequired && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      {lastKm === 0
                        ? 'Informe o Km de referência inicial do veículo'
                        : 'Digitação manual de Km obrigatória'}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800">
                    {kmManualMotivo ||
                      'O ponto de início está distante da última parada registrada deste veículo (> 500m) ou não há histórico anterior.'}
                  </p>
                  <p className="text-[10px] text-amber-700 italic">
                    {lastKm === 0
                      ? 'Primeiro trajeto registrado deste veículo. Olhe o painel e informe a quilometragem atual do odômetro (o trajeto inicial não gera cobrança de deslocamento).'
                      : 'A sugestão automática foi desabilitada. Olhe o painel do veículo e digite o KM real no odômetro.'}
                  </p>
                </div>
              )}
              {tipoRegistro === 'Início de Trajeto' &&
                !isKmManualRequired &&
                veiculoId &&
                !checkingLastStop && (
                  <div className="px-2 py-1 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Local confirmado: mesmo ponto da última parada{' '}
                      {distanceToLastStop !== null ? `(~${Math.round(distanceToLastStop)}m)` : ''}.
                    </span>
                  </div>
                )}

              <Input
                type="number"
                min={lastKm}
                step={1}
                required
                value={km}
                onChange={(e) => setKm(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                placeholder={
                  isKmManualRequired
                    ? 'Digite o KM atual visível no painel...'
                    : `Ex: ${lastKm || 10000}`
                }
                className={`h-11 text-base font-mono font-bold ${
                  km !== '' && Number(km) < lastKm
                    ? 'border-rose-500 focus-visible:ring-rose-500 bg-rose-50/50'
                    : isKmManualRequired
                      ? 'border-amber-400 focus-visible:ring-amber-500 bg-amber-50/20'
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

            {/* Destino / Endereços Cadastrados (Clientes, Obras, Fornecedores, Residências de Funcionários, Sede da Empresa) */}
            <div className="space-y-2 p-3 bg-amber-50/50 border border-amber-200/80 rounded-xl">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Navigation className="h-3.5 w-3.5 text-amber-700" />
                  {tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Início de Trajeto'
                    ? 'Destino / Endereço da Viagem *'
                    : 'Destino Previsto (Opcional)'}
                </Label>
                <span className="text-[10px] text-amber-900/70 font-medium">
                  {knownLocations.length} locais cadastrados
                </span>
              </div>

              {/* Seletor de Endereço Conhecido */}
              <div className="space-y-1">
                <Select
                  value={selectedLocationKey}
                  onValueChange={(val) => {
                    setSelectedLocationKey(val)
                    if (val !== 'outro') {
                      const found = knownLocations.find((l) => l.id === val)
                      if (found) {
                        setDestino(found.label || found.nome || '')
                      }
                    }
                  }}
                >
                  <SelectTrigger className="min-h-[48px] h-12 text-base lg:text-xs bg-white border-amber-300">
                    <SelectValue placeholder="Selecione um endereço cadastrado..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem
                      value="outro"
                      className="text-base lg:text-xs py-2.5 font-bold text-amber-900"
                    >
                      ✍️ Outro local (digitar endereço manualmente)
                    </SelectItem>

                    {/* Agrupamento: Sede da Empresa */}
                    {knownLocations
                      .filter((l) => l.tipo === 'empresa')
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-base lg:text-xs py-2.5">
                          🏢 {l.label}
                        </SelectItem>
                      ))}

                    {/* Agrupamento: Clientes (Matriz / Sede) */}
                    {knownLocations
                      .filter(
                        (l) =>
                          l.tipo === 'cliente' &&
                          !l.isUnidade &&
                          !l.id.startsWith('cliente_unidade_'),
                      )
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-base lg:text-xs py-2.5">
                          <span className="flex items-center gap-1.5">
                            <span>🏢</span>
                            <span>{l.label}</span>
                            <span className="text-xs lg:text-[10px] bg-slate-100 text-slate-700 px-1 py-0.2 rounded border border-slate-200 font-medium">
                              Sede / Matriz
                            </span>
                          </span>
                        </SelectItem>
                      ))}

                    {/* Agrupamento: Unidades / Obras de Clientes */}
                    {knownLocations
                      .filter(
                        (l) =>
                          l.tipo === 'cliente' &&
                          (l.isUnidade || l.id.startsWith('cliente_unidade_')),
                      )
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-base lg:text-xs py-2.5">
                          <span className="flex items-center gap-1.5 flex-wrap">
                            <span>📍</span>
                            <span className="font-semibold text-teal-900">
                              {l.nomeUnidade || l.label?.split('—')[0]?.trim()}
                            </span>
                            <span className="text-slate-400">—</span>
                            <span className="text-slate-700">
                              {l.nomeCliente ||
                                (l.label?.includes('—') ? l.label?.split('—')[1]?.trim() : '')}
                            </span>
                            <span className="text-xs lg:text-[10px] bg-teal-100 text-teal-800 font-semibold px-1.5 py-0.2 rounded border border-teal-200">
                              Unidade
                            </span>
                          </span>
                        </SelectItem>
                      ))}

                    {/* Agrupamento: Fornecedores */}
                    {knownLocations
                      .filter((l) => l.tipo === 'fornecedor')
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-base lg:text-xs py-2.5">
                          🏭 {l.label}
                        </SelectItem>
                      ))}

                    {/* Agrupamento: Residência de Colaboradores */}
                    {knownLocations
                      .filter((l) => l.tipo === 'residencia_funcionario' || l.tipo === 'residencia')
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-base lg:text-xs py-2.5">
                          🏠 {l.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Campo livre exibido quando "Outro local" for a opção ou se o usuário quiser detalhar */}
              {selectedLocationKey === 'outro' && (
                <div className="space-y-1 animate-in fade-in">
                  <Label className="text-base lg:text-[11px] font-bold lg:font-semibold text-slate-800 lg:text-slate-700">
                    Digite o nome do local ou endereço livre *
                  </Label>
                  <Input
                    value={destinoTextoLivre}
                    onChange={(e) => {
                      setDestinoTextoLivre(e.target.value)
                      setDestino(e.target.value)
                    }}
                    placeholder="Ex: Av. Paulista 1000, Obra do Metrô, Cartório central..."
                    className="min-h-[48px] h-12 text-base lg:text-xs bg-white"
                    required={
                      tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Início de Trajeto'
                    }
                  />
                </div>
              )}

              {/* Se selecionou um endereço conhecido, exibe detalhe do logradouro */}
              {selectedLocationKey !== 'outro' && (
                <div className="text-[11px] text-slate-600 bg-white/80 p-2 rounded-md border border-amber-200">
                  <span className="font-semibold text-slate-800">Endereço: </span>
                  {knownLocations.find((l) => l.id === selectedLocationKey)?.enderecoTexto ||
                    'Coordenadas cadastradas no sistema'}
                </div>
              )}

              {/* Botões Google Maps & Waze com coordenadas/endereço do destino */}
              {(() => {
                const isConhecido = selectedLocationKey && selectedLocationKey !== 'outro'
                const locConhecida = isConhecido
                  ? knownLocations.find((l) => l.id === selectedLocationKey)
                  : undefined

                // Falha B: coordenada SALVA do registro conhecido tem prioridade;
                // só cai para geocodificação se a coordenada salva não existir.
                const lat = locConhecida?.latitude ?? destinoGeocodeCoords?.latitude ?? null
                const lng = locConhecida?.longitude ?? destinoGeocodeCoords?.longitude ?? null
                const addressText =
                  locConhecida?.enderecoTexto ||
                  destinoTextoLivre.trim() ||
                  destino.trim() ||
                  undefined
                const title =
                  locConhecida?.label || locConhecida?.nome || destinoTextoLivre.trim() || undefined

                const target: NavigationTarget = {
                  latitude: lat,
                  longitude: lng,
                  addressText,
                  title,
                }

                if (!target.latitude && !target.longitude && !target.addressText) {
                  return null
                }

                return (
                  <div className="pt-1 animate-in fade-in">
                    <FleetNavigationActions
                      target={target}
                      variant="dialog"
                      customTitle="Abrir Rota no GPS (Maps / Waze)"
                      showAppOpenNotice={true}
                    />
                  </div>
                )
              })()}
            </div>

            {/* Vínculo com Ordem de Serviço (OS) & Custo de Deslocamento */}
            <div className="p-3 bg-indigo-50/60 border border-indigo-200/80 rounded-xl space-y-2.5">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="vinculo-os-check"
                  checked={vinculadaOs}
                  onCheckedChange={(checked) => {
                    const val = Boolean(checked)
                    setVinculadaOs(val)
                    if (!val) {
                      setSelectedOsId('')
                      setOsSearchQuery('')
                    }
                  }}
                  className="data-[state=checked]:bg-indigo-700 border-indigo-400"
                />
                <Label
                  htmlFor="vinculo-os-check"
                  className="text-xs font-bold text-indigo-950 cursor-pointer flex items-center gap-1.5"
                >
                  Esta visita / chegada está vinculada a uma Ordem de Serviço (OS)?
                </Label>
              </div>

              {vinculadaOs && (
                <div className="space-y-2 pt-1 border-t border-indigo-200/70 animate-in fade-in">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-indigo-900">
                      Selecione o Número da OS *
                    </Label>

                    {/* Filtro rápido / busca da OS se houver muitas */}
                    {serviceOrders.length > 5 && (
                      <Input
                        type="text"
                        placeholder="Buscar por número, cliente ou serviço..."
                        value={osSearchQuery}
                        onChange={(e) => setOsSearchQuery(e.target.value)}
                        className="h-8 text-[11px] bg-white mb-1.5"
                      />
                    )}

                    <Select value={selectedOsId} onValueChange={setSelectedOsId}>
                      <SelectTrigger className="h-10 text-xs bg-white border-indigo-300">
                        <SelectValue placeholder="Selecione a Ordem de Serviço..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-56">
                        {serviceOrders
                          .filter((so) => {
                            if (!osSearchQuery.trim()) return true
                            const q = osSearchQuery.toLowerCase()
                            const num = (so.numero || '').toLowerCase()
                            const desc = (so.descricao || '').toLowerCase()
                            const cli = (
                              so.expand?.cliente?.nome_fantasia ||
                              so.expand?.cliente?.nome_razao ||
                              ''
                            ).toLowerCase()
                            return num.includes(q) || desc.includes(q) || cli.includes(q)
                          })
                          .map((so) => (
                            <SelectItem key={so.id} value={so.id} className="text-xs">
                              <span className="font-mono font-bold text-indigo-900">
                                {so.numero}
                              </span>
                              {' — '}
                              <span className="font-medium text-slate-800">
                                {so.expand?.cliente?.nome_fantasia ||
                                  so.expand?.cliente?.nome_razao ||
                                  'Cliente'}
                              </span>
                              {so.descricao && (
                                <span className="text-slate-500">
                                  {' '}
                                  ({so.descricao.slice(0, 30)})
                                </span>
                              )}
                            </SelectItem>
                          ))}
                        {serviceOrders.length === 0 && (
                          <div className="p-2 text-xs text-slate-500 text-center">
                            {loadingOs
                              ? 'Carregando OSs...'
                              : 'Nenhuma OS aberta ou em andamento encontrada.'}
                          </div>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <p className="text-[10px] text-indigo-900/80 leading-relaxed bg-white/70 p-2 rounded-md border border-indigo-100">
                    💡 <strong>Custo de Deslocamento:</strong> Ao vincular a OS, o deslocamento será
                    computado automaticamente no custo do projeto correspondente. Trajetos sem OS
                    vinculada são contabilizados como custo operacional da frota.
                  </p>
                </div>
              )}
            </div>

            {/* Feedback Visual Imediato de Geolocalização (Cruzamento em Tempo Real) — Régua mobile textos ≥16px e alvos ≥48px */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-base lg:text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Navigation className="h-4 w-4 text-blue-800" />
                  Localização Detectada no Momento:
                </span>
                <button
                  type="button"
                  onClick={() => handleObterLocalizacaoFresca()}
                  disabled={isCapturingGps}
                  className="min-h-[44px] px-2 py-1 text-base lg:text-xs text-blue-800 hover:text-blue-950 underline font-bold disabled:opacity-50 flex items-center gap-1"
                >
                  <RefreshCw className="h-4 w-4" />
                  {isCapturingGps ? 'Buscando sinal fresco...' : 'Recapturar GPS'}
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

              {/* AVISO CLARO DE LOCALIZAÇÃO IMPRECISA OU INSUFICIENTE (accuracy > 50m ou sem GPS) */}
              {(isGpsImprecise || (geoResult?.accuracy != null && geoResult.accuracy > 50)) &&
                !geoResult?.withoutGeo && (
                  <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 text-sm lg:text-xs space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-amber-900 text-base lg:text-sm">
                          Localização imprecisa — accuracy {Math.round(geoResult?.accuracy || 0)}m
                        </p>
                        <p className="text-sm lg:text-[11px] text-amber-900 leading-snug">
                          Para evitar divergência falsa na chegada de trajeto, o sistema exige
                          precisão ≤ 50m. Aguarde o sinal de satélite estabilizar e clique em{' '}
                          <strong>Reobter localização</strong>.
                        </p>
                      </div>
                    </div>

                    {/* BOTÃO GRANDE (52px+) para reobter leitura fresca sem limpar campos */}
                    <Button
                      type="button"
                      onClick={() => handleObterLocalizacaoFresca()}
                      disabled={isCapturingGps}
                      className="w-full min-h-[52px] h-13 text-base font-bold bg-amber-600 hover:bg-amber-700 text-white flex items-center justify-center gap-2 rounded-xl shadow-md active:scale-95 transition-transform"
                    >
                      {isCapturingGps ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          Obtendo posição fresca (coletando satélites)...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-5 w-5" />
                          Reobter localização (leitura fresca)
                        </>
                      )}
                    </Button>

                    {/* Confirmação explícita para registrar mesmo com leitura imprecisa — Checkbox 24x24px */}
                    {(tipoRegistro === 'Chegada a Destino' ||
                      tipoRegistro === 'Fim de Trajeto') && (
                      <div className="pt-2 border-t border-amber-200 flex items-start gap-3">
                        <Checkbox
                          id="ignorar-imprecisao-gps"
                          checked={chegadaIgnorarImprecisaoGps}
                          onCheckedChange={(checked) =>
                            setChegadaIgnorarImprecisaoGps(Boolean(checked))
                          }
                          className="h-6 w-6 shrink-0 data-[state=checked]:bg-amber-600 border-amber-500 mt-0.5 cursor-pointer"
                        />
                        <Label
                          htmlFor="ignorar-imprecisao-gps"
                          className="text-sm lg:text-[11px] font-bold text-amber-950 cursor-pointer leading-tight"
                        >
                          Estou em local fechado/sem sinal e confirmo explicitamente registrar a
                          chegada com a precisão atual (±{Math.round(geoResult?.accuracy || 0)}m).
                        </Label>
                      </div>
                    )}
                  </div>
                )}

              {geoResult?.withoutGeo && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-amber-800">
                        Sinal de GPS/Mapa Indisponível no Momento
                      </p>
                      <p className="text-[10px] text-amber-700 leading-snug">
                        Não foi possível obter coordenadas via satélite/mapa.
                      </p>
                    </div>
                  </div>

                  {/* BOTÃO GRANDE (48px+) para tentar novamente */}
                  <Button
                    type="button"
                    onClick={() => handleObterLocalizacaoFresca()}
                    disabled={isCapturingGps}
                    className="w-full min-h-[48px] h-12 text-sm font-bold bg-amber-600 hover:bg-amber-700 text-white flex items-center justify-center gap-2 rounded-xl shadow-xs"
                  >
                    {isCapturingGps ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Tentando conexão GPS...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        Reobter localização
                      </>
                    )}
                  </Button>

                  {(tipoRegistro === 'Chegada a Destino' || tipoRegistro === 'Fim de Trajeto') && (
                    <div className="pt-2 border-t border-amber-200 flex items-start gap-3">
                      <Checkbox
                        id="ignorar-sem-gps"
                        checked={chegadaIgnorarImprecisaoGps}
                        onCheckedChange={(checked) =>
                          setChegadaIgnorarImprecisaoGps(Boolean(checked))
                        }
                        className="h-6 w-6 shrink-0 data-[state=checked]:bg-amber-600 border-amber-500 mt-0.5 cursor-pointer"
                      />
                      <Label
                        htmlFor="ignorar-sem-gps"
                        className="text-sm lg:text-[11px] font-bold text-amber-950 cursor-pointer leading-tight"
                      >
                        Confirmo registrar a chegada sem sinal de GPS (justificativa de FALHA DO
                        APLICATIVO se requerida).
                      </Label>
                    </div>
                  )}
                </div>
              )}

              <p className="text-[10px] text-slate-500">
                O cruzamento é automático e identifica clientes, unidades/obras, fornecedores e sede
                num raio de 500m. Não impede o registro.
              </p>
            </div>
            {/* ITEM 1: AVISO DE RODÍZIO PELO DESTINO DO APONTAMENTO */}
            {(avaliandoDestinoRodizio || destinoRodizioResult || destinoGeocodeFalhou) && (
              <div
                className={`p-3 rounded-xl border transition-all ${
                  destinoRodizioResult?.isRodizioActiveForVehicle || destinoManualDentroRodizio
                    ? 'bg-rose-50 border-rose-300 text-rose-950'
                    : destinoRodizioResult?.isInsideArea
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {destinoRodizioResult?.isRodizioActiveForVehicle || destinoManualDentroRodizio ? (
                    <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 text-xs flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5">
                        Rodízio SP — Destino do Apontamento:
                        {(destinoRodizioResult?.isInsideArea || destinoManualDentroRodizio) && (
                          <Badge
                            className={
                              destinoRodizioResult?.isRodizioActiveForVehicle ||
                              destinoManualDentroRodizio
                                ? 'bg-rose-600 text-white border-0 text-[10px]'
                                : 'bg-amber-600 text-white border-0 text-[10px]'
                            }
                          >
                            Destino na Área
                          </Badge>
                        )}
                      </span>
                      {destinoRodizioFonte && (
                        <span className="text-[10px] text-slate-500 font-medium">
                          {destinoRodizioFonte === 'cadastrado'
                            ? 'Coordenadas do local cadastrado'
                            : 'Endereço geocodificado'}
                        </span>
                      )}
                    </div>

                    {destinoRodizioResult ? (
                      <p className="text-[11px] leading-relaxed">
                        {destinoRodizioResult.ruleExplanation}
                      </p>
                    ) : avaliandoDestinoRodizio ? (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Avaliando rodízio no
                        destino...
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-600">
                        Não foi possível localizar as coordenadas do destino informado. O endereço
                        livre não pôde ser geocodificado.
                      </p>
                    )}

                    {/* Confirmação manual quando a geocodificação falha */}
                    {destinoGeocodeFalhou && !destinoRodizioResult && (
                      <div className="pt-2 mt-2 border-t border-slate-200 flex items-start gap-2 bg-white/70 p-2 rounded-lg">
                        <Checkbox
                          id="destino-manual-rodizio"
                          checked={destinoManualDentroRodizio}
                          onCheckedChange={(checked) =>
                            setDestinoManualDentroRodizio(Boolean(checked))
                          }
                          className="data-[state=checked]:bg-rose-600 border-rose-400 mt-0.5"
                        />
                        <Label
                          htmlFor="destino-manual-rodizio"
                          className="text-xs font-bold text-rose-950 cursor-pointer leading-tight"
                        >
                          Confirmo manualmente que o DESTINO está dentro da área de rodízio de SP
                          neste horário.
                        </Label>
                      </div>
                    )}

                    {/* Checkbox de Ciência Obrigatória se o destino estiver na restrição ativa */}
                    {(destinoRodizioResult?.isRodizioActiveForVehicle ||
                      destinoManualDentroRodizio) && (
                      <div className="pt-2 mt-2 border-t border-rose-200 flex items-start gap-2 bg-white/70 p-2 rounded-lg">
                        <Checkbox
                          id="ciencia-rodizio-destino"
                          checked={destinoCienciaRodizio}
                          onCheckedChange={(checked) => setDestinoCienciaRodizio(Boolean(checked))}
                          className="data-[state=checked]:bg-rose-600 border-rose-400 mt-0.5"
                        />
                        <Label
                          htmlFor="ciencia-rodizio-destino"
                          className="text-xs font-bold text-rose-950 cursor-pointer leading-tight"
                        >
                          Estou ciente de que circular no DESTINO indicado pode resultar em multa —
                          as regras de rodízio de SP se aplicam ao local e horário da placa{' '}
                          {destinoRodizioResult?.plateEndDigit
                            ? `(final ${destinoRodizioResult.plateEndDigit})`
                            : ''}
                          .
                        </Label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ITEM B: AVISO DE RODÍZIO MUNICIPAL DE SÃO PAULO */}
            {rodizioResult && (
              <div
                className={`p-3 rounded-xl border transition-all ${
                  rodizioResult.isRodizioActiveForVehicle
                    ? 'bg-rose-50 border-rose-300 text-rose-950'
                    : rodizioResult.isInsideArea
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {rodizioResult.isRodizioActiveForVehicle ? (
                    <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 text-xs flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold flex items-center gap-1.5">
                        Rodízio SP (Centro Expandido):
                        {rodizioResult.isInsideArea ? (
                          <Badge
                            className={
                              rodizioResult.isRodizioActiveForVehicle
                                ? 'bg-rose-600 text-white border-0 text-[10px]'
                                : 'bg-amber-600 text-white border-0 text-[10px]'
                            }
                          >
                            Dentro da Área
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-slate-600">
                            {rodizioResult.hasCoordinates ? 'Fora da Área' : 'Local Indisponível'}
                          </Badge>
                        )}
                      </span>
                      {rodizioResult.plateEndDigit && (
                        <span className="text-[10px] font-mono text-slate-600">
                          Final Placa: <strong>{rodizioResult.plateEndDigit}</strong>
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] leading-relaxed">{rodizioResult.ruleExplanation}</p>

                    {/* Checkbox de Ciência Obrigatória se estiver em restrição ativa */}
                    {rodizioResult.isRodizioActiveForVehicle && (
                      <div className="pt-2 mt-2 border-t border-rose-200 flex items-start gap-2 bg-white/70 p-2 rounded-lg">
                        <Checkbox
                          id="ciencia-rodizio"
                          checked={cienciaRodizio}
                          onCheckedChange={(checked) => setCienciaRodizio(Boolean(checked))}
                          className="data-[state=checked]:bg-rose-600 border-rose-400 mt-0.5"
                        />
                        <Label
                          htmlFor="ciencia-rodizio"
                          className="text-xs font-bold text-rose-950 cursor-pointer leading-tight"
                        >
                          Estou ciente das regras de rodízio de SP e assumo a responsabilidade pela
                          circulação neste horário.
                        </Label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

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
                className="flex items-center gap-6 pt-1"
              >
                <div className="flex items-center space-x-3">
                  <RadioGroupItem
                    value="nao"
                    id="avaria-nao"
                    className="h-6 w-6 shrink-0 border-slate-400"
                  />
                  <Label
                    htmlFor="avaria-nao"
                    className="text-base lg:text-xs font-semibold cursor-pointer"
                  >
                    Não (tudo ok)
                  </Label>
                </div>
                <div className="flex items-center space-x-3">
                  <RadioGroupItem
                    value="sim"
                    id="avaria-sim"
                    className="h-6 w-6 shrink-0 border-amber-500"
                  />
                  <Label
                    htmlFor="avaria-sim"
                    className="text-base lg:text-xs font-bold text-amber-900 cursor-pointer flex items-center gap-1.5"
                  >
                    <AlertTriangle className="h-4 w-4 text-amber-600" /> Sim, relatar avarias
                  </Label>
                </div>
              </RadioGroup>

              {/* Se houver avarias: pergunta se é INTERNA ou EXTERNA */}
              {houveAvaria && (
                <div className="pt-2 border-t border-slate-200 space-y-3.5 animate-in fade-in">
                  {/* Pergunta de Classificação: Interna ou Externa */}
                  <div className="space-y-1.5 p-2.5 rounded-xl bg-amber-100/60 border border-amber-300/80">
                    <Label className="text-xs font-bold text-amber-950 block">
                      A avaria é Interna ou Externa? *
                    </Label>
                    <p className="text-[11px] text-amber-900/80">
                      Externa exibe o desenho visto de cima para apontar os locais da lataria/vidro.
                      Interna abre descrição direta.
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setTipoAvaria('externa')}
                        className={`py-2 px-2 text-center rounded-lg text-[11px] font-bold flex flex-col items-center justify-center gap-1 border transition-all ${
                          tipoAvaria === 'externa'
                            ? 'bg-amber-600 text-white border-amber-700 shadow-xs ring-2 ring-amber-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span>🚗 Externa</span>
                        <span className="text-[9px] opacity-90 font-normal">Lataria / Vidros</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTipoAvaria('interna')}
                        className={`py-2 px-2 text-center rounded-lg text-[11px] font-bold flex flex-col items-center justify-center gap-1 border transition-all ${
                          tipoAvaria === 'interna'
                            ? 'bg-amber-600 text-white border-amber-700 shadow-xs ring-2 ring-amber-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span>💺 Interna</span>
                        <span className="text-[9px] opacity-90 font-normal">Cabine / Painel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTipoAvaria('sinistro')}
                        className={`py-2 px-2 text-center rounded-lg text-[11px] font-bold flex flex-col items-center justify-center gap-1 border transition-all ${
                          tipoAvaria === 'sinistro'
                            ? 'bg-rose-700 text-white border-rose-800 shadow-xs ring-2 ring-rose-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span>🚨 Sinistro</span>
                        <span className="text-[9px] opacity-90 font-normal">
                          Acidente / Colisão
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* CASO EXTERNA: Mostra o Desenho Top-Down do Veículo para apontar pontos */}
                  {tipoAvaria === 'externa' && (
                    <div className="space-y-2 p-3 bg-white rounded-xl border border-slate-300 shadow-xs animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-xs font-bold text-slate-900 block">
                            Diagrama do Veículo (Visto de Cima) *
                          </Label>
                          <p className="text-[11px] text-slate-500">
                            Toque no desenho para marcar o local exato de cada avaria externa.
                          </p>
                        </div>
                        {avariasPontos.length > 0 && (
                          <Badge className="bg-rose-600 text-white border-0 text-[10px]">
                            {avariasPontos.length} ponto(s)
                          </Badge>
                        )}
                      </div>

                      <VehicleDamageDiagram
                        pontos={avariasPontos}
                        onChangePontos={setAvariasPontos}
                        vehicleType={selectedVehicleObj?.tipo || 'Hatch'}
                        vehicleModel={selectedVehicleObj?.marca_modelo}
                      />

                      {/* Campo opcional de observação geral complementar */}
                      <div className="space-y-1 pt-2 border-t border-slate-100">
                        <Label className="text-[11px] font-semibold text-slate-700">
                          Observações Gerais / Detalhes Adicionais da Avaria Externa (Opcional)
                        </Label>
                        <Textarea
                          rows={2}
                          value={observacoesAvarias}
                          onChange={(e) => setObservacoesAvarias(e.target.value)}
                          placeholder="Ex: Ocorrido em manobra ao estacionar no cliente; para-lama riscado..."
                          className="text-xs bg-slate-50"
                        />
                      </div>
                    </div>
                  )}

                  {/* CASO INTERNA: Somente descrição direta */}
                  {tipoAvaria === 'interna' && (
                    <div className="space-y-1.5 p-3 bg-white rounded-xl border border-slate-300 shadow-xs animate-in fade-in">
                      <Label className="text-xs font-bold text-slate-900 block">
                        Descrição da Avaria Interna *
                      </Label>
                      <p className="text-[11px] text-slate-500">
                        Descreva o problema no interior do veículo (ex: rasgo no banco, saída de ar
                        quebrada, cinto travado, painel com avaria).
                      </p>
                      <Textarea
                        rows={3}
                        value={observacoesAvarias}
                        onChange={(e) => setObservacoesAvarias(e.target.value)}
                        placeholder="Descreva detalhadamente a avaria interna encontrada..."
                        className="text-xs"
                        required={houveAvaria && tipoAvaria === 'interna'}
                      />
                    </div>
                  )}

                  {/* CASO SINISTRO: Descrição do Sinistro + Pessoas Envolvidas + Veículos Envolvidos */}
                  {tipoAvaria === 'sinistro' && (
                    <div className="space-y-3.5 p-3.5 bg-rose-50/70 rounded-xl border border-rose-300 shadow-xs animate-in fade-in">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                        <div>
                          <Label className="text-xs font-bold text-rose-950 block">
                            Registro Detalhado de Sinistro / Acidente *
                          </Label>
                          <p className="text-[11px] text-rose-800">
                            Preencha as circunstâncias, pessoas e veículos da outra parte
                            envolvidos.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5 bg-white p-3 rounded-lg border border-rose-200">
                        <Label className="text-xs font-bold text-slate-900 block">
                          Relato do Sinistro (Circunstâncias e Danos) *
                        </Label>
                        <Textarea
                          rows={3}
                          value={observacoesAvarias}
                          onChange={(e) => setObservacoesAvarias(e.target.value)}
                          placeholder="Ex.: Colisão lateral no cruzamento; sem vítimas; parachoque danificado..."
                          className="text-xs"
                          required={houveAvaria && tipoAvaria === 'sinistro'}
                        />
                      </div>

                      {/* SEÇÃO DINÂMICA: PESSOAS ENVOLVIDAS */}
                      <div className="space-y-2 bg-white p-3 rounded-lg border border-rose-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              Pessoas Envolvidas ({pessoasEnvolvidas.length})
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Outros motoristas, passageiros, pedestres ou testemunhas
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setPessoasEnvolvidas((prev) => [
                                ...prev,
                                {
                                  id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                  nome: '',
                                  documento: '',
                                  cnh: '',
                                  telefone: '',
                                },
                              ])
                            }
                            className="h-7 text-xs border-rose-300 text-rose-800 hover:bg-rose-50"
                          >
                            + Adicionar Pessoa
                          </Button>
                        </div>

                        {pessoasEnvolvidas.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic p-2 bg-slate-50 rounded border border-dashed border-slate-300">
                            Nenhuma pessoa externa adicionada ainda. Clique em "+ Adicionar Pessoa"
                            se houver outra parte ou testemunha.
                          </p>
                        ) : (
                          <div className="space-y-2.5 pt-1">
                            {pessoasEnvolvidas.map((pessoa, pIdx) => (
                              <div
                                key={pessoa.id || pIdx}
                                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2 text-xs relative"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-800 text-[11px]">
                                    Pessoa #{pIdx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPessoasEnvolvidas((prev) =>
                                        prev.filter((_, idx) => idx !== pIdx),
                                      )
                                    }
                                    className="text-rose-600 hover:text-rose-800 text-[11px] font-semibold"
                                  >
                                    Remover
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Nome Completo *
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="Nome da pessoa"
                                      value={pessoa.nome}
                                      onChange={(e) => {
                                        const val = e.target.value
                                        setPessoasEnvolvidas((prev) =>
                                          prev.map((item, idx) =>
                                            idx === pIdx ? { ...item, nome: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white"
                                    />
                                  </div>
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Documento (RG / CPF) *
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="Ex.: 12.345.678-9 / CPF"
                                      value={pessoa.documento}
                                      onChange={(e) => {
                                        const val = e.target.value
                                        setPessoasEnvolvidas((prev) =>
                                          prev.map((item, idx) =>
                                            idx === pIdx ? { ...item, documento: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white"
                                    />
                                  </div>
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Número da CNH
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="CNH (se condutor)"
                                      value={pessoa.cnh || ''}
                                      onChange={(e) => {
                                        const val = e.target.value
                                        setPessoasEnvolvidas((prev) =>
                                          prev.map((item, idx) =>
                                            idx === pIdx ? { ...item, cnh: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white"
                                    />
                                  </div>
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Telefone de Contato
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="(11) 99999-9999"
                                      value={pessoa.telefone || ''}
                                      onChange={(e) => {
                                        const val = e.target.value
                                        setPessoasEnvolvidas((prev) =>
                                          prev.map((item, idx) =>
                                            idx === pIdx ? { ...item, telefone: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white"
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* SEÇÃO DINÂMICA: VEÍCULOS ENVOLVIDOS (DA OUTRA PARTE) */}
                      <div className="space-y-2 bg-white p-3 rounded-lg border border-rose-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              Veículos Envolvidos (Outra Parte) ({veiculosEnvolvidos.length})
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Modelo e placa do(s) outro(s) veículo(s) envolvido(s)
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setVeiculosEnvolvidos((prev) => [
                                ...prev,
                                {
                                  id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                  modelo: '',
                                  placa: '',
                                },
                              ])
                            }
                            className="h-7 text-xs border-rose-300 text-rose-800 hover:bg-rose-50"
                          >
                            + Adicionar Veículo
                          </Button>
                        </div>

                        {veiculosEnvolvidos.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic p-2 bg-slate-50 rounded border border-dashed border-slate-300">
                            Nenhum outro veículo adicionado ainda. Clique em "+ Adicionar Veículo"
                            para informar o carro da outra parte.
                          </p>
                        ) : (
                          <div className="space-y-2.5 pt-1">
                            {veiculosEnvolvidos.map((veic, vIdx) => (
                              <div
                                key={veic.id || vIdx}
                                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2 text-xs relative"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-800 text-[11px]">
                                    Veículo de Terceiro #{vIdx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVeiculosEnvolvidos((prev) =>
                                        prev.filter((_, idx) => idx !== vIdx),
                                      )
                                    }
                                    className="text-rose-600 hover:text-rose-800 text-[11px] font-semibold"
                                  >
                                    Remover
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Modelo / Marca *
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="Ex.: Fiat Strada Branco"
                                      value={veic.modelo}
                                      onChange={(e) => {
                                        const val = e.target.value
                                        setVeiculosEnvolvidos((prev) =>
                                          prev.map((item, idx) =>
                                            idx === vIdx ? { ...item, modelo: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white"
                                    />
                                  </div>
                                  <div className="space-y-0.5">
                                    <Label className="text-[10px] text-slate-600">
                                      Placa do Veículo *
                                    </Label>
                                    <Input
                                      type="text"
                                      placeholder="Ex.: ABC-1234 / ABC1D23"
                                      value={veic.placa}
                                      onChange={(e) => {
                                        const val = e.target.value.toUpperCase()
                                        setVeiculosEnvolvidos((prev) =>
                                          prev.map((item, idx) =>
                                            idx === vIdx ? { ...item, placa: val } : item,
                                          ),
                                        )
                                      }}
                                      className="h-8 text-xs bg-white font-mono uppercase"
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Fotos das Avarias (câmera ao vivo ou galeria) — Disponível para interna e externa */}
                  <div className="space-y-2 p-3 bg-white rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800">
                        Fotos das Avarias ({fotosAvarias.length}/10)
                      </Label>
                      <span className="text-[11px] text-slate-500">
                        Câmera do aparelho ou arquivo
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="h-9 text-xs flex-1 bg-white border-blue-800 text-blue-900 hover:bg-blue-50"
                      >
                        <Camera className="h-3.5 w-3.5 mr-1 text-blue-700" /> Tirar Foto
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
                      {/* Câmera NATIVA do dispositivo — sem getUserMedia */}
                      <input
                        ref={nativeCameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleNativeCameraPhoto}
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

                  {/* NOVO: Anexos de Documentos (BO, Orçamentos, Relatórios de Vistoria etc.) */}
                  <div className="space-y-2.5 p-3 bg-white rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Paperclip className="h-3.5 w-3.5 text-indigo-700" />
                        <Label className="text-xs font-semibold text-slate-800">
                          Documentos Anexos ({anexosAvarias.length})
                        </Label>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        BO, orçamentos, vistorias (PDF, imagens)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => anexosInputRef.current?.click()}
                        className="h-9 text-xs flex-1 bg-indigo-50/50 border-indigo-200 text-indigo-900 hover:bg-indigo-100/60 font-semibold"
                      >
                        <Paperclip className="h-3.5 w-3.5 mr-1.5 text-indigo-700" />
                        Anexar Arquivos (BO, Orçamento, Vistoria...)
                      </Button>
                      <input
                        ref={anexosInputRef}
                        type="file"
                        accept="application/pdf,image/*,.doc,.docx"
                        multiple
                        onChange={handleAnexosFileSelect}
                        className="hidden"
                      />
                    </div>

                    {/* Lista de documentos prontos para envio */}
                    {anexosAvarias.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {anexosAvarias.map((anexo, aIdx) => (
                          <div
                            key={aIdx}
                            className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
                                <span
                                  className="text-xs font-semibold text-slate-900 truncate"
                                  title={anexo.file.name}
                                >
                                  {anexo.file.name}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                                  ({(anexo.file.size / 1024).toFixed(0)} KB)
                                </span>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleRemoveAnexo(aIdx)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                title="Remover anexo"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div>
                                <Label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                                  Tipo / Etiqueta do Documento
                                </Label>
                                <select
                                  value={anexo.categoria}
                                  onChange={(e) =>
                                    handleUpdateAnexo(aIdx, {
                                      categoria: e.target.value as FleetAvariaAnexoCategoria,
                                    })
                                  }
                                  className="w-full h-7 text-xs px-2 rounded border border-slate-300 bg-white font-medium"
                                >
                                  <option value="boletim_ocorrencia">
                                    {CATEGORIA_LABELS.boletim_ocorrencia}
                                  </option>
                                  <option value="orcamento">{CATEGORIA_LABELS.orcamento}</option>
                                  <option value="vistoria">{CATEGORIA_LABELS.vistoria}</option>
                                  <option value="laudo_pericia">
                                    {CATEGORIA_LABELS.laudo_pericia}
                                  </option>
                                  <option value="comprovante_pagamento">
                                    {CATEGORIA_LABELS.comprovante_pagamento}
                                  </option>
                                  <option value="outro">{CATEGORIA_LABELS.outro}</option>
                                </select>
                              </div>

                              <div>
                                <Label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                                  Título / Identificação
                                </Label>
                                <Input
                                  type="text"
                                  value={anexo.titulo}
                                  onChange={(e) =>
                                    handleUpdateAnexo(aIdx, { titulo: e.target.value })
                                  }
                                  placeholder="Ex: Boletim 19283 / Orçamento ABC"
                                  className="h-7 text-xs bg-white"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="gap-3 pt-3 flex-col sm:flex-row pb-1 sm:pb-0">
              <Button
                type="submit"
                disabled={
                  saving ||
                  (km !== '' && Number(km) < lastKm) ||
                  (Boolean(rodizioResult?.isRodizioActiveForVehicle) && !cienciaRodizio) ||
                  ((Boolean(destinoRodizioResult?.isRodizioActiveForVehicle) ||
                    destinoManualDentroRodizio) &&
                    !destinoCienciaRodizio)
                }
                className="bg-blue-900 hover:bg-blue-950 text-white text-base min-h-[52px] h-13 font-bold w-full sm:w-auto order-1 sm:order-2 shadow-lg active:scale-95 transition-transform"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Salvando...
                  </>
                ) : (
                  `Confirmar ${tipoRegistro}`
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={onClose}
                className="text-base min-h-[48px] h-12 w-full sm:w-auto order-2 sm:order-1 border-slate-300 font-semibold"
              >
                Cancelar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* PARTE 1: Modal de Justificativa de Divergência de Local / KM ao Iniciar Trajeto */}
      <Dialog
        open={divergenciaModalOpen}
        onOpenChange={(val) => {
          if (!saving && !val) {
            setDivergenciaModalOpen(false)
          }
        }}
      >
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl max-h-[92vh] flex flex-col z-[60]">
          <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-orange-800 text-white p-4 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white/20 backdrop-blur-xs text-white">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Divergência de Local / Km Detectada
                </DialogTitle>
                <p className="text-xs text-amber-100 mt-0.5">
                  Confirmação obrigatória antes de iniciar o trajeto
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleConfirmDivergencia}
            className="p-4 space-y-4 overflow-y-auto flex-1"
          >
            {/* Informações detalhadas da divergência comparando Última Parada vs Atual */}
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 space-y-2 text-sm">
              <div className="font-bold text-amber-950 flex items-center justify-between">
                <span>Divergência apurada:</span>
                <Badge className="bg-amber-600 text-white border-0 text-xs py-0.5 px-2 font-semibold">
                  {divergenciaInfo?.tipo === 'local_e_km'
                    ? 'Local e Km Divergentes'
                    : divergenciaInfo?.tipo === 'local'
                      ? 'Local Divergente'
                      : 'Km Divergente'}
                </Badge>
              </div>

              {/* Comparativo de KM */}
              {divergenciaInfo?.temDivergenciaKm && (
                <div className="p-2.5 bg-white rounded-lg border border-amber-200 space-y-1">
                  <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Gauge className="h-4 w-4 text-blue-900" />
                    Quilometragem (Odômetro):
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <span className="text-slate-600 block text-xs">Última Parada:</span>
                      <strong className="text-slate-900 font-mono text-base">
                        {divergenciaInfo.kmAnterior.toLocaleString('pt-BR')} km
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-600 block text-xs">Informado Agora:</span>
                      <strong className="text-amber-800 font-mono font-black text-base">
                        {divergenciaInfo.kmInformado.toLocaleString('pt-BR')} km
                      </strong>
                      <span className="text-xs text-amber-700 ml-1 font-semibold">
                        (+
                        {(divergenciaInfo.kmInformado - divergenciaInfo.kmAnterior).toLocaleString(
                          'pt-BR',
                        )}{' '}
                        km)
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Comparativo de Local */}
              {divergenciaInfo?.temDivergenciaLocal && (
                <div className="p-2.5 bg-white rounded-lg border border-amber-200 space-y-1">
                  <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Navigation className="h-4 w-4 text-amber-700" />
                    Localização Geográfica:
                  </div>
                  <div className="space-y-1 text-sm">
                    <div>
                      <span className="text-slate-600 block text-xs">Local da Última Parada:</span>
                      <span className="text-slate-900 font-medium">
                        {divergenciaInfo.localAnterior || 'Não informado'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-600 block text-xs">Local Informado / Atual:</span>
                      <span className="text-amber-900 font-semibold">
                        {divergenciaInfo.localInformado || 'Local atual'}
                      </span>
                      {divergenciaInfo.distanciaMetros && (
                        <span className="text-xs text-amber-800 font-bold ml-1 block mt-0.5">
                          (~{formatDistance(divergenciaInfo.distanciaMetros)} de distância da última
                          parada)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Caixa de seleção com as opções estritas solicitadas pelo usuário */}
            <div className="space-y-2">
              <Label className="text-base font-bold text-slate-900 block">
                Selecione o Motivo da Divergência *
              </Label>
              <Select
                value={divergenciaMotivoCodigo}
                onValueChange={(val) =>
                  setDivergenciaMotivoCodigo(val as VehicleDivergenciaMotivoCodigo)
                }
              >
                <SelectTrigger className="min-h-[50px] h-12 text-base font-semibold bg-white border-slate-300">
                  <SelectValue placeholder="Selecione o motivo..." />
                </SelectTrigger>
                <SelectContent className="z-[70]">
                  <SelectItem value="USO POR OUTRA EQUIPE" className="text-base py-2.5 font-medium">
                    USO POR OUTRA EQUIPE
                  </SelectItem>
                  <SelectItem value="USO PARTICULAR" className="text-base py-2.5 font-medium">
                    USO PARTICULAR
                  </SelectItem>
                  <SelectItem value="REMOÇÃO POR GUINCHO" className="text-base py-2.5 font-medium">
                    REMOÇÃO POR GUINCHO
                  </SelectItem>
                  <SelectItem value="ERRO DE APONTAMENTO" className="text-base py-2.5 font-medium">
                    ERRO DE APONTAMENTO
                  </SelectItem>
                  <SelectItem value="FALHA DO APLICATIVO" className="text-base py-2.5 font-medium">
                    FALHA DO APLICATIVO
                  </SelectItem>
                  <SelectItem
                    value="ESTACIONAMENTO DISTANTE"
                    className="text-base py-2.5 font-medium"
                  >
                    ESTACIONAMENTO DISTANTE
                  </SelectItem>
                  <SelectItem value="OUTRO - INDICAR:" className="text-base py-2.5 font-medium">
                    OUTRO - INDICAR:
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Campo de texto livre obrigatório quando 'OUTRO - INDICAR:' for escolhido */}
            {divergenciaMotivoCodigo === 'OUTRO - INDICAR:' && (
              <div className="space-y-1.5 animate-in fade-in">
                <Label className="text-base font-semibold text-slate-800">
                  Descreva o Motivo da Divergência *
                </Label>
                <Textarea
                  rows={3}
                  value={divergenciaMotivoOutro}
                  onChange={(e) => setDivergenciaMotivoOutro(e.target.value)}
                  placeholder="Descreva detalhadamente o que causou a diferença de local ou km..."
                  className="text-base leading-relaxed"
                  required
                />
              </div>
            )}

            <p className="text-[11px] text-slate-500 italic leading-snug">
              Este motivo e a divergência detectada ficarão registrados no histórico do veículo para
              auditoria dos gestores.
            </p>

            <DialogFooter className="gap-2.5 pt-2 flex-col sm:flex-row">
              <Button
                type="submit"
                disabled={
                  saving ||
                  (divergenciaMotivoCodigo === 'OUTRO - INDICAR:' && !divergenciaMotivoOutro.trim())
                }
                className="bg-amber-700 hover:bg-amber-800 text-white text-base min-h-[52px] h-13 font-bold flex-1 order-1 sm:order-2 shadow-md active:scale-95 transition-transform"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Registrando...
                  </>
                ) : (
                  'Confirmar e Iniciar Trajeto'
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setDivergenciaModalOpen(false)}
                className="text-base min-h-[50px] h-12 flex-1 sm:flex-none border-slate-300 order-2 sm:order-1"
              >
                Voltar e Corrigir
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* POP-UP BLOQUEANTE DE RODÍZIO SP: Não-dispensável, ciência de risco de multa */}
      <Dialog
        open={rodizioPopupModalOpen}
        onOpenChange={() => {
          // Modal bloqueante não-dispensável (não fecha clicando fora nem escape)
        }}
      >
        <DialogContent
          className="max-w-md p-0 overflow-hidden rounded-2xl z-[80]"
          onPointerDownOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <div className="bg-gradient-to-r from-rose-700 via-rose-800 to-red-900 text-white p-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-white/20 backdrop-blur-xs text-white">
                <AlertTriangle className="h-6 w-6 text-white" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  ATENÇÃO: RISCO DE MULTA — RODÍZIO SP
                </DialogTitle>
                <p className="text-xs text-rose-100 mt-0.5 font-medium">
                  Veículo ou destino na área de restrição no horário proibido
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3.5 text-xs">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2 text-rose-950">
              <p className="font-bold text-rose-900 text-xs">
                ⚠️ O trajeto informado ou o veículo ({selectedVehicleObj?.placa || 'Placa'})
                coincide com as regras de restrição do Rodízio Municipal de São Paulo:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-rose-800">
                <li>
                  Horários de restrição: <strong>07h00 às 10h00</strong> e{' '}
                  <strong>17h00 às 20h00</strong>.
                </li>
                <li>Área do Centro Expandido (Mini-anel viário / Marginais).</li>
                <li>
                  Infração de trânsito: <strong>Multa de trânsito e 4 pontos na CNH</strong>.
                </li>
              </ul>
            </div>

            <p className="text-slate-600 text-[11px] leading-relaxed">
              O tráfego durante o horário de rodízio acarreta infração média e autuação automática
              por radares da CET. Caso necessite prosseguir em caráter emergencial ou sob
              autorização da empresa, sua ciência expressa ficará registrada no diário de bordo com
              data e hora.
            </p>

            <DialogFooter className="gap-2 pt-2 sm:flex-row flex-col">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRodizioPopupModalOpen(false)
                  setRodizioPopupAccepted(false)
                }}
                className="text-xs h-10 flex-1 border-slate-300"
              >
                Desistir / Voltar
              </Button>
              <Button
                type="button"
                onClick={handleAcceptRodizioPopup}
                className="bg-rose-700 hover:bg-rose-800 text-white text-xs h-10 font-bold flex-1"
              >
                Dou ciência e quero prosseguir
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* JUSTIFICATIVA DE CHEGADA DIVERGENTE: tolerância de 500m (conforme regra de negócio da frota) */}
      <Dialog
        open={chegadaDivergenciaModalOpen}
        onOpenChange={(val) => {
          if (!saving && !val) setChegadaDivergenciaModalOpen(false)
        }}
      >
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl z-[80]">
          <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-orange-800 text-white p-4 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white/20 backdrop-blur-xs text-white">
                <Navigation className="h-6 w-6" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-white">
                  Local de Chegada Divergente
                </DialogTitle>
                <p className="text-sm text-amber-100 mt-0.5">
                  Distância de ~{formatDistance(chegadaDivergenciaDistancia)} do destino original
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleConfirmChegadaDivergencia} className="p-4 space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-sm">
              <p className="text-amber-950 font-semibold leading-relaxed">
                Sua posição GPS atual está a{' '}
                <strong className="text-amber-900">
                  {formatDistance(chegadaDivergenciaDistancia)}
                </strong>{' '}
                do endereço previsto para esta viagem (tolerância de 500m excedida).
              </p>
              <p className="text-sm text-amber-900/90 leading-relaxed">
                Para manter a integridade do diário de bordo e auditoria operacional, selecione a
                justificativa da divergência:
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-base font-bold text-slate-900 block">
                Motivo da Chegada em Local Divergente *
              </Label>
              <Select
                value={chegadaJustificativaOpcao}
                onValueChange={(val) => setChegadaJustificativaOpcao(val)}
              >
                <SelectTrigger className="min-h-[50px] h-12 text-base font-semibold bg-white border-slate-300">
                  <SelectValue placeholder="Selecione o motivo..." />
                </SelectTrigger>
                <SelectContent className="z-[90]">
                  <SelectItem value="MUDANÇA DE TRAJETO" className="text-base py-2.5 font-medium">
                    MUDANÇA DE TRAJETO
                  </SelectItem>
                  <SelectItem
                    value="INDICAÇÃO INICIAL ERRADA"
                    className="text-base py-2.5 font-medium"
                  >
                    INDICAÇÃO INICIAL ERRADA
                  </SelectItem>
                  <SelectItem value="FALHA DO APLICATIVO" className="text-base py-2.5 font-medium">
                    FALHA DO APLICATIVO
                  </SelectItem>
                  <SelectItem
                    value="ESTACIONAMENTO DISTANTE"
                    className="text-base py-2.5 font-medium"
                  >
                    ESTACIONAMENTO DISTANTE
                  </SelectItem>
                  <SelectItem value="Outro: especificar" className="text-base py-2.5 font-medium">
                    Outro: especificar
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {chegadaJustificativaOpcao === 'Outro: especificar' && (
              <div className="space-y-1.5 animate-in fade-in">
                <Label className="text-base font-semibold text-slate-800">
                  Especifique a Justificativa *
                </Label>
                <Textarea
                  rows={3}
                  value={chegadaJustificativaOutro}
                  onChange={(e) => setChegadaJustificativaOutro(e.target.value)}
                  placeholder="Descreva o motivo da chegada neste local..."
                  className="text-base leading-relaxed"
                  required
                />
              </div>
            )}

            <DialogFooter className="gap-2.5 pt-2 flex-col sm:flex-row">
              <Button
                type="submit"
                disabled={
                  saving ||
                  (chegadaJustificativaOpcao === 'Outro: especificar' &&
                    !chegadaJustificativaOutro.trim())
                }
                className="bg-amber-700 hover:bg-amber-800 text-white text-base min-h-[52px] h-13 font-bold flex-1 order-1 sm:order-2 shadow-md active:scale-95 transition-transform"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Registrando...
                  </>
                ) : (
                  'Confirmar Chegada'
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setChegadaDivergenciaModalOpen(false)}
                className="text-base min-h-[50px] h-12 flex-1 sm:flex-none border-slate-300 order-2 sm:order-1"
              >
                Voltar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
