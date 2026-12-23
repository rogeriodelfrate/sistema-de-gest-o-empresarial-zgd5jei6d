import React, { useState, useEffect, useCallback } from 'react'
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
import { Switch } from '@/components/ui/switch'
import {
  Mail,
  Send,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileDown,
  Printer,
  DollarSign,
  ShieldCheck,
} from 'lucide-react'
import { CustomerModel, ServiceOrderModel } from '@/types/erp'
import { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'
import { ConnectorButton } from '@/components/skip/ConnectorButton'
import { ConnectPopupBlockedError } from '@/lib/skipConnectors'
import {
  GMAIL_CONNECT_HELP,
  buildEmailDraft,
  getGmailConnectionState,
  sendServiceOrderEmail,
} from '@/services/serviceOrderEmail'
import { downloadServiceOrderPdf } from '@/services/serviceOrderPdfExport'

export interface ServiceOrderEmailDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: ServiceOrderModel
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
  onPrintPdf?: () => void
}

export function ServiceOrderEmailDialog({
  open,
  onOpenChange,
  order,
  client,
  items = [],
  onPrintPdf,
}: ServiceOrderEmailDialogProps) {
  const clientEmail = client?.email || ''
  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const orderNum = order.numero || 'OS'

  const { toast } = useToast()

  // Toggle de valores dos itens e totais: padrão FALSE
  const [showPrices, setShowPrices] = useState(false)
  const [gmailState, setGmailState] = useState<string | null>(null)
  const [recipientEmail, setRecipientEmail] = useState(clientEmail)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const refreshGmailState = useCallback(async () => {
    try {
      const state = await getGmailConnectionState()
      setGmailState(state?.status ?? null)
    } catch {
      setGmailState(null)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setRecipientEmail(clientEmail)
      setErrorMessage(null)
      setSuccessMessage(null)
      refreshGmailState()

      setSubject(`Ordem de Serviço ${orderNum} - RD Engenharia e Segurança`)

      const dataAberturaStr = order.data_abertura ? formatDate(order.data_abertura) : '-'
      const statusStr = order.status || 'Aberta'
      const statusConclusao = order.status_conclusao ? ` (${order.status_conclusao})` : ''
      const servicoDesc = order.descricao ? `\nServiço realizado: ${order.descricao}` : ''

      let valoresTexto = ''
      if (showPrices && typeof order.valor_total === 'number' && order.valor_total > 0) {
        valoresTexto = `\nValor total dos serviços/materiais: ${formatCurrency(order.valor_total)}`
      }

      const defaultMsg =
        `Prezado(a) ${clientName},\n\n` +
        `Encaminhamos em anexo os registros da Ordem de Serviço ${orderNum}.\n\n` +
        `Data de Abertura: ${dataAberturaStr}\n` +
        `Status: ${statusStr}${statusConclusao}` +
        `${servicoDesc}` +
        `${valoresTexto}\n\n` +
        `Qualquer dúvida, estamos à inteira disposição.`

      setMessage(defaultMsg)
    }
  }, [
    open,
    order.id,
    order.numero,
    order.status,
    order.status_conclusao,
    order.descricao,
    order.valor_total,
    order.data_abertura,
    clientEmail,
    clientName,
    showPrices,
    refreshGmailState,
  ])

  const gmailConectado = gmailState === 'connected'

  const handleSendEmail = async () => {
    if (!recipientEmail || !recipientEmail.trim()) {
      setErrorMessage('Informe o e-mail do destinatário.')
      return
    }

    setIsSending(true)
    setErrorMessage(null)
    setSuccessMessage(null)

    try {
      await sendServiceOrderEmail({
        order,
        to: recipientEmail.trim(),
        subject: subject.trim(),
        body: message.trim(),
        showPrices,
        client,
        items,
      })
      setSuccessMessage(`E-mail com o PDF da OS ${orderNum} enviado para ${recipientEmail}!`)
      toast({
        title: 'E-mail enviado com sucesso!',
        description: `Ordem de Serviço ${orderNum} enviada para ${recipientEmail}.`,
      })
    } catch (err) {
      console.error('Erro ao enviar e-mail da OS:', err)
      setErrorMessage(err instanceof Error ? err.message : 'Falha ao enviar o e-mail.')
    } finally {
      setIsSending(false)
    }
  }

  const handleDownloadOnlyPdf = async () => {
    try {
      await downloadServiceOrderPdf(order, {
        client,
        items,
        showPrices,
      })
    } catch (err) {
      console.error('Falha ao baixar PDF:', err)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-5 sm:p-6 w-[94vw] sm:w-full rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="text-left space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 border border-teal-200">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Enviar Ordem de Serviço por E-mail
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                PDF anexado, enviado pelo seu próprio Gmail
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Resumo da OS */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
          <div>
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <span className="font-mono text-teal-900 font-bold">{orderNum}</span>
              <span className="text-slate-400">·</span>
              <span className="truncate max-w-[170px]">{clientName}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {order.descricao || 'Atendimento técnico em campo'}
            </div>
          </div>
          <Badge
            className={`text-[10px] px-2 py-0.5 font-semibold ${
              order.status === 'Concluida'
                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                : 'bg-teal-100 text-teal-900 border-teal-300'
            }`}
          >
            {order.status || 'Aberta'}
          </Badge>
        </div>

        {/* Toggle de valores dos itens e totais */}
        <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <Label
              htmlFor="os-email-toggle-prices"
              className="text-xs font-bold text-amber-950 flex items-center gap-1.5 cursor-pointer"
            >
              <DollarSign className="h-4 w-4 text-amber-700" />
              Mostrar valores dos itens utilizados no atendimento
            </Label>
            <p className="text-[11px] text-amber-800 leading-tight">
              {showPrices
                ? 'Ativo: o e-mail e o documento incluem preços dos itens e o valor total.'
                : 'Desativado: o e-mail e o PDF omitem preços, enviando apenas o relatório de atendimento.'}
            </p>
          </div>
          <Switch
            id="os-email-toggle-prices"
            checked={showPrices}
            onCheckedChange={setShowPrices}
            className="data-[state=checked]:bg-teal-700"
          />
        </div>

        {/* Conexão Gmail (users' own): no 1º uso, explica e oferece o botão de conectar */}
        <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-blue-950 leading-tight">
                {GMAIL_CONNECT_HELP}
              </p>
              <p className="text-[11px] text-blue-700 leading-tight">
                {gmailConectado
                  ? 'Gmail conectado ✓ — o envio usará a sua conta.'
                  : 'Conecte agora para habilitar o envio (leva menos de 1 minuto).'}
              </p>
            </div>
          </div>
          {!gmailConectado && (
            <ConnectorButton
              toolkit="gmail"
              onConnected={() => {
                void refreshGmailState()
              }}
              onPopupBlocked={(err: ConnectPopupBlockedError) => {
                setErrorMessage(
                  'O navegador bloqueou a janela de conexão. Toque no link para conectar: ' +
                    err.url,
                )
              }}
            />
          )}
        </div>

        {/* Mensagens de Sucesso / Erro */}
        {successMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-lg flex items-start gap-2.5 text-xs text-emerald-900 animate-fade-in-up">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold block">Envio Concluído!</span>
              <p className="text-[11px] text-emerald-800 leading-relaxed">{successMessage}</p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg flex items-start gap-2.5 text-xs text-rose-900 animate-fade-in-up">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold block">Falha no envio</span>
              <p className="text-[11px] text-rose-800 leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}

        <div className="space-y-3.5 text-xs">
          {/* E-mail do Destinatário */}
          <div>
            <Label
              htmlFor="os-email-dest"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1"
            >
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              E-mail do Destinatário
            </Label>
            <Input
              id="os-email-dest"
              type="email"
              placeholder="cliente@empresa.com.br"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              className="text-base sm:text-xs h-11 sm:h-9"
            />
          </div>

          {/* Assunto do E-mail */}
          <div>
            <Label
              htmlFor="os-email-subject"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1"
            >
              Assunto
            </Label>
            <Input
              id="os-email-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="text-base sm:text-xs h-11 sm:h-9"
            />
          </div>

          {/* Mensagem do E-mail */}
          <div>
            <Label
              htmlFor="os-email-message"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1"
            >
              Corpo da Mensagem
            </Label>
            <Textarea
              id="os-email-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="text-base sm:text-xs resize-none"
            />
          </div>

          {/* Atalho de PDF da OS */}
          <div className="p-2.5 bg-blue-50/70 border border-blue-200/90 rounded-lg flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileDown className="h-4 w-4 text-blue-700 shrink-0" />
              <div className="text-[11px] text-blue-900 leading-tight">
                <span className="font-semibold">PDF Oficial da OS</span>
                <p className="text-[10px] text-blue-700">
                  {showPrices ? 'Com valores financeiros' : 'Apenas relatório de atendimento'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadOnlyPdf}
                className="h-8 text-xs bg-white border-blue-300 text-blue-900 hover:bg-blue-50 shrink-0"
                title="Baixar PDF no dispositivo"
              >
                <FileDown className="h-3 w-3 mr-1 text-blue-700" />
                Baixar PDF
              </Button>
              {onPrintPdf && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onPrintPdf}
                  className="h-8 text-xs bg-white border-blue-300 text-blue-900 hover:bg-blue-50 shrink-0"
                  title="Abrir prévia timbrada de impressão"
                >
                  <Printer className="h-3 w-3 mr-1" />
                  Imprimir
                </Button>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={isSending || !gmailConectado}
            onClick={handleSendEmail}
            className="w-full sm:flex-1 text-xs min-h-[44px] sm:min-h-9 bg-teal-700 hover:bg-teal-800 text-white font-semibold shadow-xs"
          >
            {isSending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Enviando pelo seu Gmail...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 mr-1.5" />
                Enviar pelo Gmail
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ServiceOrderEmailDialog
