import React, { useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Camera, RefreshCw, Check, X, MapPin, AlertTriangle } from 'lucide-react'
import { captureCurrentCoordinates, GeoLocationResult } from '@/services/timeClockService'
import { useToast } from '@/hooks/use-toast'

export interface LiveCameraCaptureModalProps {
  open: boolean
  onClose: () => void
  onCapture: (photoDataUrl: string, geo?: GeoLocationResult, timestamp?: string) => void
  title?: string
  /**
   * false (padrão): renderiza SEM portal (fluxo normal, dentro do Dialog).
   * true: portal em document.body — apenas para quem abria fora de Dialog e
   * dependia do portal (fluxo de OS). Comportamento antigo preservado.
   */
  portal?: boolean
}

export default function LiveCameraCaptureModal({
  open,
  onCapture,
  onClose,
  portal = false,
  title = 'Foto ao Vivo da OS (Câmera do Celular)',
}: LiveCameraCaptureModalProps) {
  const { toast } = useToast()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const [cameraActive, setCameraActive] = useState(false)
  const [isInitializingCamera, setIsInitializingCamera] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null)
  const [isGettingGps, setIsGettingGps] = useState(false)
  const [currentGps, setCurrentGps] = useState<GeoLocationResult | null>(null)
  const [capturedTime, setCapturedTime] = useState<string>('')

  // Parar qualquer stream aberto
  const stopCamera = () => {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop()
          } catch {
            /* ignore */
          }
        })
      } catch {
        /* intentionally ignored */
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null
      } catch {
        /* ignore */
      }
    }
    setCameraActive(false)
    setIsInitializingCamera(false)
  }

  // Abre câmera nativa via input capture="environment" como fallback
  const triggerNativeCamera = () => {
    stopCamera()
    if (fileInputRef.current) {
      fileInputRef.current.click()
    }
  }

  const handleNativeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const img = new Image()
    const reader = new FileReader()

    reader.onload = (readEvent) => {
      const src = readEvent.target?.result as string
      if (!src) return

      img.onload = () => {
        const canvas = document.createElement('canvas')
        const MAX_WIDTH = 1280
        const MAX_HEIGHT = 1280
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width)
            width = MAX_WIDTH
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height)
            height = MAX_HEIGHT
          }
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
          setCapturedPhotoUrl(dataUrl)
          setCapturedTime(new Date().toLocaleString('pt-BR'))
          setCameraActive(false)
        }
      }
      img.onerror = () => {
        toast({
          title: 'Erro ao carregar foto',
          description: 'Não foi possível processar a foto tirada pela câmera.',
          variant: 'destructive',
        })
      }
      img.src = src
    }

    reader.readAsDataURL(file)
    e.target.value = ''
  }

  // Conecta o stream ao vídeo assim que o vídeo montar no DOM
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      const video = videoRef.current
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current
        video.play().catch((err) => {
          console.warn('Falha ao iniciar vídeo:', err)
        })
      }
    }
  }, [cameraActive])

  // Iniciar câmera traseira (environment) em tempo real
  const startCamera = async () => {
    setCameraError(null)
    setCapturedPhotoUrl(null)
    setIsInitializingCamera(true)

    // Checagem de suporte a getUserMedia
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError('Câmera em tempo real não suportada neste ambiente. Abrindo câmera nativa...')
      setIsInitializingCamera(false)
      triggerNativeCamera()
      return
    }

    try {
      let stream: MediaStream | null = null

      // Tentativa 1: câmera traseira (facingMode: environment)
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch (errEnv) {
        console.warn('Tentativa 1 (environment com resolução) falhou:', errEnv)
        try {
          // Tentativa 2: facingMode: environment simples
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
          })
        } catch (errEnv2) {
          console.warn('Tentativa 2 (environment simples) falhou:', errEnv2)
          // Tentativa 3: qualquer câmera disponível
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        }
      }

      if (!stream) {
        throw new Error('Não foi possível obter o fluxo de vídeo da câmera.')
      }

      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        try {
          await videoRef.current.play()
        } catch (playErr) {
          console.warn('Aviso play vídeo:', playErr)
        }
      }

      setCameraActive(true)
      setIsInitializingCamera(false)
    } catch (err: any) {
      console.warn('Erro ao acionar câmera via getUserMedia:', err)
      setIsInitializingCamera(false)
      setCameraActive(false)
      setCameraError(
        'Não foi possível abrir o preview ao vivo da câmera. Acionando câmera do dispositivo...',
      )
      toast({
        title: 'Câmera do Celular',
        description: 'Abrindo seletor da câmera nativa para foto ao vivo.',
      })
      setTimeout(() => {
        triggerNativeCamera()
      }, 300)
    }
  }

  // Tira a foto a partir do canvas do frame do vídeo
  const takeLiveSnapshot = () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return

    const width = video.videoWidth || 1280
    const height = video.videoHeight || 720
    canvas.width = width
    canvas.height = height

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.drawImage(video, 0, 0, width, height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85)

    setCapturedPhotoUrl(dataUrl)
    setCapturedTime(new Date().toLocaleString('pt-BR'))
    stopCamera()
  }

  const retake = () => {
    setCapturedPhotoUrl(null)
    setCapturedTime('')
    startCamera()
  }

  const handleConfirmPhoto = () => {
    if (!capturedPhotoUrl) return
    onCapture(capturedPhotoUrl, currentGps || undefined, capturedTime)
    onClose()
  }

  // Ao abrir o modal, capturar GPS e abrir câmera
  useEffect(() => {
    if (open) {
      setIsGettingGps(true)
      captureCurrentCoordinates()
        .then((res) => {
          setCurrentGps(res)
          setIsGettingGps(false)
        })
        .catch(() => {
          setIsGettingGps(false)
        })

      startCamera()
    } else {
      stopCamera()
      setCapturedPhotoUrl(null)
    }

    return () => {
      stopCamera()
    }
  }, [open])

  if (!open) return null

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 animate-in fade-in pointer-events-auto"
      style={{ zIndex: 9999, pointerEvents: 'auto' }}
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[95vh] relative z-10">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-teal-500/20 text-teal-300">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight text-white">{title}</h3>
              <p className="text-[11px] text-blue-200">
                Captura obrigatória em campo com registro de GPS
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Input file capture=environment como fallback nativo do celular */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleNativeFileChange}
          className="hidden"
        />

        {/* Canvas invisível para snapshot */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Corpo com visualização da Câmera ou da Foto tirada */}
        <div className="p-4 space-y-3 flex-1 overflow-y-auto">
          {/* Tag de GPS */}
          <div className="flex items-center justify-between p-2 rounded-md bg-slate-50 border border-slate-200 text-xs">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
              <span className="font-semibold text-slate-700">Localização / GPS:</span>
            </div>
            {isGettingGps ? (
              <span className="text-[11px] text-slate-500 animate-pulse">Obtendo GPS...</span>
            ) : currentGps && !currentGps.withoutGeo ? (
              <span className="text-[11px] font-mono font-bold text-teal-700 truncate max-w-[240px]">
                {currentGps.addressText ||
                  `${currentGps.latitude?.toFixed(5)}, ${currentGps.longitude?.toFixed(5)}`}
              </span>
            ) : (
              <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 text-amber-500" /> GPS indisponível
              </span>
            )}
          </div>

          {/* Área de Visualização */}
          <div className="relative rounded-lg overflow-hidden bg-slate-900 border border-slate-800 aspect-4/3 flex items-center justify-center">
            {capturedPhotoUrl ? (
              // Exibe a foto capturada
              <div className="relative w-full h-full">
                <img
                  src={capturedPhotoUrl}
                  alt="Foto capturada ao vivo"
                  className="w-full h-full object-contain bg-black"
                />
                <div className="absolute bottom-2 left-2 right-2 bg-slate-950/80 backdrop-blur-xs text-white p-2 rounded text-[11px] space-y-0.5 border border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-400">Foto Registrada ao Vivo</span>
                    <span className="font-mono text-[10px] text-slate-300">{capturedTime}</span>
                  </div>
                  {currentGps?.addressText && (
                    <div className="text-[10px] text-slate-300 font-mono truncate">
                      {currentGps.addressText}
                    </div>
                  )}
                </div>
              </div>
            ) : cameraActive ? (
              // Preview do vídeo ao vivo da câmera
              <div className="relative w-full h-full">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2 left-2">
                  <Badge className="bg-rose-600 text-white border-0 text-[10px] flex items-center gap-1 font-bold animate-pulse">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" /> AO VIVO
                  </Badge>
                </div>
              </div>
            ) : (
              // Estado de carregamento ou fallback
              <div className="p-6 text-center text-slate-300 space-y-3">
                {isInitializingCamera ? (
                  <>
                    <RefreshCw className="h-8 w-8 mx-auto animate-spin text-teal-400" />
                    <p className="text-xs">Inicializando câmera do aparelho...</p>
                  </>
                ) : (
                  <>
                    <Camera className="h-10 w-10 mx-auto text-slate-500" />
                    <p className="text-xs text-slate-400">
                      {cameraError || 'Pré-visualização em tempo real.'}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={triggerNativeCamera}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
                    >
                      Abrir Câmera do Celular
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé com botões de disparo */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-xs text-slate-600"
          >
            Cancelar
          </Button>

          <div className="flex items-center gap-2">
            {capturedPhotoUrl ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={retake}
                  className="text-xs border-slate-300 text-slate-700"
                >
                  <RefreshCw className="mr-1 h-3.5 w-3.5" /> Tirar Outra
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmPhoto}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Check className="mr-1 h-3.5 w-3.5" /> Usar Esta Foto
                </Button>
              </>
            ) : cameraActive ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={triggerNativeCamera}
                  className="text-xs border-slate-300 text-slate-700"
                  title="Utilizar o app de câmera padrão do celular"
                >
                  Câmera Nativa
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={takeLiveSnapshot}
                  className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold px-4"
                >
                  <Camera className="mr-1.5 h-4 w-4 text-teal-400" /> Capturar Foto Agora
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={triggerNativeCamera}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Camera className="mr-1.5 h-4 w-4" /> Disparar Câmera
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )

  if (portal && typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body)
  }

  return modalContent
}
