// pocketbase/hooks/lib_fiscal_iss_retencao.js
// =============================================================================
// MÓDULO CANÔNICO DE RETENÇÃO DE ISS - NFS-e NACIONAL (RD Gestão ERP)
// =============================================================================
// Base Legal:
// - LC 116/2003, Art. 6º, §2º, II (com redação dada pela LC 157/2016):
//   Subitens sujeitos a retenção obrigatória na fonte por tomador PESSOA JURÍDICA:
//   3.05, 7.02, 7.04, 7.05, 7.09, 7.10, 7.12, 7.16, 7.17, 7.19, 11.02, 17.05 e 17.10.
// - LC 123/2006, Art. 21, §4º (com redação dada pela LC 155/2016):
//   Permite retenção de ISS para emitente ME/EPP do Simples Nacional nos casos do Art. 3º e 6º §2º II da LC 116.
// - A retenção pelo tomador PJ exige a informação da ALÍQUOTA EFETIVA do Anexo III (baseada no RBT12).
// - Tomador Pessoa Física NÃO retém pelo inciso II (apenas PJ).
// - Serviços fora da lista (ex.: Software 1.05, Instalação 14.01) NUNCA sofrem retenção.
// - Serviços com retenção e sem retenção NÃO podem sair na mesma nota (itens mistos proibidos).
// =============================================================================

var SUBITENS_LC116_RETENCAO_PJ = [
  '3.05',
  '7.02',
  '7.04',
  '7.05',
  '7.09',
  '7.10',
  '7.12',
  '7.16',
  '7.17',
  '7.19',
  '11.02',
  '17.05',
  '17.10',
]

function normalizarCodigoLc116Backend(codigo) {
  if (!codigo) return ''
  var limpo = String(codigo).trim()
  if (limpo.indexOf('.') !== -1) {
    var parts = limpo.split('.')
    var item = parseInt(parts[0], 10) || 0
    var sub = (parts[1] || '').padEnd(2, '0').slice(0, 2)
    return item + '.' + sub
  }
  var digits = limpo.replace(/\D/g, '')
  if (digits.length >= 3) {
    var subPart = digits.slice(-2)
    var itemPart = parseInt(digits.slice(0, -2), 10) || 0
    return itemPart + '.' + subPart
  }
  return limpo
}

function isLc116SujeitoRetencaoPjBackend(codigoLc116) {
  if (!codigoLc116) return false
  var norm = normalizarCodigoLc116Backend(codigoLc116)
  var limpoDigits = String(codigoLc116).replace(/\D/g, '')

  for (var i = 0; i < SUBITENS_LC116_RETENCAO_PJ.length; i++) {
    var s = SUBITENS_LC116_RETENCAO_PJ[i]
    if (s === norm) return true
    var sDigits = s.replace(/\D/g, '')
    if (
      limpoDigits.length >= 3 &&
      (limpoDigits === sDigits || limpoDigits.indexOf(sDigits) === 0)
    ) {
      return true
    }
  }
  return false
}

function isTomadorPessoaJuridicaBackend(cpfCnpj) {
  if (!cpfCnpj) return false
  var digits = String(cpfCnpj).replace(/\D/g, '')
  return digits.length === 14
}

/**
 * Determina automaticamente a retenção de ISS conforme LC 116 e LC 123.
 * Retorna { deveReterIss: boolean, tipoRetencao: 1|2|3, motivo: string, itensMistosConflitantes: boolean, mensagemConflitoMisto: string }
 */
