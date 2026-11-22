import pb from '@/lib/pocketbase/client'
import { shareCorporateDocByEmail } from '@/services/driveCorporateDocsService'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AlertCircle, Mail, MessageCircle, Send } from 'lucide-react'
import { useState } from 'react'

export interface CompartilharDoc {
  titulo: string
  link: string
}

interface CompartilharDocumentosDialogProps {
  doc: CompartilharDoc | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Chamado após confirmação de envio real do e-mail (para toast na tela). */
  onEnviado?: (destinatario: string) => void
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Link pronto do WhatsApp (sem integração): wa.me com mensagem preenchida. */
export function montarLinkWhatsApp(doc: CompartilharDoc): string {
  const mensagem = `Documento: ${doc.titulo}\n${doc.link}`
  return `https://wa.me/?text=${encodeURIComponent(mensagem)}`
}

/**
 * Diálogo "Compartilhar" de um Documento Corporativo.
 *  - WhatsApp: abre wa.me com mensagem pronta (nome do documento + link do Drive).
 *  - E-mail: envio REAL pelo sistema via rota backend /backend/v1/corporate/share-email
 *    (SMTP Google Workspace já configurado). Erro de envio aparece neste modal.
 */
export default function CompartilharDocumentosDialog({
  doc,
  open,
  onOpenChange,
  onEnviado,
}: CompartilharDocumentosDialogProps) {
  const [modo, setModo] = useState<'escolha' | 'email'>('escolha')
  const [destinatario, setDestinatario] = useState('')
  const [mensagem, setMensagem] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erroEnvio, setErroEnvio] = useState('')

  const docTitulo = doc?.titulo ?? ''
  const docLink = doc?.link ?? ''

  const resetEFechar = () => {
    setModo('escolha')
    setDestinatario('')
    setMensagem('')
    setEnviando(false)
    setErroEnvio('')
    onOpenChange(false)
  }

  const abrirWhatsApp = () => {
    if (!doc) return
    window.open(montarLinkWhatsApp(doc), '_blank', 'noopener,noreferrer')
    resetEFechar()
  }

  const enviarEmail = async () => {
    const email = destinatario.trim()
    if (!EMAIL_RE.test(email)) {
      setErroEnvio('Informe um e-mail de destinatário válido.')
      return
    }
    setEnviando(true)
    setErroEnvio('')
    try {
      const res = await shareCorporateDocByEmail({
        titulo: docTitulo,
        link: docLink,
        destinatario: email,
        assunto: `Documento: ${docTitulo}`,
        mensagem: mensagem.trim(),
      })
      if (!res.ok || !res.sent) {
        setErroEnvio(res.error || 'Falha no envio do e-mail pelo servidor.')
        return
      }
      const okDest = res.destinatario || email
      resetEFechar()
      onEnviado?.(okDest)
    } catch (err: unknown) {
      setErroEnvio((err as Error)?.message || 'Falha ao enviar o e-mail pelo servidor.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) resetEFechar()
        else onOpenChange(true)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Compartilhar documento</DialogTitle>
          <DialogDescription className="text-xs break-words line-clamp-2">
            {docTitulo}
          </DialogDescription>
        </DialogHeader>

        {modo === 'escolha' ? (
          <div className="grid gap-2 py-1">
            <Button
              type="button"
              variant="outline"
              onClick={abrirWhatsApp}
              className="h-11 justify-start gap-2.5 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="text-sm">Enviar por WhatsApp</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setModo('email')}
              className="h-11 justify-start gap-2.5 border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold"
            >
              <Mail className="h-4 w-4" />
              <span className="text-sm">Enviar por e-mail</span>
            </Button>
            <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
              No WhatsApp, a mensagem com o nome do documento e o link do Drive é aberta pronta —
              você escolhe o contato lá. No e-mail, o envio é feito pelo sistema (SMTP corporativo).
            </p>
          </div>
        ) : (
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="share-doc-destinatario" className="text-xs font-bold text-slate-700">
                Para
              </Label>
              <Input
                id="share-doc-destinatario"
                type="email"
                value={destinatario}
                onChange={(e) => setDestinatario(e.target.value)}
                placeholder="destinatario@empresa.com.br"
                className="h-9 text-sm"
                disabled={enviando}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="share-doc-mensagem" className="text-xs font-bold text-slate-700">
                Mensagem (opcional)
              </Label>
              <Textarea
                id="share-doc-mensagem"
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                placeholder="Escreva aqui um recado para acompanhar o documento..."
                className="min-h-[64px] text-sm"
                disabled={enviando}
              />
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 space-y-0.5">
              <p className="font-semibold text-slate-700">Assunto: Documento: {docTitulo}</p>
              <p className="break-all line-clamp-2">Link: {docLink}</p>
            </div>

            {erroEnvio && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                <p className="text-xs text-rose-700 leading-relaxed">{erroEnvio}</p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          {modo === 'email' ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setModo('escolha')
                  setErroEnvio('')
                }}
                disabled={enviando}
                className="h-9 text-xs"
              >
                Voltar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={enviarEmail}
                disabled={enviando || !destinatario.trim()}
                className="h-9 text-xs font-bold bg-sky-700 hover:bg-sky-800 text-white"
              >
                {enviando ? (
                  <>
                    <Send className="h-3.5 w-3.5 mr-1.5 animate-pulse" /> Enviando...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 mr-1.5" /> Enviar
                  </>
                )}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetEFechar}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
