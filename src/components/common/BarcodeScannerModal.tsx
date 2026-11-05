import React, { useEffect, useRef, useState, useId } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Camera,
  X,
  AlertCircle,
  CheckCircle2,
  Flashlight,
  RefreshCw,
  Keyboard,
  ScanLine,
} from 'lucide-react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'

export interface BarcodeScannerModalProps {
  open: boolean
  onClose: () => void
  onScan: (code: string) => void
  title?: string
  description?: string
  placeholderManual?: string
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  onClose,
  onScan,
  title = 'Leitor de QR Code & Código de Barras',
  description = 'Aponte a câmera para o QR code ou código de barras do equipamento',
  placeholderManual = 'Ou digite o número de série manualmente...',
}) => {
  const containerId = useId().replace(/:/g, '')
  const elementId = `reader-${containerId}`

  const scannerRef = useRef<Html5Qrcode | null>(null)
  const isRunningRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [scannedValue, setScannedValue] = useState<string | null>(null)
  const [manualInput, setManualInput] = useState('')
  const [torchOn, setTorchOn] = useState(false)
  const [hasTorch, setHasTorch] = useState(false)
  const [activeFacingMode, setActiveFacingMode] = useState<'environment' | 'user'>('environment')

  const playBeep = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        const ctx = new AudioCtx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(880, ctx.currentTime)
        gain.gain.setValueAtTime(0.2, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.15)
      }
    } catch {
      // Ignora se navegador bloquear áudio
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(120)
      } catch {
        // Ignora
      }
    }
  }

  const stopScanner = async () => {
    if (scannerRef.current && isRunningRef.current) {
      try {
        await scannerRef.current.stop()
      } catch (e) {
        console.warn('Erro ao parar scanner:', e)
      } finally {
        isRunningRef.current = false
      }
    }
  }

  const handleSuccessfulScan = (decodedText: string) => {
    const cleaned = decodedText.trim()
    if (!cleaned) return
    playBeep()
    setScannedValue(cleaned)
    stopScanner()
    // Pequeno delay visual para o usuário ver o feedback verde
    setTimeout(() => {
      onScan(cleaned)
      onClose()
    }, 450)
  }

  const startScanner = async (facingMode: 'environment' | 'user' = activeFacingMode) => {
    setError(null)
    setPermissionDenied(false)
    setScannedValue(null)

    await stopScanner()

    // Aguarda container estar montado no DOM
    const el = document.getElementById(elementId)
    if (!el) {
      setTimeout(() => startScanner(facingMode), 100)
      return
    }

    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(elementId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
          verbose: false,
        })
      }

      await scannerRef.current.start(
        { facingMode: { exact: facingMode } },
        {
          fps: 15,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight)
            const qrEdge = Math.max(180, Math.floor(minEdge * 0.72))
            return { width: qrEdge, height: Math.floor(qrEdge * 0.75) }
          },
          aspectRatio: 1.0,
        },
        (decodedText) => {
          handleSuccessfulScan(decodedText)
        },
        () => {
          // Erro de frame individual (não detectado neste tick) - ignorar
        },
      )
      isRunningRef.current = true

      // Checa suporte a lanterna
      try {
        const capabilities = scannerRef.current.getRunningTrackCameraCapabilities()
        if (capabilities && typeof capabilities.torchFeature === 'function') {
          const torchFeat = capabilities.torchFeature()
          setHasTorch(torchFeat.isSupported())
        }
      } catch {
        setHasTorch(false)
      }
    } catch (err: unknown) {
      console.warn('Falha ao iniciar câmera com facingMode exato, tentando padrão:', err)
      // Tentar sem "exact" (muito comum falhar em webviews ou desktops)
      try {
        if (scannerRef.current) {
          await scannerRef.current.start(
            { facingMode: facingMode },
            {
              fps: 15,
              qrbox: (viewfinderWidth, viewfinderHeight) => {
                const minEdge = Math.min(viewfinderWidth, viewfinderHeight)
                const qrEdge = Math.max(180, Math.floor(minEdge * 0.72))
                return { width: qrEdge, height: Math.floor(qrEdge * 0.75) }
              },
            },
            (decodedText) => {
              handleSuccessfulScan(decodedText)
            },
            () => {},
          )
          isRunningRef.current = true
          return
        }
      } catch (fallbackErr: unknown) {
        const msg = String(fallbackErr || err)
        const isDenied =
          msg.includes('NotAllowedError') ||
          msg.includes('Permission') ||
          msg.includes('permissão') ||
          msg.includes('denied')

        setPermissionDenied(isDenied)
        if (isDenied) {
          setError(
            'Permissão de câmera negada. Permita o uso da câmera nas configurações do navegador ou utilize a digitação manual abaixo.',
          )
        } else {
          setError(
            'Não foi possível iniciar a câmera neste dispositivo. Utilize a digitação manual abaixo.',
          )
        }
        isRunningRef.current = false
      }
    }
  }

  const toggleTorch = async () => {
    if (!scannerRef.current || !isRunningRef.current) return
    try {
      const capabilities = scannerRef.current.getRunningTrackCameraCapabilities()
      const torchFeat = capabilities?.torchFeature?.()
      if (torchFeat && torchFeat.isSupported()) {
        const nextState = !torchOn
        await torchFeat.apply(nextState)
        setTorchOn(nextState)
      }
    } catch (e) {
      console.warn('Erro ao alternar lanterna:', e)
    }
  }

  const switchCamera = async () => {
    const nextMode = activeFacingMode === 'environment' ? 'user' : 'environment'
    setActiveFacingMode(nextMode)
    await startScanner(nextMode)
  }

  const handleApplyManual = () => {
    const val = manualInput.trim()
    if (!val) return
    onScan(val)
    onClose()
  }

  useEffect(() => {
    if (open) {
      setManualInput('')
      setScannedValue(null)
      setError(null)
      // Delay mínimo para garantir render do DialogContent
      const timer = setTimeout(() => {
        startScanner('environment')
      }, 150)
      return () => {
        clearTimeout(timer)
        stopScanner()
      }
    } else {
      stopScanner()
    }
  }, [open])

  // Limpa ao desmontar
  useEffect(() => {
    return () => {
      stopScanner()
      if (scannerRef.current) {
        try {
          scannerRef.current.clear()
        } catch {
          // Ignora
        }
        scannerRef.current = null
      }
    }
  }, [])

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden bg-slate-900 text-white border-slate-800">
        <DialogHeader className="p-4 pb-2 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0">
                <ScanLine className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-sm font-bold text-white flex items-center gap-2">
                  {title}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-400">
                  {description}
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-800 rounded-full"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Área da Câmera */}
        <div className="relative bg-black min-h-[300px] flex items-center justify-center overflow-hidden">
          {/* Container HTML5-QRCode */}
          <div
            id={elementId}
            className="w-full max-w-[380px] aspect-square overflow-hidden [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
          />

          {/* Feedback de sucesso */}
          {scannedValue && (
            <div className="absolute inset-0 bg-emerald-950/90 z-20 flex flex-col items-center justify-center p-4 text-center animate-in fade-in zoom-in duration-200">
              <CheckCircle2 className="h-16 w-16 text-emerald-400 mb-2" />
              <h3 className="text-base font-bold text-white">Código Lido com Sucesso!</h3>
              <p className="text-lg font-mono font-black text-emerald-300 mt-1 bg-emerald-900/60 px-3 py-1 rounded-md border border-emerald-500/40">
                {scannedValue}
              </p>
              <p className="text-xs text-emerald-200/80 mt-2">Aplicando ao campo...</p>
            </div>
          )}

          {/* Feedback de erro / permissão negada */}
          {error && !scannedValue && (
            <div className="absolute inset-0 bg-slate-900/95 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center">
                <AlertCircle className="h-7 w-7" />
              </div>
              <h4 className="text-sm font-bold text-white">
                {permissionDenied ? 'Acesso à Câmera Bloqueado' : 'Câmera Indisponível'}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xs">{error}</p>

              <div className="pt-2 flex flex-col sm:flex-row gap-2 w-full max-w-xs">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => startScanner(activeFacingMode)}
                  className="h-10 text-xs border-slate-700 bg-slate-800 hover:bg-slate-700 text-white flex-1"
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Tentar Novamente
                </Button>
              </div>
            </div>
          )}

          {/* Controles sobrepostos na câmera: Lanterna e Trocar Câmera */}
          {!error && !scannedValue && (
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-full backdrop-blur-xs border border-white/10">
              {hasTorch && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={toggleTorch}
                  title={torchOn ? 'Desligar Lanterna' : 'Ligar Lanterna'}
                  className={`h-9 w-9 rounded-full ${
                    torchOn ? 'bg-amber-500 text-slate-950' : 'text-white hover:bg-white/10'
                  }`}
                >
                  <Flashlight className="h-4 w-4" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={switchCamera}
                title="Alternar Câmera"
                className="h-9 w-9 rounded-full text-white hover:bg-white/10"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Guia visual de enquadramento se ativo */}
          {!error && !scannedValue && (
            <div className="pointer-events-none absolute inset-x-8 top-10 bottom-10 border-2 border-dashed border-teal-400/60 rounded-xl flex items-center justify-center">
              <span className="text-[10px] text-teal-300 bg-slate-950/80 px-2 py-0.5 rounded uppercase tracking-wider font-semibold border border-teal-500/30">
                Alinhe o código aqui
              </span>
            </div>
          )}
        </div>

        {/* Rodapé com Digitação Manual (sempre acessível para nunca travar o usuário) */}
        <div className="p-3.5 bg-slate-950 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
            <span className="flex items-center gap-1.5">
              <Keyboard className="h-3.5 w-3.5 text-slate-400" />
              Entrada Manual (Alternativa)
            </span>
            <Badge variant="outline" className="text-[10px] border-slate-700 text-slate-300">
              Manual ou Câmera
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <Input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleApplyManual()
                }
              }}
              placeholder={placeholderManual}
              className="h-11 text-xs bg-slate-900 border-slate-700 text-white placeholder:text-slate-500 font-mono font-medium focus-visible:ring-teal-500"
            />
            <Button
              type="button"
              onClick={handleApplyManual}
              disabled={!manualInput.trim()}
              className="h-11 px-4 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shrink-0"
            >
              Aplicar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default BarcodeScannerModal