function determinarRetencaoIssAutomatica(itens, cliente) {
  var cpfCnpj = ''
  var regimeTomador = ''
  var classif = ''

  if (cliente) {
    cpfCnpj =
      (typeof cliente.getString === 'function'
        ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
        : cliente.documento || cliente.cpf_cnpj) || ''
    regimeTomador = (
      (typeof cliente.getString === 'function'
        ? cliente.getString('regime_tributario_tomador')
        : cliente.regime_tributario_tomador) || ''
    ).toLowerCase()
    classif = (
      (typeof cliente.getString === 'function'
        ? cliente.getString('classificacao')
        : cliente.classificacao) || ''
    ).toLowerCase()
  }

  var isPj = isTomadorPessoaJuridicaBackend(cpfCnpj)
  var isOrgaoPublicoSemRetencao =
    regimeTomador.indexOf('orgao_publico_sem_retencao') !== -1 ||
    classif.indexOf('órgão público sem retenção') !== -1 ||
    classif.indexOf('orgao publico sem retencao') !== -1
  var isOrgaoPublicoComRetencao =
    !isOrgaoPublicoSemRetencao &&
    (regimeTomador.indexOf('orgao_publico') !== -1 ||
      classif.indexOf('órgão público') !== -1 ||
      classif.indexOf('orgao publico') !== -1)

  var itensComRetencaoNomes = []
  var itensSemRetencaoNomes = []

  var listaItens = Array.isArray(itens) ? itens : []
  for (var j = 0; j < listaItens.length; j++) {
    var it = listaItens[j]
    if (!it) continue
    var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
    var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
    var tipo = (it.tipo || it.tipo_item || '').toLowerCase()

    // Ignora itens expressamente identificados como produto físico
    if (tipo === 'produto' && !lc && !it.codigo_municipal) {
      continue
    }

    if (isLc116SujeitoRetencaoPjBackend(lc)) {
      itensComRetencaoNomes.push(nome + ' (LC ' + (lc || '11.02') + ')')
    } else {
      itensSemRetencaoNomes.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
    }
  }

  var temItensRetencao = itensComRetencaoNomes.length > 0
  var temItensSemRetencao = itensSemRetencaoNomes.length > 0
  var itensMistosConflitantes = isPj && temItensRetencao && temItensSemRetencao
  var mensagemConflitoMisto = ''

  if (itensMistosConflitantes) {
    mensagemConflitoMisto =
      'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
      itensComRetencaoNomes.join(', ') +
      '] e itens sem retenção [' +
      itensSemRetencaoNomes.join(', ') +
      ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
  }

  var deveReterIss = false
  var tipoRetencao = 1
  var motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'

  if (isOrgaoPublicoComRetencao) {
    deveReterIss = true
    tipoRetencao = 2
    motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
  } else if (isOrgaoPublicoSemRetencao) {
    deveReterIss = false
    tipoRetencao = 1
    motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
  } else if (isPj && temItensRetencao) {
    deveReterIss = true
    tipoRetencao = 2
    motivo =
      'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
  } else if (!isPj && temItensRetencao) {
    deveReterIss = false
    tipoRetencao = 1
    motivo =
      'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
  } else {
    deveReterIss = false
    tipoRetencao = 1
    motivo =
      'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
  }

  return {
    deveReterIss: deveReterIss,
    tipoRetencao: tipoRetencao,
    isTomadorPj: isPj,
    isOrgaoPublicoComRetencao: isOrgaoPublicoComRetencao,
    isOrgaoPublicoSemRetencao: isOrgaoPublicoSemRetencao,
    motivo: motivo,
    temItensRetencao: temItensRetencao,
    temItensSemRetencao: temItensSemRetencao,
    itensMistosConflitantes: itensMistosConflitantes,
    mensagemConflitoMisto: mensagemConflitoMisto,
    itensComRetencaoNomes: itensComRetencaoNomes,
    itensSemRetencaoNomes: itensSemRetencaoNomes,
  }
}

var __libFiscalIssRetencao = {
  SUBITENS_LC116_RETENCAO_PJ: SUBITENS_LC116_RETENCAO_PJ,
  normalizarCodigoLc116Backend: normalizarCodigoLc116Backend,
  isLc116SujeitoRetencaoPjBackend: isLc116SujeitoRetencaoPjBackend,
  isTomadorPessoaJuridicaBackend: isTomadorPessoaJuridicaBackend,
  determinarRetencaoIssAutomatica: determinarRetencaoIssAutomatica,
  analisarRetencaoIss: determinarRetencaoIssAutomatica,
}

if (typeof globalThis !== 'undefined') {
  globalThis.determinarRetencaoIssAutomatica = determinarRetencaoIssAutomatica
  globalThis.analisarRetencaoIss = determinarRetencaoIssAutomatica
  globalThis.__libFiscalIssRetencao = __libFiscalIssRetencao
}
module.exports = __libFiscalIssRetencao
console.log('[LIB_CARREGADA] lib_fiscal_iss_retencao.js | via require')
