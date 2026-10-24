import React, { useState, useEffect } from 'react'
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
  Share2,
  FileDown,
  Phone,
  Copy,
  Check,
  Printer,
  FileCheck,
  AlertCircle,
  MessageSquare,
  DollarSign,
} from 'lucide-react'
import { CustomerModel, ServiceOrderModel } from '@/types/erp'
import { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'
import { formatCurrency, formatDate } from '@/lib/formatters'
import {
  generateServiceOrderPdfBlob,
  downloadServiceOrderPdf,
} from '@/services/serviceOrderPdfExport'

export interface ServiceOrderWhatsAppDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: ServiceOrderModel
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
  onPrintPdf?: () => void
}

export function ServiceOrderWhatsAppDialog({
  open,
  onOpenChange,
  order,
  client,
  items = [],
  onPrintPdf,
}: ServiceOrderWhatsAppDialogProps) {
  const clientPhone = client?.telefone || ''
  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const orderNum = order.numero || 'OS'

  // Toggle de valores dos itens e totais: padrão FALSE (sugerido nas especificações)
  const [showPrices, setShowPrices] = useState(false)
  const [recipientPhone, setRecipientPhone] = useState(clientPhone)
  const [message, setMessage] = useState('')
  const [copiedMessage, setCopiedMessage] = useState(false)
  const [isProcessingShare, setIsProcessingShare] = useState(false)
  const [showFallbackNotice, setShowFallbackNotice] = useState(false)

  const cleanPhone = (phone: string) => {
    const digits = phone.replace(/\D/g, '')
    if (!digits) return ''
    if (digits.length === 10 || digits.length === 11) {
      return `55${digits}`
    }
    return digits
  }

  // Gera o texto estruturado da mensagem de WhatsApp conforme o toggle de valores
  useEffect(() => {
    if (open) {
      setRecipientPhone(clientPhone)
      setShowFallbackNotice(false)

      const dataAberturaStr = order.data_abertura ? formatDate(order.data_abertura) : '-'
      const statusStr = order.status || 'Aberta'
      const statusConclusao = order.status_conclusao ? ` (${order.status_conclusao})` : ''
      const servicoDesc = order.descricao ? `\n\n*Serviço:* ${order.descricao}` : ''

      let valoresTexto = ''
      if (showPrices && typeof order.valor_total === 'number' && order.valor_total > 0) {
        valoresTexto = `\n\n*Valor Total:* ${formatCurrency(order.valor_total)}`
      }

      const msg =
        `Olá, ${clientName}!\n\n` +
        `Segue o registro da *Ordem de Serviço ${orderNum}* da *RD Engenharia & Segurança*.\n\n` +
        `*Data:* ${dataAberturaStr}\n` +
        `*Status:* ${statusStr}${statusConclusao}` +
        `${servicoDesc}` +
        `${valoresTexto}\n\n` +
        `O documento formal timbrado em PDF segue anexado. Ficamos à total disposição para qualquer dúvida!`

      setMessage(msg)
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
    clientPhone,
    clientName,
    showPrices,
  ])

  const handleCopyMessage = () => {
    navigator.clipboard?.writeText(message).then(() => {
      setCopiedMessage(true)
      setTimeout(() => setCopiedMessage(false), 2000)
    })
  }

  const buildPdfFile = async (): Promise<File> => {
    const blob = await generateServiceOrderPdfBlob(order, {
      client,
      items,
      showPrices,
    })
    const safeNum = orderNum.replace(/[^a-zA-Z0-9_-]/g, '_')
    const tagValores = showPrices ? '_ComValores' : '_SemValores'
    const fileName = `OS_RD_${safeNum}${tagValores}.pdf`
    return new File([blob], fileName, { type: 'application/pdf' })
  }

  const triggerPdfDownload = (file: File) => {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }, 1200)
  }

  const openWhatsAppUrl = () => {
    const phoneClean = cleanPhone(recipientPhone)
    const encodedMsg = encodeURIComponent(message)
    const waUrl = phoneClean
      ? `https://wa.me/${phoneClean}?text=${encodedMsg}`
      : `https://wa.me/?text=${encodedMsg}`
    window.open(waUrl, '_blank', 'noopener,noreferrer')
  }

  const handleShareWhatsApp = async () => {
    setIsProcessingShare(true)
    setShowFallbackNotice(false)

    try {
      const pdfFile = await buildPdfFile()

      // Suporte nativo a compartilhamento de arquivos via Web Share API
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] })

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: `Ordem de Serviço ${orderNum}`,
            text: message,
          })
          setIsProcessingShare(false)
          return
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            setIsProcessingShare(false)
            return
          }
          console.warn('Fallback Web Share acionado:', shareErr)
        }
      }

      // Fallback padrão (Desktop ou sem suporte a arquivos):
      // 1. Download automático do PDF oficial da OS
      triggerPdfDownload(pdfFile)
      // 2. Abre o wa.me com a mensagem formatada
      openWhatsAppUrl()
      // 3. Exibe aviso de orientação ao usuário
      setShowFallbackNotice(true)
    } catch (err: any) {
      console.error('Erro ao compartilhar OS via WhatsApp:', err)
      openWhatsAppUrl()
      setShowFallbackNotice(true)
    } finally {
      setIsProcessingShare(false)
    }
  }

  const handleDownloadOnlyPdf = async () => {
    setIsProcessingShare(true)
    try {
      await downloadServiceOrderPdf(order, {
        client,
        items,
        showPrices,
      })
    } catch (err) {
      console.error('Falha ao baixar PDF da OS:', err)
    } finally {
      setIsProcessingShare(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-5 sm:p-6 w-[94vw] sm:w-full rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="text-left space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Compartilhar Ordem de Serviço por WhatsApp
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Envie o relatório técnico e PDF oficial da OS diretamente ao cliente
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
              {order.descricao || 'Atendimento técnico'}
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
              htmlFor="os-toggle-prices"
              className="text-xs font-bold text-amber-950 flex items-center gap-1.5 cursor-pointer"
            >
              <DollarSign className="h-4 w-4 text-amber-700" />
              Mostrar valores dos itens utilizados no atendimento
            </Label>
            <p className="text-[11px] text-amber-800 leading-tight">
              {showPrices
                ? 'Ativo: o PDF e a mensagem incluem os preços unitários, subtotais e valor total da OS.'
                : 'Desativado: o PDF e o texto exibem apenas as quantidades e descrições dos serviços/peças, sem valores monetários.'}
            </p>
          </div>
          <Switch
            id="os-toggle-prices"
            checked={showPrices}
            onCheckedChange={setShowPrices}
            className="data-[state=checked]:bg-teal-700"
          />
        </div>

        <div className="space-y-3.5 text-xs">
          {/* Telefone do Destinatário */}
          <div>
            <Label
              htmlFor="os-wa-phone"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1"
            >
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              Número do Destinatário (WhatsApp)
            </Label>
            <Input
              id="os-wa-phone"
              type="text"
              placeholder="(11) 99999-9999"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              className="text-base sm:text-xs h-11 sm:h-9 font-mono"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {recipientPhone
                ? `Formatado internacional: +${cleanPhone(recipientPhone) || '...'}`
                : 'Deixe em branco para escolher o contato direto no WhatsApp'}
            </p>
          </div>

          {/* Mensagem WhatsApp */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label
                htmlFor="os-wa-message"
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
              id="os-wa-message"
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
                <span className="font-semibold">PDF Oficial da Ordem de Serviço</span>
                <p className="text-[10px] text-blue-700">
                  {showPrices
                    ? 'Versão com valores financeiros'
                    : 'Versão sem valores (apenas atendimento)'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isProcessingShare}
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

          {/* Fallback Desktop */}
          {showFallbackNotice && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 animate-fade-in-up">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <span>PDF baixado e WhatsApp aberto!</span>
                  <Badge
                    variant="outline"
                    className="text-[9px] px-1 py-0 border-amber-400 bg-amber-100 text-amber-900"
                  >
                    Próximo passo
                  </Badge>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  O arquivo PDF da Ordem de Serviço foi salvo na sua pasta de Downloads. No WhatsApp
                  aberto, <strong>clique no ícone de clipe 📎 e anexe o PDF baixado</strong> junto
                  com a mensagem pronta.
                </p>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={isProcessingShare}
            onClick={handleShareWhatsApp}
            className="w-full sm:flex-1 text-xs min-h-[44px] sm:min-h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
          >
            {isProcessingShare ? (
              <>
                <FileCheck className="h-3.5 w-3.5 mr-1.5 animate-pulse" />
                Gerando PDF &amp; Abrindo WhatsApp...
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 mr-1.5" />
                Compartilhar no WhatsApp com PDF Anexado
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ServiceOrderWhatsAppDialog
