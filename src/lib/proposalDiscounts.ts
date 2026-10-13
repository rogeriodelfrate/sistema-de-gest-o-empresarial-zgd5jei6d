// src/lib/proposalDiscounts.ts
// Utilitários de cálculo e validação dos descontos de serviços e materiais de propostas

export type DiscountType = 'percentual' | 'valor'

export interface ProposalDiscountState {
  desconto_servicos_valor: number
  desconto_servicos_tipo: DiscountType
  desconto_materiais_valor: number
  desconto_materiais_tipo: DiscountType
}

export interface ProposalDiscountCalculation {
  subtotalServicos: number
  subtotalMateriais: number
  descontoServicosCalculado: number
  descontoMateriaisCalculado: number
  liquidoServicos: number
  liquidoMateriais: number
  totalDescontos: number
  totalGeral: number
  servicosExcedido: boolean
  materiaisExcedido: boolean
}

/**
 * Calcula o valor absoluto em R$ de um desconto dado o subtotal bruto correspondente
 */
export function calculateDiscountAmount(
  subtotal: number,
  valorInput: number,
  tipo: DiscountType,
): number {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0)
  const safeVal = Math.max(0, Number(valorInput) || 0)

  if (safeSubtotal <= 0 || safeVal <= 0) {
    return 0
  }

  if (tipo === 'percentual') {
    // Limitar percentual entre 0 e 100%
    const pct = Math.min(100, safeVal)
    const rawDesc = (safeSubtotal * pct) / 100
    return Math.round(rawDesc * 100) / 100
  }

  // Modo 'valor' (em R$): não pode exceder o subtotal
  return Math.min(safeSubtotal, Math.round(safeVal * 100) / 100)
}

/**
 * Recalcula todos os blocos de descontos e totais da proposta
 */
export function calculateProposalTotals(
  subtotalServicos: number,
  subtotalMateriais: number,
  discounts: ProposalDiscountState,
): ProposalDiscountCalculation {
  const servBruto = Math.max(0, Number(subtotalServicos) || 0)
  const matBruto = Math.max(0, Number(subtotalMateriais) || 0)

  const servValor = Math.max(0, Number(discounts.desconto_servicos_valor) || 0)
  const servTipo = discounts.desconto_servicos_tipo || 'percentual'
  const matValor = Math.max(0, Number(discounts.desconto_materiais_valor) || 0)
  const matTipo = discounts.desconto_materiais_tipo || 'percentual'

  const servicosExcedido =
    servTipo === 'percentual' ? servValor > 100 : servValor > servBruto && servBruto > 0
  const materiaisExcedido =
    matTipo === 'percentual' ? matValor > 100 : matValor > matBruto && matBruto > 0

  const descServ = calculateDiscountAmount(servBruto, servValor, servTipo)
  const descMat = calculateDiscountAmount(matBruto, matValor, matTipo)

  const liquidoServ = Math.max(0, Math.round((servBruto - descServ) * 100) / 100)
  const liquidoMat = Math.max(0, Math.round((matBruto - descMat) * 100) / 100)

  const totalDesc = Math.round((descServ + descMat) * 100) / 100
  const totalGeral = Math.round((liquidoServ + liquidoMat) * 100) / 100

  return {
    subtotalServicos: servBruto,
    subtotalMateriais: matBruto,
    descontoServicosCalculado: descServ,
    descontoMateriaisCalculado: descMat,
    liquidoServicos: liquidoServ,
    liquidoMateriais: liquidoMat,
    totalDescontos: totalDesc,
    totalGeral,
    servicosExcedido,
    materiaisExcedido,
  }
}
