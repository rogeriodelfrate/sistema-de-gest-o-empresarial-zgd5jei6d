import React, { useState, useRef, useEffect } from 'react'
import {
  FileText,
  FileCheck2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Eye,
  PenTool,
  RotateCcw,
  Check,
  Download,
  AlertTriangle,
  BookOpen,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import { formatDate } from '@/lib/formatters'
import {
  listPendingAssignmentsForEmployee,
  acknowledgeAssignmentWithSignature,
  getRhDocumentFileUrl,
  getAssignmentFileUrl,
  RhDocumentAssignmentModel,
} from '@/services/rhDocumentsService'

interface EmployeeContractsReaderProps {
  employeeId: string
  employeeName: string
  onAcknowledged?: () => void
}

export function EmployeeContractsReader({
  employeeId,
  employeeName,
  onAcknowledged,
}: EmployeeContractsReaderProps) {
  const { toast } = useToast()
  const [assignments, setAssignments] = useState<RhDocumentAssignmentModel[]>([])
  const [loading, setLoading] = useState(true)

  // Leitor modal fullscreen
  const [activeAssignment, setActiveAssignment] = useState<RhDocumentAssignmentModel | null>(null)
  const [scrollProgress, setScrollProgress] = useState<number>(0)
  const [hasScrolledToEnd, setHasScrolledToEnd] = useState<boolean>(false)

  // Assinatura digital no canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasSignature, setHasSignature] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const contentScrollRef = useRef<HTMLDivElement | null>(null)

  const loadAssignments = async () => {
    if (!employeeId) return
    try {
      setLoading(true)
      const list = await listPendingAssignmentsForEmployee(employeeId)
      setAssignments(list)
    } catch (err) {
      console.warn('Erro ao carregar designações do colaborador:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAssignments()
  }, [employeeId])

  const openReader = (asg: RhDocumentAssignmentModel) => {
    setActiveAssignment(asg)
    setScrollProgress(0)
    setHasScrolledToEnd(false)
    setHasSignature(false)
    // Limpar canvas
    setTimeout(() => {
      clearCanvas()
    }, 100)
  }

  const closeReader = () => {
    setActiveAssignment(null)
    setScrollProgress(0)
    setHasScrolledToEnd(false)
    setHasSignature(false)
  }

  // Monitoramento de rolagem do leitor
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget
    const { scrollTop, scrollHeight, clientHeight } = target
    const totalScroll = scrollHeight - clientHeight
    if (totalScroll <= 0) {
      setScrollProgress(100)
      setHasScrolledToEnd(true)
      return
    }
    const currentProgress = Math.min(100, Math.round((scrollTop / totalScroll) * 100))
    setScrollProgress(currentProgress)

    // Considera 100% de leitura ao atingir >= 96%
    if (currentProgress >= 96) {
      setHasScrolledToEnd(true)
    }
  }

  // Verificação inicial caso o texto seja curto e não necessite rolagem
  useEffect(() => {
    if (activeAssignment && contentScrollRef.current) {
      const el = contentScrollRef.current
      if (el.scrollHeight <= el.clientHeight + 10) {
        setScrollProgress(100)
        setHasScrolledToEnd(true)
      }
    }
  }, [activeAssignment])

  // Canvas Handlers
  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    setIsDrawing(true)
    const rect = canvas.getBoundingClientRect()
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top

    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0f172a'
  }

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top

    ctx.lineTo(x, y)
    ctx.stroke()
    setHasSignature(true)
  }

  const stopDrawing = () => {
    setIsDrawing(false)
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasSignature(false)
  }

  const handleConfirmAcceptance = async () => {
    if (!activeAssignment) return
    if (!hasScrolledToEnd) {
      toast({
        title: 'Leitura obrigatória',
        description: 'Role até o final do documento para habilitar o aceite.',
        variant: 'destructive',
      })
      return
    }

    const canvas = canvasRef.current
    if (!canvas || !hasSignature) {
      toast({
        title: 'Assinatura obrigatória',
        description: 'Faça sua assinatura de próprio punho no quadro indicado.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSubmitting(true)
      const dataUrl = canvas.toDataURL('image/png')
      const docVersao = activeAssignment.expand?.documento?.versao || '1.0'

      await acknowledgeAssignmentWithSignature(activeAssignment.id, dataUrl, docVersao)

      toast({
        title: 'Documento assinado com sucesso!',
        description: `Seu termo de aceite e assinatura digital foram arquivados com chave criptográfica.`,
      })

      closeReader()
      await loadAssignments()
      onAcknowledged?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao salvar aceite'
      toast({ title: 'Erro ao registrar assinatura', description: msg, variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  const pendentes = assignments.filter((a) => a.status === 'pendente')
  const aceitos = assignments.filter((a) => a.status !== 'pendente')

  return (
    <div className="space-y-4">
      {/* BANNER / ALERTA DE NOVO DOCUMENTO PENDENTE */}
      {pendentes.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/10 border-2 border-amber-500 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500 text-white rounded-lg shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-amber-950">
                Você possui {pendentes.length} documento(s) com leitura e aceite obrigatórios!
              </h4>
              <p className="text-xs text-amber-900 mt-0.5">
                Por favor, realize a leitura completa do documento e registre sua assinatura
                eletrônica.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => openReader(pendentes[0])}
            className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-9 shrink-0"
          >
            <BookOpen className="h-4 w-4 mr-1.5" /> Ler Documento Agora
          </Button>
        </div>
      )}

      {/* LISTAGEM DE DOCUMENTOS */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
          <span>Seus Contratos &amp; Manuais ({assignments.length})</span>
          <span className="text-[11px] font-normal text-slate-500">
            {aceitos.length} assinado(s) / {pendentes.length} pendente(s)
          </span>
        </h4>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
            Carregando seus documentos...
          </div>
        ) : assignments.length === 0 ? (
          <Card className="border-slate-200">
            <CardContent className="p-8 text-center text-xs text-slate-500">
              <FileCheck2 className="h-8 w-8 mx-auto text-slate-300 mb-2" />
              <p className="font-semibold text-slate-800">Tudo em dia!</p>
              <p className="text-slate-400 mt-0.5">
                Não há contratos, manuais ou termos direcionados para a sua conta no momento.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {assignments.map((asg) => {
              const doc = asg.expand?.documento
              const isPendente = asg.status === 'pendente'
              const fileUrl = doc ? getRhDocumentFileUrl(doc) : null
              const compFisicoUrl = getAssignmentFileUrl(asg)

              return (
                <div
                  key={asg.id}
                  className={`p-4 rounded-xl border transition-all space-y-3 flex flex-col justify-between ${
                    isPendente
                      ? 'bg-amber-50/60 border-amber-300 shadow-sm'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-semibold uppercase ${
                          doc?.tipo === 'contrato'
                            ? 'bg-blue-50 text-blue-900 border-blue-200'
                            : doc?.tipo === 'manual'
                              ? 'bg-purple-50 text-purple-900 border-purple-200'
                              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        }`}
                      >
                        {doc?.tipo || 'Documento'}
                      </Badge>
                      {isPendente ? (
                        <Badge className="bg-amber-500 text-white text-[10px] font-bold animate-pulse">
                          Aguardando Leitura
                        </Badge>
                      ) : asg.status === 'fisico_digitalizado' ? (
                        <Badge className="bg-blue-100 text-blue-900 border-blue-300 text-[10px] font-semibold">
                          Físico Digitalizado
                        </Badge>
                      ) : (
                        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold">
                          Aceite Concluído
                        </Badge>
                      )}
                    </div>

                    <div>
                      <h5 className="font-bold text-slate-900 text-sm">
                        {doc?.titulo || 'Documento Corporativo'}
                      </h5>
                      <span className="font-mono text-[10px] text-slate-500">
                        Versão: v{asg.versao_aceita || doc?.versao || '1.0'}
                      </span>
                    </div>

                    {asg.observacoes_dp && (
                      <p className="text-xs text-slate-600 bg-white/80 p-2 rounded border border-slate-200">
                        {asg.observacoes_dp}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 space-y-2">
                    <div className="text-[11px] text-slate-500">
                      {isPendente ? (
                        <span>Enviado em {asg.enviado_em ? formatDate(asg.enviado_em) : '—'}</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          Assinado em {asg.aceito_em ? formatDate(asg.aceito_em) : '—'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {isPendente ? (
                        <Button
                          size="sm"
                          onClick={() => openReader(asg)}
                          className="w-full bg-blue-900 hover:bg-blue-950 text-white font-bold text-xs h-8"
                        >
                          <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                          Abrir Leitor &amp; Assinar
                        </Button>
                      ) : (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openReader(asg)}
                            className="flex-1 text-xs h-8"
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            Visualizar
                          </Button>
                          {(fileUrl || compFisicoUrl) && (
                            <Button
                              variant="outline"
                              size="sm"
                              asChild
                              className="h-8 px-2.5 text-xs text-blue-900 border-blue-200 hover:bg-blue-50"
                            >
                              <a
                                href={compFisicoUrl || fileUrl!}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink className="h-3.5 w-3.5 mr-1" />
                                Arquivo
                              </a>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* LEITOR EM MODAL FULLSCREEN COM BARRA DE ROLAGEM E CANVAS */}
      <Dialog open={Boolean(activeAssignment)} onOpenChange={(open) => !open && closeReader()}>
        <DialogContent className="max-w-4xl w-[96vw] h-[92vh] max-h-[92vh] flex flex-col p-0 overflow-hidden rounded-2xl">
          {/* Topbar com progresso */}
          <div className="bg-slate-900 text-white p-4 shrink-0 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                  <FileText className="h-5 w-5 text-blue-400" />
                  {activeAssignment?.expand?.documento?.titulo || 'Leitura de Documento'}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300">
                  {employeeName} — Versão v{activeAssignment?.expand?.documento?.versao || '1.0'}
                </DialogDescription>
              </div>

              <div className="text-right shrink-0">
                <span className="text-xs font-mono font-bold text-blue-300">
                  {scrollProgress}% lido
                </span>
                {hasScrolledToEnd && (
                  <Badge className="ml-2 bg-emerald-500 text-white text-[10px] font-bold">
                    100% Leitura Concluída
                  </Badge>
                )}
              </div>
            </div>

            {/* Barra de Progresso por Rolagem */}
            <div className="space-y-1">
              <Progress value={scrollProgress} className="h-2 bg-slate-800" />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Início do documento</span>
                <span>
                  {hasScrolledToEnd ? 'Leitura validada ✓' : 'Role até o final para assinar'}
                </span>
              </div>
            </div>
          </div>

          {/* Área de Leitura com Scroll */}
          <div
            ref={contentScrollRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto p-6 bg-slate-50 space-y-6 text-sm text-slate-800 leading-relaxed font-serif"
          >
            {/* Se houver arquivo anexo em PDF/Imagem, exibe preview ou link */}
            {activeAssignment?.expand?.documento?.arquivo && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between text-xs font-sans">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-blue-800" />
                  <div>
                    <span className="font-bold text-blue-950">Documento Oficial em Anexo</span>
                    <p className="text-[11px] text-blue-800">
                      Você pode abrir o PDF original em nova aba para visualização integral.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  asChild
                  className="h-8 text-xs border-blue-300 text-blue-900 hover:bg-blue-100"
                >
                  <a
                    href={getRhDocumentFileUrl(activeAssignment.expand.documento)!}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 mr-1" /> Abrir PDF
                  </a>
                </Button>
              </div>
            )}

            {/* Texto integral do documento */}
            <div className="p-6 bg-white rounded-xl border border-slate-200 shadow-2xs whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-800 space-y-4">
              {activeAssignment?.expand?.documento?.conteudo ? (
                activeAssignment.expand.documento.conteudo
              ) : (
                <div className="text-center py-12 text-slate-400 font-sans text-xs">
                  <FileText className="h-10 w-10 mx-auto text-slate-300 mb-2" />
                  <p className="font-bold text-slate-700">Documento Anexado via Arquivo</p>
                  <p className="mt-1">
                    Por favor, utilize o botão acima para abrir e consultar o PDF oficial deste
                    documento.
                  </p>
                </div>
              )}
            </div>

            {/* Marcador de Final do Documento */}
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-1 font-sans">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 mx-auto" />
              <p className="font-bold text-xs text-emerald-950">Fim do Documento</p>
              <p className="text-[11px] text-emerald-800">
                Você percorreu todo o conteúdo. Preencha sua assinatura no quadro abaixo para
                registrar o aceite digital.
              </p>
            </div>

            {/* SEÇÃO DE ASSINATURA ELETRÔNICA (Canvas) */}
            {activeAssignment?.status === 'pendente' && (
              <div className="p-4 bg-white rounded-xl border border-slate-300 space-y-3 font-sans">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-blue-900" />
                    <span className="font-bold text-xs text-slate-900">
                      Assinatura de Próprio Punho *
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearCanvas}
                    className="h-7 text-[11px] text-slate-500 hover:text-rose-600"
                  >
                    <RotateCcw className="h-3 w-3 mr-1" /> Limpar Assinatura
                  </Button>
                </div>

                <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/50 p-2 flex justify-center">
                  <canvas
                    ref={canvasRef}
                    width={480}
                    height={160}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                    className="bg-white rounded-lg border border-slate-200 shadow-2xs touch-none cursor-crosshair w-full max-w-[480px] h-[160px]"
                  />
                </div>

                <p className="text-[11px] text-slate-500 text-center">
                  Assine com o dedo no celular ou com o mouse. Ao clicar em confirmar, será gerado
                  hash criptográfico SHA-256 de validação jurídica.
                </p>
              </div>
            )}
          </div>

          {/* Footer fixo */}
          <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeReader}
              className="text-xs h-9"
            >
              Fechar Leitor
            </Button>

            {activeAssignment?.status === 'pendente' ? (
              <div className="flex items-center gap-2">
                {!hasScrolledToEnd && (
                  <span className="text-[11px] text-amber-700 font-medium hidden sm:inline">
                    ⚠️ Role até o final para habilitar o botão
                  </span>
                )}
                <Button
                  type="button"
                  disabled={!hasScrolledToEnd || !hasSignature || submitting}
                  onClick={handleConfirmAcceptance}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9"
                >
                  {submitting ? (
                    'Gravando Assinatura...'
                  ) : (
                    <>
                      <Check className="h-4 w-4 mr-1.5" />
                      Assinar e Confirmar Aceite
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-xs font-semibold">
                ✓ Documento já assinado
              </Badge>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
