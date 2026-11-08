/**
 * Helper canônico de rateio proporcional de frete nos itens da NF-e
 * SEFAZ / NT 2013/005 (Rejeição 535)
 *
 * Regra fiscal:
 * - O somatório do frete informado em cada item (vFrete do item) deve ser EXATAMENTE igual
 *   ao frete total da nota (ICMSTot/vFrete).
 * - Tolerância máxima aceita pela SEFAZ: R$ 0,01.
 * - Itens de serviço e itens de frete não recebem rateio.
 * - O rateio é proporcional ao valor bruto de cada item de material.
 * - O ajuste de centavos (arredondamento) é aplicado estritamente no ÚLTIMO item de material
 *   para fechar a conta com zero centavos de divergência.
 */

export interface ItemComValor {
  subtotal?: number
  valor_bruto?: number
  preco_unitario?: number
  quantidade?: number
  valor_frete?: number
  nome_item?: string
  descricao?: string
  item?: string
  [key: string]: unknown
}

export interface CoerenciaFreteResultado {
  valido: boolean
  diferenca: number
  somaItens: number
  freteTotal: number
  mensagem: string | null
}

export function round2(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100
}

/**
 * Obtém o valor base do item para fins de rateio de materiais
 */
export function getValorBaseItem(it: ItemComValor): number {
  if (it.subtotal != null && !isNaN(Number(it.subtotal))) {
    return Number(it.subtotal)
  }
  if (it.valor_bruto != null && !isNaN(Number(it.valor_bruto))) {
    return Number(it.valor_bruto)
  }
  const qtd = Number(it.quantidade) || 0
  const preco = Number(it.preco_unitario) || 0
  return qtd * preco
}

/**
 * Rateia o frete total proporcionalmente entre os itens de materiais.
 * O último item recebe o ajuste de centavos para garantir que a soma feche exatamente no frete total.
 */
export function ratearFreteItensNfe<T extends ItemComValor>(
  totalFrete: number,
  itensMateriais: T[],
): T[] {
  const freteTotal = round2(totalFrete)
  if (!Array.isArray(itensMateriais) || itensMateriais.length === 0) {
    return []
  }

  if (freteTotal <= 0) {
    return itensMateriais.map((it) => ({
      ...it,
      valor_frete: 0,
    }))
  }

  const totalProdutos = itensMateriais.reduce((acc, it) => acc + getValorBaseItem(it), 0)

  // Caso degenerado: itens com valor 0
  if (totalProdutos <= 0) {
    const qtd = itensMateriais.length
    const valorBase = Math.floor((freteTotal / qtd) * 100) / 100
    let soma = 0
    return itensMateriais.map((it, idx) => {
      const v = idx === qtd - 1 ? round2(freteTotal - soma) : valorBase
      soma = round2(soma + v)
      return {
        ...it,
        valor_frete: round2(v),
      }
    })
  }

  let acumuladoFrete = 0
  const resultado: T[] = []

  for (let i = 0; i < itensMateriais.length; i++) {
    const it = itensMateriais[i]
    const valorItem = getValorBaseItem(it)

    if (i === itensMateriais.length - 1) {
      // Último item recebe o resíduo de centavos
      const freteUltimo = round2(freteTotal - acumuladoFrete)
      resultado.push({
        ...it,
        valor_frete: freteUltimo,
      })
      acumuladoFrete = round2(acumuladoFrete + freteUltimo)
    } else {
      const proporcao = valorItem / totalProdutos
      const freteItem = round2(freteTotal * proporcao)
      resultado.push({
        ...it,
        valor_frete: freteItem,
      })
      acumuladoFrete = round2(acumuladoFrete + freteItem)
    }
  }

  return resultado
}

/**
 * Guarda de coerência SEFAZ (NT 2013/005 / Rejeição 535):
 * Valida se o somatório do frete nos itens fecha com o total da nota dentro da tolerância de R$ 0,01.
 */
export function validarCoerenciaFreteNfe(
  freteTotalNota: number,
  itensComFrete: ItemComValor[],
): CoerenciaFreteResultado {
  const freteTotal = round2(freteTotalNota)
  if (freteTotal <= 0) {
    return {
      valido: true,
      diferenca: 0,
      somaItens: 0,
      freteTotal: 0,
      mensagem: null,
    }
  }

  const somaItens = round2(
    (itensComFrete || []).reduce((acc, it) => acc + (Number(it.valor_frete) || 0), 0),
  )

  const diff = round2(Math.abs(somaItens - freteTotal))
  const tolerado = diff <= 0.01

  return {
    valido: tolerado,
    diferenca: diff,
    somaItens,
    freteTotal,
    mensagem: tolerado
      ? null
      : `Somatório do frete dos itens (R$ ${somaItens.toFixed(2)}) difere do frete total (R$ ${freteTotal.toFixed(2)}) em R$ ${diff.toFixed(2)} — emissão bloqueada (NT 2013/005 / Rejeição 535 SEFAZ).`,
  }
}
