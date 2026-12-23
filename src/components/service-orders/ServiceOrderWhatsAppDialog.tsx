// Compartilhar a OS via compartilhamento NATIVO do celular (Web Share API),
// com o PDF oficial anexado. O usuário escolhe o contato no compartilhador
// (WhatsApp, Telegram, e-mail...). Fallback: download do PDF quando o
// navegador não suporta share de arquivos (ex.: desktop).
import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Share2, Loader2, FileDown, MessageCircle, DollarSign } from 'lucide-react'
import { CustomerModel, ServiceOrderModel } from '@/types/erp'
import { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'
import { shareServiceOrderPdf } from '@/services/serviceOrderShare'

export interface ServiceOrderWhatsAppDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: ServiceOrderModel
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
}

export function ServiceOrderWhatsAppDialog({
  open,
  onOpenChange,
  order,
  client,
  items = [],
}: ServiceOrderWhatsAppDialogProps) {
  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const orderNum = order.numero || 'OS'
  const [showPrices, setShowPrices] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState<null | 'downloaded'>(null)

  const handleShare = async () => {
    setBusy(true)
    setFallback(null)
    try {
      const result = await shareServiceOrderPdf(order, { client, items, showPrices })
      if (result.downloaded) {
        setFallback('downloaded')
      } else if (result.shared) {
        onOpenChange(false)
      }
      // shared === false && !downloaded => usuário fechou o compartilhador (AbortError)
    } catch (err) {
      console.error('[OS_SHARE] Falha ao compartilhar PDF da OS:', err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-[94vw] sm:w-full rounded-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
            <span className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
              <MessageCircle className="h-5 w-5" />
            </span>
            Enviar por WhatsApp
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Gera o PDF oficial da OS {orderNum} e abre o compartilhamento do celular — você escolhe
            o contato. Se o aparelho não suportar compartilhar arquivos, o PDF é baixado.
          </DialogDescription>
        </DialogHeader>

        {/* Resumo da OS */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <span className="font-mono text-teal-900 font-bold">{orderNum}</span>
              <span className="text-slate-400">·</span>
              <span className="truncate">{clientName}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {order.descricao || 'Atendimento técnico'}
            </div>
          </div>
          <Badge className="text-[10px] px-2 py-0.5 font-semibold bg-teal-100 text-teal-900 border-teal-300 shrink-0">
            {order.status || 'Aberta'}
          </Badge>
        </div>

        {/* Toggle de valores: PDF sem valores por padrão (mesma regra dos demais canais) */}
        <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <Label
              htmlFor="os-wa-native-toggle-prices"
              className="text-xs font-bold text-amber-950 flex items-center gap-1.5 cursor-pointer"
            >
              <DollarSign className="h-4 w-4 text-amber-700" />
              Mostrar valores no PDF
            </Label>
            <p className="text-[11px] text-amber-800 leading-tight">
              {showPrices
                ? 'Ativo: o PDF inclui preços unitários, subtotais e total.'
                : 'Desativado: o PDF mostra apenas descrições e quantidades.'}
            </p>
          </div>
          <Switch
            id="os-wa-native-toggle-prices"
            checked={showPrices}
            onCheckedChange={setShowPrices}
            className="data-[state=checked]:bg-teal-700"
          />
        </div>

        {fallback === 'downloaded' && (
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-start gap-2">
            <FileDown className="h-4 w-4 shrink-0 mt-0.5" />
            <p>
              PDF baixado — seu navegador não compartilha arquivos. Abra o WhatsApp, toque no clipe
              📎 e anexe o arquivo baixado.
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleShare}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5 min-h-[44px] sm:min-h-9"
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Gerando PDF…
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" /> Compartilhar PDF (Recomendado)
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default ServiceOrderWhatsAppDialog
