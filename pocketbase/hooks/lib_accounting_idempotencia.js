// =============================================================================
// lib_accounting_idempotencia.js — USO ÚNICO compartilhado da regra
// anti-renascimento (v0.0.1010).
//
// TODA via que cria lançamento automático a partir de nota (gatilho de
// autorização em lib_accounting_rule.js, resgate de nota, re-import, cron,
// rotina run-routine) DEVE passar por cá antes de criar lançamento.
//
// REGRA (v0.0.991, endurecida na v0.0.1010): um lançamento 'sistema' da MESMA
// nota já existente — INCLUINDO cancelado/excluído — bloqueia a criação de um
// novo. O casamento é por invoice_id OU numero_nota:
//   - a v0.0.991 checava só invoice_id; o resgate Medcof (v0.0.1003)
//     restaurou os registros das notas e o vínculo antigo morreu, então a
//     checagem não viu os lançamentos ONR já existentes e nasceram 3
//     lançamentos novos ativos (R$ 170.846,79 indevidos). O numero_nota
//     (número oficial da nota) sobrevive ao resgate.
//   - cancelado é ESTADO FINAL (v0.0.990): nunca é reativado nem recreado.
//
// Padrão JSVM (v0.0.942): o consumidor faz require(`${__hooks}/arquivo.js`)
// INLINE dentro do callback, com fallback globalThis (setado aqui embaixo).
// =============================================================================
;(function () {
  function procurarLancamentoDaNota(app, invoiceId, numeroNota) {
    var filtros = []
    var invId = String(invoiceId || '').trim()
    var num = String(numeroNota || '').trim()
    if (invId) filtros.push('invoice_id = "' + invId + '"')
    if (num) filtros.push('numero_nota = "' + num + '"')
    if (filtros.length === 0) return null
    // SEM filtro de status: encontra ATIVO e CANCELADO igualmente.
    var filtro = 'origem_lancamento = "sistema" && (' + filtros.join(' || ') + ')'
    try {
      return app.findFirstRecordByFilter('accounting_invoices', filtro)
    } catch (_) {
      return null
    }
  }

  globalThis.__procurarLancamentoDaNota = procurarLancamentoDaNota
  module.exports = { procurarLancamentoDaNota: procurarLancamentoDaNota }
  console.log('[LIB_CARREGADA] lib_accounting_idempotencia.js | via require')
})()
