import type { InvoiceModel } from '@/types/erp'

/**
 * Campos de cancelamento gravados na fatura (parte 2 da regra de Contabilidade).
 * Faturas canceladas carregam o motivo e a URL do PDF/DANFE no provedor.
 */
export interface InvoiceCancelamentoInfo {
  motivo: string
  urlNota: string
  numeroNota: string
}

const buildProvedorUrl = (inv: InvoiceModel): string => {
  const candidates: Array<string | undefined | null> = [
    (inv as { url_provedor?: string }).url_provedor,
    (inv as { url_danfe?: string }).url_danfe,
    (inv as { pdf_url?: string }).pdf_url,
  ]

  for (const candidate of candidates) {
    const raw = typeof candidate === 'string' ? candidate.trim() : ''
    if (raw && /^https?:\/\//i.test(raw)) return raw
  }
  return ''
}

/**
 * Extrai, de uma fatura cancelada, o motivo do cancelamento e a URL do PDF
 * da nota no provedor (Focus NFe grava url em url_provedor / historico_status).
 */
export const extractCancelamentoInfo = (inv: InvoiceModel): InvoiceCancelamentoInfo => {
  // 1) URL do PDF/DANFE no provedor
  let urlNota = buildProvedorUrl(inv)

  if (!urlNota && Array.isArray(inv.historico_status)) {
    for (const h of inv.historico_status as unknown as Array<Record<string, unknown>>) {
      const cand = String(h?.url || h?.url_provedor || h?.pdf || '').trim()
      if (cand && /^https?:\/\//i.test(cand)) {
        urlNota = cand
        break
      }
    }
  }

  // 2) Motivo do cancelamento: campo dedicado, senão histórico, senão observações
  const asRecord = inv as Record<string, unknown>
  let motivo =
    typeof asRecord.cancel_motivo === 'string' ? (asRecord.cancel_motivo as string).trim() : ''

  if (!motivo && Array.isArray(inv.historico_status)) {
    for (const h of inv.historico_status as unknown as Array<Record<string, unknown>>) {
      const novoStatus = String(h?.novo_status ?? '').toLowerCase()
      const cancelLike =
        novoStatus.includes('cancel') ||
        String(h?.motivo ?? '')
          .toLowerCase()
          .includes('cancel')
      if (cancelLike && typeof h?.motivo === 'string' && h.motivo.trim()) {
        motivo = h.motivo.trim()
        break
      }
    }
  }

  if (!motivo) {
    const obs = (inv.observacoes || '').trim()
    const m = obs.match(/\[(?:Cancelamento sincronizado|Sincronizado)[^\]]*\]/i)
    if (m) motivo = m[0].replace(/[[\]]/g, '').trim()
  }

  // 3) Número da nota para exibição (oficial/RPS/provedor)
  const numeroNota =
    (inv as { numero_nfe_oficial?: string }).numero_nfe_oficial?.trim() ||
    (inv as { numero_rps?: string }).numero_rps?.trim() ||
    inv.numero_provedor?.split(';')[0]?.trim() ||
    ''

  return { motivo, urlNota, numeroNota }
}
