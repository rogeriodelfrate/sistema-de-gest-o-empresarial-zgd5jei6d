// pocketbase/hooks/lib_rateio_frete.js
// Helper canônico de rateio proporcional de frete nos itens da NF-e
// SEFAZ / NT 2013/005 (Rejeição 535)
//
// Regra fiscal:
// - O somatório do frete informado em cada item (vFrete do item) deve ser EXATAMENTE igual
//   ao frete total da nota (ICMSTot/vFrete).
// - Tolerância máxima aceita pela SEFAZ: R$ 0,01.
// - Itens de serviço e itens de frete não recebem rateio.
// - O rateio é proporcional ao valor de cada item de material.
// - O ajuste de centavos (arredondamento) é aplicado estritamente no ÚLTIMO item de material
//   para fechar a conta com zero centavos de divergência.

function round2Rateio(v) {
  return Math.round((Number(v) || 0) * 100) / 100
}

function getValorBaseItemNfe(it) {
  if (!it) return 0
  if (it.subtotal != null && !isNaN(Number(it.subtotal))) {
    return Number(it.subtotal)
  }
  if (it.valor_bruto != null && !isNaN(Number(it.valor_bruto))) {
    return Number(it.valor_bruto)
  }
  const qtd = Number(it.quantidade != null ? it.quantidade : it.quantidade_comercial) || 0
  const preco =
    Number(it.preco_unitario != null ? it.preco_unitario : it.valor_unitario_comercial) || 0
  return qtd * preco
}

/**
 * Rateia o frete total proporcionalmente entre os itens de materiais.
 * Retorna uma nova lista com o campo valor_frete preenchido em cada item.
 * O último item recebe a diferença residual dos centavos.
 */
function ratearFreteItensNfe(totalFrete, itensMateriais) {
  var freteTotal = round2Rateio(totalFrete)
  if (!Array.isArray(itensMateriais) || itensMateriais.length === 0) {
    return []
  }

  if (freteTotal <= 0) {
    return itensMateriais.map(function (it) {
      var copia = Object.assign({}, it)
      copia.valor_frete = 0
      return copia
    })
  }

  var totalProdutos = 0
  for (var i = 0; i < itensMateriais.length; i++) {
    totalProdutos += getValorBaseItemNfe(itensMateriais[i])
  }
  totalProdutos = round2Rateio(totalProdutos)

  if (totalProdutos <= 0) {
    var qtd = itensMateriais.length
    var valorBase = Math.floor((freteTotal / qtd) * 100) / 100
    var somaBase = 0
    return itensMateriais.map(function (it, idx) {
      var copia = Object.assign({}, it)
      var v = idx === qtd - 1 ? round2Rateio(freteTotal - somaBase) : valorBase
      somaBase = round2Rateio(somaBase + v)
      copia.valor_frete = round2Rateio(v)
      return copia
    })
  }

  var acumuladoFrete = 0
  var resultado = []

  for (var j = 0; j < itensMateriais.length; j++) {
    var itOriginal = itensMateriais[j]
    var copiaItem = Object.assign({}, itOriginal)
    var valorItem = getValorBaseItemNfe(itOriginal)

    if (j === itensMateriais.length - 1) {
      // Último item absorve o resíduo exato de centavos
      var freteUltimo = round2Rateio(freteTotal - acumuladoFrete)
      copiaItem.valor_frete = freteUltimo
      resultado.push(copiaItem)
      acumuladoFrete = round2Rateio(acumuladoFrete + freteUltimo)
    } else {
      var proporcao = valorItem / totalProdutos
      var freteItem = round2Rateio(freteTotal * proporcao)
      copiaItem.valor_frete = freteItem
      resultado.push(copiaItem)
      acumuladoFrete = round2Rateio(acumuladoFrete + freteItem)
    }
  }

  return resultado
}

/**
 * Guarda de coerência SEFAZ (NT 2013/005 / Rejeição 535):
 * Valida se o somatório do frete nos itens fecha com o total da nota dentro da tolerância de R$ 0,01.
 */
function validarCoerenciaFreteNfe(freteTotalNota, itensComFrete) {
  var freteTotal = round2Rateio(freteTotalNota)
  if (freteTotal <= 0) {
    return {
      valido: true,
      diferenca: 0,
      somaItens: 0,
      freteTotal: 0,
      mensagem: null,
    }
  }

  var somaItens = 0
  if (Array.isArray(itensComFrete)) {
    for (var i = 0; i < itensComFrete.length; i++) {
      somaItens += Number(itensComFrete[i].valor_frete) || 0
    }
  }
  somaItens = round2Rateio(somaItens)

  var diff = round2Rateio(Math.abs(somaItens - freteTotal))
  var tolerado = diff <= 0.01

  return {
    valido: tolerado,
    diferenca: diff,
    somaItens: somaItens,
    freteTotal: freteTotal,
    mensagem: tolerado
      ? null
      : 'Somatório do frete dos itens (R$ ' +
        somaItens.toFixed(2) +
        ') difere do frete total (R$ ' +
        freteTotal.toFixed(2) +
        ') em R$ ' +
        diff.toFixed(2) +
        ' — emissão bloqueada (NT 2013/005 / Rejeição 535 SEFAZ).',
  }
}

// Exporta globalmente no runtime PocketBase / CJS / ESM
var __libRateioFrete = {
  round2: round2Rateio,
  getValorBaseItemNfe: getValorBaseItemNfe,
  ratearFreteItensNfe: ratearFreteItensNfe,
  validarCoerenciaFreteNfe: validarCoerenciaFreteNfe,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libRateioFrete = __libRateioFrete
}
module.exports = __libRateioFrete
console.log('[LIB_CARREGADA] lib_rateio_frete.js | via require')
