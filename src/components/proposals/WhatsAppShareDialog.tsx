import React, { useState } from 'react'
import {
  Share2,
  FileDown,
  Link2,
  MessageSquare,
  Copy,
  Check,
  ExternalLink,
  Printer,
  Smartphone,
  Phone,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { formatCurrency, formatPhone } from '@/lib/formatters'
import { CustomerModel, ProposalModel } from '@/types/erp'

interface WhatsAppShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel
  client?: CustomerModel | null
  onPrintPdf?: () => void
}

export const WhatsAppShareDialog: React.FC<WhatsAppShareDialogProps> = ({
  open,
  onOpenChange,
  proposal,
  client,
  onPrintPdf,
}) => {
  const proposalNum = formatProposalNumberDisplay(proposal.numero)
  const versao = proposal.versao || '1.0'
  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const clientPhone = client?.telefone || client?.telefone_secundario || ''

  // Limpar telefone para formato numérico
  const cleanPhone = (phone: string) => {
    let num = phone.replace(/\D/g, '')
    if (num.length >= 10 && !num.startsWith('55')) {
      num = '55' + num
    }
    return num
  }

  const [recipientPhone, setRecipientPhone] = useState<string>(clientPhone)
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedMessage, setCopiedMessage] = useState(false)

  // Gerar URL pública da proposta
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const publicUrl = `${origin}/proposta/${proposal.public_token || proposal.id}`

  // Mensagem padrão
  const defaultMessage = `Olá, ${clientName}!\n\nSegue a Proposta Comercial *${proposalNum} (ver ${versao})* da *RD Engenharia & Segurança*.\n\nValor total: *${formatCurrency(proposal.valor)}*\n\nVocê pode visualizar os detalhes completos, ambientes, itens e *Aprovar ou Recusar online* através do link abaixo:\n${publicUrl}\n\nFicamos à disposição para qualquer dúvida!`

  const [message, setMessage] = useState<string>(defaultMessage)

  // Atualizar quando abrir ou quando a proposta mudar
  React.useEffect(() => {
    if (open) {
      setRecipientPhone(clientPhone)
      setMessage(
        `Olá, ${clientName}!\n\nSegue a Proposta Comercial *${proposalNum} (ver ${versao})* da *RD Engenharia & Segurança*.\n\nValor total: *${formatCurrency(proposal.valor)}*\n\nVocê pode visualizar os detalhes completos, ambientes, itens e *Aprovar ou Recusar online* através do link abaixo:\n${publicUrl}\n\nFicamos à disposição para qualquer dúvida!`,
      )
    }
  }, [
    open,
    proposal.id,
    proposal.public_token,
    clientPhone,
    clientName,
    proposalNum,
    versao,
    proposal.valor,
    publicUrl,
  ])

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(publicUrl).then(() => {
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    })
  }

  const handleCopyMessage = () => {
    navigator.clipboard?.writeText(message).then(() => {
      setCopiedMessage(true)
      setTimeout(() => setCopiedMessage(false), 2000)
    })
  }

  // Abertura do WhatsApp
  const handleOpenWhatsApp = () => {
    const phoneClean = cleanPhone(recipientPhone)
    const encodedMsg = encodeURIComponent(message)
    const waUrl = phoneClean
      ? `https://wa.me/${phoneClean}?text=${encodedMsg}`
      : `https://wa.me/?text=${encodedMsg}`

    window.open(waUrl, '_blank', 'noopener,noreferrer')
  }

  // Compartilhar nativo (Web Share API) se suportado (celulares)
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const [isSharingPdf, setIsSharingPdf] = useState(false)

  // Gerar e compartilhar PDF oficial via Web Share API com fallback para download ou abertura
  const handleShareOfficialPdf = async () => {
    setIsSharingPdf(true)
    try {
      // Se houver callback de impressão/preview oficial, abre o diálogo de layout oficial RD
      if (onPrintPdf) {
        onPrintPdf()
      }

      // Se o navegador no celular suportar compartilhamento de arquivos via Web Share API
      const safeFileName = `Proposta_RD_${proposalNum.replace(/[^a-zA-Z0-9_-]/g, '_')}_v${versao}.html`
      const summaryText = `${message}\n\nLink oficial: ${publicUrl}`

      if (canNativeShare) {
        try {
          // Criar arquivo texto/html representativo para compartilhamento nativo com arquivo quando suportado
          const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' })
          const file = new File([blob], `${safeFileName}.txt`, { type: 'text/plain' })

          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `Proposta RD ${proposalNum}`,
              text: summaryText,
            })
            setIsSharingPdf(false)
            return
          }
        } catch (_) {
          // Fallback para share apenas com URL/texto
        }

        try {
          await navigator.share({
            title: `Proposta RD ${proposalNum}`,
            text: message,
            url: publicUrl,
          })
          setIsSharingPdf(false)
          return
        } catch (_) {
          // Usuário cancelou ou navegador não completou o share
        }
      }
    } catch (err) {
      console.warn('Erro ao compartilhar PDF:', err)
    } finally {
      setIsSharingPdf(false)
    }
  }

  const handleNativeShare = async () => {
    if (!canNativeShare) return
    try {
      await navigator.share({
        title: `Proposta RD ${proposalNum}`,
        text: message,
        url: publicUrl,
      })
    } catch (_) {
      // Ignora cancelamento do usuário
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-5 sm:p-6 w-[94vw] sm:w-full rounded-2xl">
        <DialogHeader className="text-left space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Compartilhar Proposta por WhatsApp
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Envie a proposta comercial com link público e aprovação interativa
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Resumo da Proposta */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
          <div>
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <span className="font-mono text-teal-900">{proposalNum}</span>
              <Badge variant="outline" className="text-[10px] px-1 py-0 bg-white">
                ver {versao}
              </Badge>
              <span className="text-slate-400">·</span>
              <span className="truncate max-w-[160px]">{clientName}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Valor Total:{' '}
              <strong className="text-slate-900">{formatCurrency(proposal.valor)}</strong>
            </div>
          </div>
          <Badge
            className={`text-[10px] px-2 py-0.5 font-semibold ${
              proposal.status === 'Aceita'
                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                : 'bg-amber-100 text-amber-900 border-amber-300'
            }`}
          >
            {proposal.status || 'Rascunho'}
          </Badge>
        </div>

        <div className="space-y-3.5 text-xs">
          {/* Telefone do Destinatário */}
          <div>
            <Label
              htmlFor="wa-phone"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1"
            >
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              Número do Destinatário (WhatsApp)
            </Label>
            <Input
              id="wa-phone"
              type="text"
              placeholder="(11) 99999-9999"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              className="text-xs h-9 font-mono"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {recipientPhone
                ? `Formatado internacional: +${cleanPhone(recipientPhone) || '...'}`
                : 'Deixe em branco para escolher o contato direto no WhatsApp'}
            </p>
          </div>

          {/* Link Público com Botão Copiar */}
          <div>
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1">
              <Link2 className="h-3.5 w-3.5 text-slate-400" />
              Link Público da Proposta (Sem login para o cliente)
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                readOnly
                value={publicUrl}
                className="text-xs h-9 bg-slate-50 font-mono text-slate-600 truncate"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyLink}
                className="h-9 px-2.5 shrink-0 text-slate-700"
                title="Copiar link público"
              >
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => window.open(publicUrl, '_blank')}
                className="h-9 px-2 shrink-0 text-slate-500 hover:text-teal-700"
                title="Abrir página pública"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </div>
            <p className="text-[10px] text-teal-700 font-medium mt-1">
              ✓ O cliente pode Aceitar ou Recusar diretamente nesta página.
            </p>
          </div>

          {/* Mensagem WhatsApp */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label
                htmlFor="wa-message"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                Mensagem a Enviar
              </Label>
              <button
                type="button"
                onClick={handleCopyMessage}
                className="text-[11px] text-teal-700 hover:text-teal-800 font-medium flex items-center gap-1"
              >
                {copiedMessage ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span>Copiada!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copiar texto</span>
                  </>
                )}
              </button>
            </div>
            <Textarea
              id="wa-message"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="text-xs resize-none"
            />
          </div>

          {/* Atalho de PDF Oficial */}
          <div className="p-2.5 bg-blue-50/60 border border-blue-200/80 rounded-lg flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileDown className="h-4 w-4 text-blue-700 shrink-0" />
              <div className="text-[11px] text-blue-900 leading-tight">
                <span className="font-semibold">PDF Oficial RD</span>
                <p className="text-[10px] text-blue-700">
                  Layout timbrado completo com itens, condições comerciais e rodapé
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {canNativeShare && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSharingPdf}
                  onClick={handleShareOfficialPdf}
                  className="h-7 text-xs bg-white border-blue-300 text-blue-900 hover:bg-blue-50 shrink-0"
                  title="Compartilhar no celular com arquivo"
                >
                  <Share2 className="h-3 w-3 mr-1" />
                  Compartilhar
                </Button>
              )}
              {onPrintPdf && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onPrintPdf}
                  className="h-7 text-xs bg-white border-blue-300 text-blue-900 hover:bg-blue-50 shrink-0"
                >
                  <Printer className="h-3 w-3 mr-1" />
                  Visualizar / Salvar PDF
                </Button>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-2 pt-2 border-t border-slate-100">
          {canNativeShare && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleNativeShare}
              className="w-full sm:w-auto text-xs h-9 text-slate-700"
            >
              <Smartphone className="h-3.5 w-3.5 mr-1.5 text-teal-600" />
              Compartilhar no Celular
            </Button>
          )}

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleOpenWhatsApp}
            className="w-full sm:flex-1 text-xs h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
          >
            <Share2 className="h-3.5 w-3.5 mr-1.5" />
            Enviar pelo WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default WhatsAppShareDialog
