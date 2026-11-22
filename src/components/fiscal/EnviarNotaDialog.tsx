/**
 * EnviarNotaDialog — envio MANUAL da nota fiscal (PDF anexo, nunca link).
 * E-MAIL: rota backend /backend/v1/fiscal/enviar-nota (SMTP da empresa, PDF anexo).
 * WHATSAPP: cada usuário conecta a PRÓPRIA conta (users' own, ConnectorButton),
 *   e o PDF é enviado como documento pelo WhatsApp dele — NUNCA pela conta do dono.
 */
import { useEffect, useMemo, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ConnectorButton } from '@/components/skip/ConnectorButton'
import { listConnectors } from '@/lib/skipConnectors'
import { enviarNotaFiscal, enviarPdfNotaWhatsapp } from '@/services/fiscalNotaEnvioService'
import { Loader2, Mail, MessageCircle, Send, ShieldCheck } from 'lucide-react'

export interface EnviarNotaDialogInvoice {
  id: string
  numero: string
  clienteNome: string
}

type Canal = 'email' | 'whatsapp'

const WHATSAPP_CONNECTED_TOOLKIT = 'whatsapp'

const digitsOnly = (v: string): string => v.replace(/\D/g, '')

const isValidWhatsappDestino = (v: string): boolean => {
  const d = digitsOnly(v)
  return d.length >= 10 && d.length <= 13
}

/** Normaliza o número para o formato internacional exigido pelo WhatsApp (55 + DDD + número). */
const toWhatsappE164 = (v: string): string => {
  const d = digitsOnly(v)
  if (d.startsWith('55')) return d
  return '55' + d
}

export function EnviarNotaDialog({
  invoice,
  open,
  onOpenChange,
  onEnviado,
}: {
  invoice: EnviarNotaDialogInvoice
  open: boolean
  onOpenChange: (open: boolean) => void
  onEnviado?: () => void
}) {
  const { toast } = useToast()
  const [canal, setCanal] = useState<Canal>('email')
  const [destinatario, setDestinatario] = useState('')
  const [destinoWhats, setDestinoWhats] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [whatsappOk, setWhatsappOk] = useState(false)

  const emailValido = useMemo(
    () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario.trim()),
    [destinatario],
  )

  // Volta da janela de consentimento do WhatsApp: re-checa o status do conector.
  useEffect(() => {
    if (!open) return
    const onFocus = () => void checarWhatsapp()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [open])

  const podeEnviar =
    canal === 'email' ? emailValido : whatsappOk && isValidWhatsappDestino(destinoWhats)

  const enviar = async () => {
    if (!podeEnviar || enviando) return
    setEnviando(true)
    try {
      if (canal === 'email') {
        const res = await enviarNotaFiscal({
          invoiceId: invoice.id,
          canal: 'email',
          destinatario: destinatario.trim(),
        })
        if (!res.valido) throw new Error(res.erro || 'Falha no envio do e-mail')
        toast({
          title: 'Nota enviada por e-mail',
          description: `PDF da nota ${invoice.numero} anexado na mensagem para ${destinatario.trim()}.`,
        })
        onEnviado?.()
        onOpenChange(false)
        return
      }

      // WHATSAPP — conector do PRÓPRIO usuário (users' own): o PDF real vem do
      // backend, é subido e enviado como documento pela conta do usuário logado.
      const wa = await enviarPdfNotaWhatsapp({
        invoiceId: invoice.id,
        numeroFatura: invoice.numero,
        numeroDestino: toWhatsappE164(destinoWhats),
      })
      if (!wa.sucesso) throw new Error(wa.erro || 'Falha no envio por WhatsApp')

      toast({
        title: 'Nota enviada por WhatsApp',
        description: `Documento enviado para ${destinoWhats} pela sua própria conta conectada.`,
      })
      setDestinoWhats('')
      onEnviado?.()
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha no envio'
      toast({ title: 'Erro ao enviar nota', description: msg, variant: 'destructive' })
    } finally {
      setEnviando(false)
    }
  }

  // Status do conector WhatsApp do usuário logado (users' own).
  const checarWhatsapp = async () => {
    try {
      const list = await listConnectors()
      const wa = list.find((c) => c.toolkit === WHATSAPP_CONNECTED_TOOLKIT)
      setWhatsappOk(wa?.status === 'connected')
    } catch {
      setWhatsappOk(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setCanal('email')
          void checarWhatsapp()
        }
        onOpenChange(v)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Send className="h-4 w-4 text-teal-700" /> Enviar Nota {invoice.numero}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {invoice.clienteNome ? `Cliente: ${invoice.clienteNome}. ` : ''}O PDF oficial da nota
            vai ANEXADO — tanto no e-mail quanto no WhatsApp (sem link).
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 py-1">
          <button
            type="button"
            onClick={() => setCanal('email')}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              canal === 'email'
                ? 'border-teal-700 bg-teal-50 text-teal-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Mail className="h-4 w-4" /> E-mail
          </button>
          <button
            type="button"
            onClick={() => {
              setCanal('whatsapp')
              void checarWhatsapp()
            }}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              canal === 'whatsapp'
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </button>
        </div>

        {canal === 'email' && (
          <div className="space-y-1.5">
            <Label htmlFor="destinatario-nota" className="text-xs font-semibold text-slate-700">
              E-mail do destinatário
            </Label>
            <Input
              id="destinatario-nota"
              type="email"
              value={destinatario}
              onChange={(e) => setDestinatario(e.target.value)}
              placeholder="cliente@empresa.com.br"
              className="h-9 text-xs"
              autoFocus
            />
            <p className="text-[11px] text-slate-500">
              Enviado pelo SMTP da empresa (e-mail oficial), com o PDF da nota anexado.
            </p>
          </div>
        )}

        {canal === 'whatsapp' && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
              <div className="flex items-start gap-2 min-w-0">
                <ShieldCheck className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0" />
                <div className="text-[11px] text-emerald-900 leading-relaxed">
                  O envio usa <strong>a SUA PRÓPRIA conta do WhatsApp</strong>, conectada aqui.
                  Conecte-a no botão ao lado (uma única vez por dispositivo).
                </div>
              </div>
              <ConnectorButton toolkit="whatsapp" name="WhatsApp" />
            </div>
            {whatsappOk ? (
              <div className="space-y-1.5">
                <Label htmlFor="destino-whats" className="text-xs font-semibold text-slate-700">
                  Número de destino (com DDD)
                </Label>
                <Input
                  id="destino-whats"
                  value={destinoWhats}
                  onChange={(e) => setDestinoWhats(e.target.value)}
                  placeholder="11 91234-5678"
                  className="h-9 text-xs font-mono"
                />
                <p className="text-[11px] text-slate-500">
                  O PDF sai como documento da sua conta conectada.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
                Conecte seu WhatsApp acima para liberar o envio por este canal.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            onClick={() => void enviar()}
            disabled={!podeEnviar || enviando}
            className="bg-teal-700 hover:bg-teal-800 text-white"
          >
            {enviando ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Enviando…
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Enviar
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
