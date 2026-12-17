import { TIPO_FORMA_SINAL_PARCELAS, buildParcelasJson } from '@/lib/proposalParcelas'

/**
 * Reconstrói parcelas_json para TODAS as propostas "Sinal + Parcelas" com o campo vazio.
 * Usado pela migration de backfill (JSVM pocketbase) e disponível no frontend.
 */
export function backfillParcelasForAllProposals<T extends Record<string, unknown>>(
  proposals: T[],
): Array<T & { parcelas_json: unknown }> {
  const out: Array<T & { parcelas_json: unknown }> = []
  for (const p of proposals) {
    const tipo = String(p.forma_pagamento_tipo || '').trim()
    const detalhe = String(p.forma_pagamento_detalhe || '').trim()
    const valorTotal = Number(p.valor) || 0
    const current = p.parcelas_json

    let currentArr: unknown[] = []
    if (Array.isArray(current)) {
      currentArr = current
    } else if (typeof current === 'string' && current.trim()) {
      try {
        const parsed = JSON.parse(current)
        if (Array.isArray(parsed)) currentArr = parsed
      } catch (_) {
        /* campo corrompido — reconstrói */
      }
    }

    if (currentArr.length > 0) continue // já preenchido: não tocar

    const parcelas =
      tipo === TIPO_FORMA_SINAL_PARCELAS
        ? buildParcelasJson({
            formaPagamentoTipo: tipo,
            formaPagamentoDetalhe: detalhe,
            valorTotal,
          })
        : []

    out.push({ ...p, parcelas_json: parcelas })
  }
  return out
}
