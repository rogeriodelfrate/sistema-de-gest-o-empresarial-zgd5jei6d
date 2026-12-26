// pocketbase/hooks/cron_prova_dhemi.js
// PROVA [PROVA_DHEMI] — SIMULAÇÃO DA MONTAGEM REAL DO PAYLOAD NFS-e (sem POST).
//
// Nada é transmitido: a prova carrega a LIB CANÔNICA exatamente como a emissão
// real carrega (require INLINE template literal, padrão v0.0.942), gera a
// dhEmi, aplica a GUARDA drift exatamente como os 3 caminhos de emissão
// aplicam (route_provider_emit.js, cron_invoices.js, route_nfse_substitutiva_v2.js)
// e mostra a montagem de `data_emissao` do payload plano Focus /v2/nfsen.
// Roda @daily (padrão das provas — cron_simples_mensal.js); leitura pura:
// nenhuma coleção é gravada.
//
// O QUE ESTA PROVA DEMONSTRA (recorte do E0008 da REC-171, 26/12):
//   1) [LIB_CARREGADA] lib_data_brasilia.js — a lib carrega via require INLINE
//      (formato v0.0.1190: top-level + module.exports, NÃO IIFE).
//   2) [PROVA_DHEMI][LIB] UTC x Brasília — fórmula instante − 3h, offset -03:00,
//      dia de Brasília (≤ dia UTC), nunca dia seguinte UTC do bug E0008.
//   3) [PROVA_DHEMI] (sim montagem do payload NFS-e) — dhEmi FINAL que iria no
//      JSON do POST, IGUAL ao log [NFSE_NACIONAL][DEBUG] payload da emissão real.
//   4) [PROVA_DHEMI][GUARDA] — drift ±2 min APROVADO (enviado − Date.now(),
//      fix v0.0.1186b) → a guarda NÃO bloqueia emissão com dhEmi correta.
//   5) [PROVA_DHEMI][GUARDA_NEGATIVA] — um instante UTC re-rotulado como -03:00
//      (o bug original) é REPROVADO pela mesma guarda (drift +3h), provando que
//      ela bloqueia o valor errado que causou o E0008.
//   6) [PROVA_DHEMI][PAYLOAD] — trecho data_emissao/data_competencia do payload
//      montado como os 3 caminhos montam (payload.data_emissao = isoEmissao).
cronAdd('prova_dhemi_simulacao', '@daily', () => {
  try {
    console.log('[PROVA_DHEMI][SIM] inicio — montagem do payload NFS-e, sem POST')
    var libDhemi = null
    try {
      libDhemi = require(`${__hooks}/lib_data_brasilia.js`)
      console.log('[LIB_CARREGADA] lib_data_brasilia.js (cron_prova_dhemi)')
    } catch (errLib) {
      console.error('[LIB_CARREGADA][FALHA] lib_data_brasilia.js: ' + String(errLib))
      var gFb = typeof globalThis !== 'undefined' ? globalThis.__libDataBrasilia : null
      if (gFb) libDhemi = gFb
    }
    if (!libDhemi || typeof libDhemi.getSaoPauloIsoDateTime !== 'function') {
      console.error(
        '[PROVA_DHEMI][SIM][GUARDA] lib_data_brasilia.js indisponível e sem fallback globalThis — prova abortada (emissão real aborta antes do POST).',
      )
      return
    }
    // (2) fórmula: UTC x Brasília
    var utcIso = new Date().toISOString()
    var isoEmissao = libDhemi.getSaoPauloIsoDateTime()
    console.log(
      '[PROVA_DHEMI][LIB] fonte única de data carregada | UTC=' +
        utcIso +
        ' | Brasília=' +
        isoEmissao +
        ' (offset -03:00 real; dia de Brasília da transmissão, nunca o dia seguinte UTC)',
    )
    // (3) montagem EXATA dos 3 caminhos: const isoEmissao = getIsoDateTimeSp();
    //     const payload = { data_emissao: isoEmissao, data_competencia: isoEmissao.slice(0,10), ... }
    var payload = {
      data_emissao: isoEmissao,
      data_competencia: isoEmissao.slice(0, 10),
    }
    console.log('[PROVA_DHEMI][PAYLOAD] data_emissao do payload = ' + payload.data_emissao)
    console.log('[PROVA_DHEMI][PAYLOAD] data_competencia do payload = ' + payload.data_competencia)
    // (4) guarda drift — idêntica à emissão real
    var guardaOk = false
    try {
      guardaOk = libDhemi.assertDhEmiBrasilia(
        payload.data_emissao,
        'sim montagem do payload NFS-e (cron_prova_dhemi, sem POST)',
      )
    } catch (eGuard) {
      console.error('[PROVA_DHEMI][SIM][GUARDA] exceção na guarda: ' + String(eGuard))
    }
    console.log(
      '[PROVA_DHEMI][SIM][RESULTADO] guarda_drift=' +
        (guardaOk ? 'APROVADA (emissão com dhEmi correta NÃO é bloqueada)' : 'REPROVADA') +
        ' | dhEmi_final=' +
        payload.data_emissao,
    )
    // (5) guarda negativa: o bug original (instante UTC re-rotulado -03:00) DEVE ser reprovado
    var bugUtcRelabel = utcIso.replace('Z', '-03:00')
    var bugReprovado = false
    try {
      bugReprovado = !libDhemi.assertDhEmiBrasilia(
        bugUtcRelabel,
        'sim negativa — instante UTC re-rotulado (bug E0008 original)',
      )
    } catch (_) {
      bugReprovado = true
    }
    console.log(
      '[PROVA_DHEMI][SIM][GUARDA_NEGATIVA] instante UTC re-rotulado (' +
        bugUtcRelabel +
        ') ' +
        (bugReprovado
          ? 'REPROVADO pela guarda (correto — E0008 nunca mais passa)'
          : 'APROVADO (FALHA GRAVE — guarda não segura o bug)'),
    )
    console.log('[PROVA_DHEMI][SIM] fim — nada transmitido, nenhuma coleção gravada')
  } catch (errSim) {
    console.warn('[PROVA_DHEMI][SIM] erro inesperado: ' + String(errSim))
  }
})
