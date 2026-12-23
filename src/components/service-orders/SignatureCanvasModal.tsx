import React, { useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Eraser, Check, X, PenTool } from 'lucide-react'
import { comprimirAssinaturaParaDataUrl } from '@/lib/imagem'

export interface SignatureCanvasModalProps {
  open: boolean
  title?: string
  signerRole: 'tecnico' | 'cliente'
  defaultSignerName?: string
  initialSignerName?: string
  initialDataUrl?: string
  onSave: (dataUrl: string, signerName?: string) => void
  onClose: () => void
}

export default function SignatureCanvasModal({
  open,
  title,
  signerRole,
  defaultSignerName = '',
  initialSignerName = '',
  initialDataUrl,
  onSave,
  onClose,
}: SignatureCanvasModalProps) {
  const effectiveInitialName = initialSignerName || defaultSignerName || ''
  const effectiveTitle =
    title ||
    (signerRole === 'tecnico'
      ? 'Assinatura do Técnico Responsável'
      : 'Assinatura - Conclusão da Atividade')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasDrawn, setHasDrawn] = useState(false)
  const [signerName, setSignerName] = useState(effectiveInitialName)

  useEffect(() => {
    if (open) {
      setSignerName(effectiveInitialName)
      setHasDrawn(Boolean(initialDataUrl))
      setTimeout(() => {
        initCanvas()
      }, 100)
    }
  }, [open, effectiveInitialName, initialDataUrl])

  const initCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Ajustar tamanho real do canvas com base na largura do container
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(rect.width * dpr)
    canvas.height = Math.round(rect.height * dpr)
    ctx.scale(dpr, dpr)

    // Fundo branco limpo
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)

    // Linha guia de assinatura
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(20, rect.height - 35)
    ctx.lineTo(rect.width - 20, rect.height - 35)
    ctx.stroke()

    // Configuração do traço da caneta
    ctx.strokeStyle = '#0f172a' // cor azul escuro/grafite corporativo
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Se já havia assinatura gravada, recarrega
    if (initialDataUrl) {
      const img = new Image()
      img.onload = () => {
        ctx.drawImage(img, 0, 0, rect.width, rect.height)
      }
      img.src = initialDataUrl
    }
  }

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const { x, y } = getPointerPos(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
    // Desenha um ponto imediato caso seja apenas um toque curto
    ctx.lineTo(x, y + 0.1)
    ctx.stroke()
    setIsDrawing(true)
    setHasDrawn(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const { x, y } = getPointerPos(e)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDrawing) {
      e.preventDefault()
      const canvas = canvasRef.current
      if (canvas) {
        try {
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId)
          }
        } catch {
          /* ignore */
        }
      }
      setIsDrawing(false)
    }
  }

  const handleClear = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rect = canvas.getBoundingClientRect()

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)

    // Linha guia
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(20, rect.height - 35)
    ctx.lineTo(rect.width - 20, rect.height - 35)
    ctx.stroke()

    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.5
    setHasDrawn(false)
  }

  const [gerando, setGerando] = useState(false)

  const handleConfirm = async () => {
    const canvas = canvasRef.current
    if (!canvas || gerando) return
    setGerando(true)
    // Gera imagem compacta da assinatura: canvas full-res (dpr) vira JPEG
    // redimensionado (≤900px) com fundo branco — nunca um PNG base64 gigante
    // (causa raiz do erro "maximum allowed JSON size is 1048576 bytes").
    try {
      const pngTemporario = canvas.toDataURL('image/png')
      const dataUrl = await comprimirAssinaturaParaDataUrl(pngTemporario)
      onSave(dataUrl, signerName.trim())
      onClose()
    } catch {
      // Canvas indisponível para compressão: mantém o PNG direto (comportamento anterior)
      onSave(canvas.toDataURL('image/png'), signerName.trim())
      onClose()
    } finally {
      setGerando(false)
    }
  }

  if (!open) return null

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 animate-in fade-in"
      style={{ zIndex: 9999 }}
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] relative z-10">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-amber-400/20 text-amber-300">
              <PenTool className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight text-white">{effectiveTitle}</h3>
              <p className="text-[11px] text-blue-200">
                {signerRole === 'tecnico'
                  ? 'Assinatura do Técnico Responsável na tela do celular'
                  : 'Identificação e assinatura de conclusão da atividade no local'}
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

        {/* Corpo com input do nome e canvas */}
        <div className="p-4 space-y-3 flex-1 overflow-y-auto">
          {signerRole === 'cliente' && (
            <div className="space-y-1.5 p-3 bg-blue-50/60 rounded-lg border border-blue-200">
              <label className="text-xs font-bold text-slate-800 block">
                Nome da Pessoa que vai Assinar (Conclusão da Atividade) *
              </label>
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Nome completo de quem recebeu/acompanhou no local (Ex: Carlos Alberto da Silva)"
                className="w-full h-11 text-sm px-3 rounded-md border border-slate-300 bg-white text-slate-900 shadow-xs focus:outline-hidden focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                autoFocus
              />
              <p className="text-[10px] text-slate-500">
                Este nome constará no formulário impresso como a pessoa que concluiu/recebeu a
                atividade no local.
              </p>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Desenhe a assinatura abaixo com o dedo ou caneta touch:
              </span>
              <button
                type="button"
                onClick={handleClear}
                className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-rose-50"
              >
                <Eraser className="h-3 w-3" /> Limpar
              </button>
            </div>

            <div className="relative border-2 border-dashed border-slate-300 rounded-lg overflow-hidden bg-white select-none touch-none">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-48 cursor-crosshair block select-none touch-none"
                style={{ touchAction: 'none' }}
              />
              {!hasDrawn && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs italic select-none">
                  Assine aqui com o dedo ou caneta touch...
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-400 text-center">
              A assinatura será gravada na OS e impressa no documento oficial de entrega técnica.
            </p>
          </div>
        </div>

        {/* Rodapé com botões de ação */}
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClear}
              className="text-xs border-slate-300 text-slate-700"
            >
              <Eraser className="mr-1 h-3.5 w-3.5" /> Limpar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirm}
              disabled={!hasDrawn || gerando}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Check className="mr-1 h-3.5 w-3.5" /> Confirmar Assinatura
            </Button>
          </div>
        </div>
      </div>
    </div>
  )

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body)
  }

  return modalContent
}
