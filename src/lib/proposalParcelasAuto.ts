// src/lib/proposalParcelasAuto.ts
// Regeneração automática do quadro "Cronograma / Tabela de Parcelas" do
// ProposalForm quando as condições comerciais mudam (nº de parcelas, forma,
// percentual do sinal, data base). As linhas continuam editáveis na tela; ao
// mudar a condição, a mudança PREVALECE e o quadro é regenerado por inteiro.
//
// Regra estrutural herdeira de src/lib/proposalParcelas.ts: para "Sinal + N
// parcelas mensais" o parcelas_json gravado É o plano de recebíveis (sinal +
// N parcelas com valores próprios) — consumido por
// src/services/financialReceivablesService.ts e por
// pocketbase/hooks/bipartite_installments.js (que recalcula os valores sobre o
// total do bloco e usa os vencimentos mensais a partir do 1º da fatura).

export interface ParcelaFormRow {
  numero: number
  vencimento: string // 'YYYY-MM-DD'
  valor: number
}

export interface ConditionsSnapshot {
  formaPagamentoTipo: string
  formaPagamentoDetalhe: string
  dataBase: string // 'YYYY-MM-DD'
}

/** Chave canônica da condição que determina o quadro de parcelas: forma de
 * pagamento + detalhe (Nº de parcelas / % do sinal) + data base. Qualquer
 * mudança nesses campos regenera o quadro (a mudança da condição prevalece). */
export function buildParcelasConditionsKey(snap: ConditionsSnapshot): string {
  return [
    snap.formaPagamentoTipo || '',
    snap.formaPagamentoDetalhe || '',
    (snap.dataBase || '').slice(0, 10),
  ].join('||')
}

/** Parse "10x" | "3x" | "5 vezes" | "4 parcelas" → N (null quando ilegível). */
export function parseNParcelasFromDetalhe(detalhe: string): number | null {
  const m = String(detalhe || '')
    .trim()
    .match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
  return m ? Math.min(24, Math.max(1, parseInt(m[1], 10))) : null
}

/** Parse "30%" | "Sinal de 40%" → percentual do sinal (30 quando ilegível). */
export function parseSinalPercentFromDetalhe(detalhe: string): number {
  const m = String(detalhe || '')
    .trim()
    .match(/(\d{1,2})\s*%/)
  const pct = m ? parseInt(m[1], 10) : 30
  return Math.min(95, Math.max(5, pct))
}

/** Avança a data em n meses (com clamp do dia, ex.: 31 → 28/29/30). */
export function addMonthsClamped(isoDate: string, nMonths: number): string {
  const y = Number(isoDate.slice(0, 4))
  const m = Number(isoDate.slice(5, 7))
  const d = Number(isoDate.slice(8, 10))
  if (!y || !m || !d) return isoDate
  const target = new Date(Date.UTC(y, m - 1 + nMonths, 1))
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate()
  const day = Math.min(d, lastDay)
  const out = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), day))
  return out.toISOString().slice(0, 10)
}

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10)
}

interface GerarParcelasInput {
  formaPagamentoTipo: string
  formaPagamentoDetalhe: string
  valorTotal: number
  dataBase?: string
}

/**
 * Gera o quadro completo a partir da condição:
 * - "Parcelas Nx" → N parcelas iguais (centavo na última), mensais a partir da data base.
 * - "Sinal de X% + N parcelas mensais" → 1 linha de sinal (na data base) + N parcelas mensais do saldo.
 * - "50% Sinal + 50% ao Término" → 2 linhas de 50%.
 * Outras condições → [] (quadro segue vazio, como hoje).
 */
export function gerarParcelasDaCondicao({
  formaPagamentoTipo,
  formaPagamentoDetalhe,
  valorTotal,
  dataBase,
}: GerarParcelasInput): ParcelaFormRow[] {
  const tipo = (formaPagamentoTipo || '').trim()
  const detalhe = (formaPagamentoDetalhe || '').trim()
  const total = Math.round((Number(valorTotal) || 0) * 100) / 100
  const base = (dataBase || '').slice(0, 10) || hojeIso()

  if (total <= 0) return []

  if (tipo === 'Parcelas _____') {
    const n = parseNParcelasFromDetalhe(detalhe)
    if (!n) return []
    const valorParcela = Math.round((total / n) * 100) / 100
    let acc = 0
    return Array.from({ length: n }, (_, i) => {
      const isLast = i === n - 1
      const valor = isLast ? Math.round((total - acc) * 100) / 100 : valorParcela
      acc += valor
      return {
        numero: i + 1,
        vencimento: addMonthsClamped(base, i),
        valor: Math.max(0, valor),
      }
    })
  }

  if (tipo === 'Sinal (30% a 50%) + Parcelas (2 a 5)') {
    const n = parseNParcelasFromDetalhe(detalhe)
    if (!n) return []
    const pct = parseSinalPercentFromDetalhe(detalhe)
    const valorSinal = Math.round(total * (pct / 100) * 100) / 100
    const restante = Math.round((total - valorSinal) * 100) / 100
    const valorParcela = Math.round((restante / n) * 100) / 100
    let acc = 0
    const rows: ParcelaFormRow[] = [
      {
        numero: 1,
        vencimento: base,
        valor: Math.max(0, valorSinal),
      },
    ]
    for (let i = 1; i <= n; i++) {
      const isLast = i === n
      const valor = isLast ? Math.round((restante - acc) * 100) / 100 : valorParcela
      acc += valor
      rows.push({
        numero: i + 1,
        vencimento: addMonthsClamped(base, i),
        valor: Math.max(0, valor),
      })
    }
    return rows
  }

  if (tipo === '50% Sinal + 50% ao Término') {
    const half = Math.round(total * 0.5 * 100) / 100
    const valor2 = Math.round((total - half) * 100) / 100
    return [
      { numero: 1, vencimento: base, valor: Math.max(0, half) },
      { numero: 2, vencimento: addMonthsClamped(base, 1), valor: Math.max(0, valor2) },
    ]
  }

  return []
}
