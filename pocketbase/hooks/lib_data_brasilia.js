// lib_data_brasilia.js — FONTE ÚNICA de data/hora de Brasília para TODOS os
// caminhos de emissão fiscal (manual route_provider_emit.js, cron_invoices.js,
// substitutiva route_nfse_substitutiva_v2.js).
//
// Semântica canônica provada ([PROVA_DHEMI], v0.0.1128/1159): instante atual − 3h,
// montado campo a campo em UTC, com offset -03:00. NUNCA instante UTC re-rotulado
// como -03:00 (adiantava 3h → rejeição [E0008] "A data de emissão da DPS não pode
// ser posterior à data do seu processamento", REC-171 em 25/12/2026 21:47:28).
//
// FIX E0008/REC-171 (v0.0.1190): este arquivo NÃO é mais IIFE. O loader do JSVM
// recusa lib IIFE com "GoError: Invalid module" — toda emissão falhava o require
// ([LIB_CARREGADA][FALHA] nos logs 26/12 12:15) e a produção dependia do fallback
// embutido nos consumidores. Formato provado (v0.0.1186 revarrimento): declarações
// top-level + module.exports formal, como bipartite_installments.js e
// fiscal_cfop_resolver.js. Fórmulas e guarda INTACTAS — nenhuma semântica mudou.
//
// JSVM: carregado INLINE no callback de cada rota via
// require(`${__hooks}/lib_data_brasilia.js`) com fallback globalThis. Nenhum
// routerAdd/cronAdd aqui.

var p2 = function (n) {
  return String(n).length < 2 ? '0' + String(n) : String(n)
}

var getSaoPauloIsoDateTime = function () {
  var d = new Date(Date.now() - 3 * 60 * 60 * 1000)
  return (
    d.getUTCFullYear() +
    '-' +
    p2(d.getUTCMonth() + 1) +
    '-' +
    p2(d.getUTCDate()) +
    'T' +
    p2(d.getUTCHours()) +
    ':' +
    p2(d.getUTCMinutes()) +
    ':' +
    p2(d.getUTCSeconds()) +
    '-03:00'
  )
}

// GUARDA E0008 (estrutural, todos os caminhos): a dhEmi enviada nunca pode
// estar mais de 2 minutos à frente ou atrás do instante real de Brasília.
// Instante UTC re-rotulado como -03:00 dá drift de +3h → bloqueia aqui com
// log de erro antes do POST ao Focus NFe.
var assertDhEmiBrasilia = function (isoEmissao, caminho) {
  try {
    // FIX v0.0.1186b: `new Date('...-03:00')` JÁ produz o instante absoluto
    // correto (o offset vai embutido no parse) — comparar contra Date.now()
    // é o drift real; comparar contra now-3h somava +3h fantasma e a própria
    // dhEmi CORRETA reprovaria na própria guarda (prova 26/12 10:51, drift 10799091ms).
    var enviado = new Date(String(isoEmissao))
    var driftMs = enviado.getTime() - Date.now()
    if (!(driftMs > -120000 && driftMs < 120000)) {
      console.error(
        '[PROVA_DHEMI][GUARDA] (' +
          caminho +
          ') dhEmi FORA do instante real de Brasília: enviada=' +
          String(isoEmissao) +
          ' drift_ms=' +
          String(driftMs) +
          ' — emissão com data errada seria rejeitada [E0008] pela SEFAZ. Corrija a fonte de data ANTES de transmitir.',
      )
      return false
    }
    console.log(
      '[PROVA_DHEMI] (' +
        caminho +
        ') dhEmi da DPS enviada: ' +
        String(isoEmissao) +
        ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
    )
    return true
  } catch (eGuard) {
    console.error(
      '[PROVA_DHEMI][GUARDA] (' + caminho + ') falha ao validar dhEmi: ' + String(eGuard),
    )
    return false
  }
}

module.exports = {
  getSaoPauloIsoDateTime: getSaoPauloIsoDateTime,
  assertDhEmiBrasilia: assertDhEmiBrasilia,
}

// FIX v0.0.1186: toda referência a globalThis nesta VM é protegida com typeof —
// VM sem globalThis NÃO pode matar o carregamento inteiro da lib aqui.
if (typeof globalThis !== 'undefined') globalThis.__libDataBrasilia = module.exports

// PROVA EM SIMULAÇÃO (sem transmissão de nota): ao carregar a lib, compara
// UTC x Brasília — prova que a fonte gera a data de Brasília da transmissão
// (dia igual ou anterior ao UTC, nunca o dia seguinte UTC do bug [E0008]).
try {
  console.log(
    '[PROVA_DHEMI][LIB] fonte única de data carregada | UTC=' +
      new Date().toISOString() +
      ' | Brasília=' +
      getSaoPauloIsoDateTime() +
      ' (offset -03:00 real; dia de Brasília da transmissão, nunca o dia seguinte UTC)',
  )
} catch (_) {}
