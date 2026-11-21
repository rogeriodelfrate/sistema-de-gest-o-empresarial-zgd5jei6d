// Fase 3 da reestruturação fiscal — atalho cruzado Financeiro → Fiscal.
//
// Componente mínimo e sem estado: um link discreto "Ver nota no Fiscal" que leva ao
// módulo Fiscal (/fiscal?secao=emitidas&fatura=<id>), onde o hub abre a aba
// "Notas Emitidas" e destaca a fatura correspondente (deep-link por query param).
// Usado APENAS no modo "financeiro" (o Fiscal já é o próprio módulo da nota).
//
// Não altera nenhuma função validada: é um módulo novo de extensão, sem lógica fiscal,
// sem emissão e sem backend (Fase 3 = só navegação).
import { ExternalLink } from 'lucide-react'
import type { InvoiceModel } from '@/types/erp'

export type LinkVerNotaNoFiscalProps = {
  invoice: InvoiceModel
  /** Quando true, aplica estilo visível; o chamador decide a visibilidade (ex.: só com nota vinculada). */
  disabled?: boolean
}

export function construirLinkFiscalDaFatura(invoiceId: string): string {
  return `/fiscal?secao=emitidas&fatura=${encodeURIComponent(invoiceId)}`
}

export function LinkVerNotaNoFiscal({ invoice, disabled = false }: LinkVerNotaNoFiscalProps) {
  if (disabled) return null
  return (
    <a
      href={construirLinkFiscalDaFatura(invoice.id)}
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 h-7 px-2 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-300 rounded transition-colors"
      title="Abrir esta nota no módulo Fiscal (aba Notas Emitidas) — a emissão e o cancelamento ficam no Fiscal"
    >
      <ExternalLink className="h-3 w-3 text-violet-700 shrink-0" />
      <span>Ver nota no Fiscal</span>
    </a>
  )
}
