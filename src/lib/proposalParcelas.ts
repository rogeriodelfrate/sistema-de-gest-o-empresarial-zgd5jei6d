import { ProposalModel } from '@/types/erp'

/**
 * REGRA ESTRUTURAL (Sinal + Parcelas):
 * Toda proposta cuja forma de pagamento seja "Sinal (30% a 50%) + Parcelas (2 a 5)"
 * DEVE gravar o parcelamento estruturado em `parcelas_json` (sinal + N parcelas
 * mensais com valores). É este campo que o gerador de recebíveis (pós-emissão)
 * e as rotinas de faturamento consomem; sem ele a fatura nasce à vista (bug REC-117).
 */

export const TIPO_FORMA_SINAL_PARCELAS = 'Sinal (30% a 50%) + Parcelas (2 a 5)'

export interface ParcelaJsonItem {
  descricao: string
  valor: number
  dias: number
  tipo: 'sinal' | 'parcela'
}

export interface BuildParcelasInput {
  formaPagamentoTipo?: string | null
  formaPagamentoDetalhe?: string | null
  valorTotal: number
  parcelasJsonAtual?: unknown
}

/** Constrói o array `parcelas_json` a partir da condição "Sinal de X% + N parcelas mensais". */
export function buildParcelasJson({
  formaPagamentoTipo,
  formaPagamentoDetalhe,
  valorTotal,
  parcelasJsonAtual,
}: BuildParcelasInput): ParcelaJsonItem[] {
  if (Array.isArray(parcelasJsonAtual) && parcelasJsonAtual.length > 0) {
    return parcelasJsonAtual as ParcelaJsonItem[]
  }

  const tipo = (formaPagamentoTipo || '').trim()
  const detalhe = (formaPagamentoDetalhe || '').trim()

  const matchPercent = detalhe.match(/(\d{1,2})\s*%/)
  const percentualSinal = matchPercent
    ? Math.min(95, Math.max(5, parseInt(matchPercent[1], 10)))
    : 30

  let numParcelas = 0
  const matchParc = detalhe.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
  if (matchParc) {
    numParcelas = Math.min(24, Math.max(1, parseInt(matchParc[1], 10)))
  } else {
    const nums = detalhe.match(/\d+/g)
    if (nums && nums.length >= 2) {
      numParcelas = Math.min(24, Math.max(1, parseInt(nums[1], 10)))
    }
  }

  if (numParcelas < 1 || valorTotal <= 0) return []

  const valorSinal = Math.round(valorTotal * (percentualSinal / 100) * 100) / 100
  const restante = Math.round((valorTotal - valorSinal) * 100) / 100
  const valorParcela = Math.round((restante / numParcelas) * 100) / 100

  const parcelas: ParcelaJsonItem[] = []

  parcelas.push({
    descricao: `Sinal (${percentualSinal}%)`,
    valor: valorSinal,
    dias: 0,
    tipo: 'sinal',
  })

  let acc = 0
  for (let i = 1; i <= numParcelas; i++) {
    const isLast = i === numParcelas
    const val = isLast ? Math.round((restante - acc) * 100) / 100 : valorParcela
    acc += val
    parcelas.push({
      descricao: `Parcela ${i}/${numParcelas} (mensal)`,
      valor: val,
      dias: i * 30,
      tipo: 'parcela',
    })
  }

  return parcelas
}

/**
 * Deve a proposta persistir o parcelamento estruturado?
 * True quando a forma de pagamento é "Sinal + Parcelas" (tipo exato do select do form)
 * e o detalhe carrega o percentual do sinal e o número de parcelas.
 */
export function isSinalComParcelas(formaPagamentoTipo?: string | null): boolean {
  return (formaPagamentoTipo || '').trim() === TIPO_FORMA_SINAL_PARCELAS
}

/** Normaliza/deriva o parcelas_json que deve ser gravado no payload da proposta. */
export function resolveParcelasJsonForProposal(proposal: {
  forma_pagamento_tipo?: string | null
  forma_pagamento_detalhe?: string | null
  valor?: number | null
  parcelas_json?: unknown
}): ParcelaJsonItem[] {
  const tipo = (proposal.forma_pagamento_tipo || '').trim()
  const detalhe = (proposal.forma_pagamento_detalhe || '').trim()
  const valorTotal = Number(proposal.valor) || 0

  if (Array.isArray(proposal.parcelas_json) && proposal.parcelas_json.length > 0) {
    return proposal.parcelas_json as ParcelaJsonItem[]
  }

  if (!isSinalComParcelas(tipo)) return []

  return buildParcelasJson({
    formaPagamentoTipo: tipo,
    formaPagamentoDetalhe: detalhe,
    valorTotal,
  })
}

/** Tipo auxiliar da proposta usado pelos chamadores (evita import circular). */
export type ProposalLike = Pick<
  ProposalModel,
  'forma_pagamento_tipo' | 'forma_pagamento_detalhe' | 'valor' | 'parcelas_json'
>
