// pocketbase/hooks/lib_nfse_conciliacao_guard.js
// Guarda estrutural de conciliação NFS-e (v0.0.599):
// Antes de gravar na fatura o número/chave/URL de uma nota devolvida pela consulta
// à Focus NFe, conferir se a nota CONFERE com a fatura. Se não conferir, nada é
// gravado e a fatura recebe uma entrada de DIVERGÊNCIA no historico_status.
//
// Contexto (REC-0052): a consulta pela ref da Salvador (REC0052_SRV_mwdr86n1)
// devolveu a nota 26 da RECIFE (REC0051) e o código copiou número/chave/URL para a
// fatura sem conferir RPS/tomador. Esta guarda impede isso estruturalmente para
// QUALQUER fatura, e NUNCA altera o contador proximo_numero_nfse (a conciliação
// jamais regride o contador — regra v0.0.597 vigente).

function conciliacaoClean(v) {
  return String(v == null ? '' : v).trim()
}

/**
 * Valida se os dados da nota devolvida pelo provedor conferem com a fatura consultada.
 * @param {object} invoice - Record PocketBase da fatura consultada
 * @param {object} focusData - resposta JSON da consulta ao provedor
 * @param {string} refConsultada - referência usada na consulta (ex: REC0052_SRV_mwdr86n1)
 * @returns {{valido: boolean, motivos: string[], rpsEsperado: string, rpsNota: string, refNota: string}}
 */
function validarConcordanciaNotaFatura(invoice, focusData, refConsultada) {
  var motivos = []
  var rpsEsperado = ''
  var rpsNota = ''
  var refNota = ''

  if (!invoice || !focusData) {
    return {
      valido: false,
      motivos: ['Dados ausentes para conferência'],
      rpsEsperado: '',
      rpsNota: '',
      refNota: '',
    }
  }

  rpsEsperado = conciliacaoClean(invoice.getString('numero_rps'))
  rpsNota = conciliacaoClean(focusData.numero_dps || focusData.numero)
  refNota = conciliacaoClean(focusData.ref || focusData.id || focusData.numero_externo)

  // 1. Conferência da REFERÊNCIA da nota (quando o provedor a devolve).
  // A consulta pela ref da Salvador NÃO pode conciliar com a nota da Recife.
  if (refConsultada && refNota && refNota !== conciliacaoClean(refConsultada)) {
    motivos.push(
      'Ref da nota no provedor (' +
        refNota +
        ') difere da referência consultada (' +
        refConsultada +
        ')',
    )
  }

  // 2. Conferência do RPS: a nota do provedor precisa ter nascido do RPS que a
  // própria fatura registra (gravado no momento da emissão). Se a fatura ainda
  // não tem RPS gravado (nunca transmitida), nenhuma nota autorizada pode ser
  // conciliada nela — não existe emissão correspondente.
  if (!rpsEsperado) {
    motivos.push('Fatura consultada não possui numero_rps da emissão (nunca transmitida)')
  } else if (rpsNota && rpsEsperado !== rpsNota) {
    motivos.push('RPS da nota (' + rpsNota + ') difere do RPS da fatura (' + rpsEsperado + ')')
  }

  // 3. Conferência do TOMADOR (quando o provedor devolve o documento do tomador).
  // A resposta Focus /v2/nfsen às vezes não traz o tomador — nesse caso pula.
  var docFatura = conciliacaoClean(
    invoice.getString('cnpj_tomador') || invoice.getString('cpf_tomador'),
  ).replace(/\D/g, '')
  if (!docFatura) {
    try {
      var clienteId = invoice.getString('cliente')
      if (clienteId) {
        var cli = $app.findRecordById('customers', clienteId)
        docFatura = conciliacaoClean(
          cli.getString('documento') || cli.getString('cpf_cnpj'),
        ).replace(/\D/g, '')
      }
    } catch (_) {}
  }
  var docNota = ''
  var razaoNota = ''
  try {
    var tom = focusData.tomador || focusData.tomador_servico || null
    if (tom) {
      docNota = conciliacaoClean(tom.cnpj || tom.cpf || tom.cnpj_cpf || '').replace(/\D/g, '')
      razaoNota = conciliacaoClean(tom.razao_social || tom.nome)
    }
  } catch (_) {}
  if (docFatura && docNota && docFatura !== docNota) {
    motivos.push(
      'Tomador da nota (' +
        (razaoNota || docNota) +
        ') difere do tomador da fatura (' +
        docFatura +
        ')',
    )
  }

  return {
    valido: motivos.length === 0,
    motivos: motivos,
    rpsEsperado: rpsEsperado,
    rpsNota: rpsNota,
    refNota: refNota,
  }
}

/**
 * Registra entrada de DIVERGÊNCIA no historico_status da fatura e salva.
 * NÃO altera status_servico/status_produto/contador — apenas documenta.
 * @param {object} invoice - Record PocketBase da fatura
 * @param {{motivos: string[], rpsEsperado: string, rpsNota: string, refNota: string}} check
 * @param {string} refConsultada
 * @param {object} focusData - resposta bruta do provedor (para diagnóstico)
 */
function registrarDivergenciaConciliacao(invoice, check, refConsultada, focusData) {
  try {
    var rawHist = invoice.getString('historico_status')
    var hist = []
    try {
      if (rawHist) hist = JSON.parse(rawHist)
    } catch (_) {
      hist = []
    }
    if (!Array.isArray(hist)) hist = []

    var resumoNota = ''
    try {
      resumoNota =
        'status=' +
        (focusData ? focusData.status || '?' : '?') +
        ' numero=' +
        (focusData ? focusData.numero || '?' : '?') +
        ' numero_nfse=' +
        (focusData ? focusData.numero_nfse || '?' : '?') +
        ' ref=' +
        (check.refNota || '?')
    } catch (_) {}

    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Guarda de Conciliação NFS-e',
      status_anterior: invoice.getString('status') || 'Emitida',
      novo_status: invoice.getString('status') || 'Emitida',
      situacao_provedor: 'divergencia_conciliacao',
      motivo:
        'DIVERGÊNCIA: consulta pela ref ' +
        (refConsultada || '?') +
        ' devolveu nota que NÃO confere com esta fatura [' +
        resumoNota +
        ']. ' +
        (check.motivos && check.motivos.length ? check.motivos.join('; ') + '. ' : '') +
        'Nada foi gravado nesta fatura por segurança (número/chave/URL bloqueados).',
    })

    invoice.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    $app.save(invoice)
    console.warn(
      '[GUARDA_CONCILIACAO] Divergência registrada na fatura ' +
        invoice.getString('numero') +
        ' (ref consultada: ' +
        (refConsultada || '?') +
        ')',
    )
  } catch (errDiv) {
    console.warn('[GUARDA_CONCILIACAO] Falha ao registrar divergência:', errDiv)
  }
}

var __libNfseConciliacaoGuard = {
  validarConcordanciaNotaFatura: validarConcordanciaNotaFatura,
  registrarDivergenciaConciliacao: registrarDivergenciaConciliacao,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libNfseConciliacaoGuard = __libNfseConciliacaoGuard
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __libNfseConciliacaoGuard
}
