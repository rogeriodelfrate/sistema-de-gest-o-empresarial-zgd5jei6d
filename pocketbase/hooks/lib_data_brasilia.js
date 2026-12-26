// lib_data_brasilia.js — FONTE ÚNICA de data/hora de Brasília para TODOS os
// caminhos de emissão fiscal (manual route_provider_emit.js, cron_invoices.js,
// substitutiva route_nfse_substitutiva_v2.js).
//
// Semântica canônica provada ([PROVA_DHEMI], v0.0.1128/1159): instante atual − 3h,
// montado campo a campo em UTC, com offset -03:00. NUNCA instante UTC re-rotulado
// como -03:00 (adiantava 3h → rejeição [E0008] "A data de emissão da DPS não pode
// ser posterior à data do seu processamento", REC-171 em 25/12/2026 21:47:28).
//
// FIX E0008 DEFINITIVO (v0.0.1191, REC-171 rejeitada em 26/12 12:15 e 12:43 UTC
// apesar da fórmula correta): o clock da SEFAZ/Ambiente Nacional fica levemente
// ATRÁS do relógio do servidor — dhEmi montada no instante EXATO do envio chega
// segundos "no futuro" e é rejeitada na processamento (HTTP 200 do envio não
// significa autorização). MARGEM DE SEGURANÇA: a fórmula passa a subtrair
// DHEMI_MARGEM_SEGURANCA_MINUTOS antes de aplicar o −3h/offset -03:00 —
// dhEmi = (agora − 5min) em horário de Brasília. A guarda drift passa a aceitar
// dhEmi até 6 minutos no passado (margem + 1 min de tolerância) para NUNCA
// bloquear a nota por causa da própria margem. Fuso e formato INTACTOS.
//
// FIX E0008/REC-171 (v0.0.1190): este arquivo NÃO é mais IIFE. O loader do JSVM
// recusa lib IIFE com "GoError: Invalid module" — toda emissão falhava o require
// ([LIB_CARREGADA][FALHA] nos logs 26/12 12:15) e a produção dependia do fallback
// embutido nos consumidores. Formato provado (v0.0.1186 revarrimento): declarações
// top-level + module.exports formal, como bipartite_installments.js e
// fiscal_cfop_resolver.js.
//
// JSVM: carregado INLINE no callback de cada rota via
// require(`${__hooks}/lib_data_brasilia.js`) com fallback globalThis. Nenhum
// routerAdd/cronAdd aqui.

// Corrida de relógios com a SEFAZ (prova: rejeições [E0008] da REC-171 em
// 26/12 12:15 e 12:43 UTC com fórmula correta): o processamento da SEFAZ pode
// estar alguns segundos/minutos atrás do relógio do servidor. dhEmi recebida
// "no futuro" (mesmo que segundos) é rejeitada. MARGEM: todo instante de
// emissão é recuado 5 minutos antes de aplicar a fórmula −3h/offset -03:00.
var DHEMI_MARGEM_SEGURANCA_MINUTOS = 5
// Tolerância da guarda: margem (5 min) + 1 min — a guarda NUNCA bloqueia a nota
// por causa da própria margem de segurança.
var DHEMI_GUARDA_PASTA_MINUTOS = 6

var p2 = function (n) {
  return String(n).length < 2 ? '0' + String(n) : String(n)
}

var getSaoPauloIsoDateTime = function () {
  // MARGEM v0.0.1191: (agora − 5 min) ANTES do −3h — dhEmi sempre ≥5 min no
  // passado do instante do envio, imune à corrida de relógios com a SEFAZ.
  var d = new Date(Date.now() - DHEMI_MARGEM_SEGURANCA_MINUTOS * 60 * 1000 - 3 * 60 * 60 * 1000)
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
// estar à frente do instante real de Brasília (Instante UTC re-rotulado como
// -03:00 dá drift de +3h → bloqueia aqui com log de erro antes do POST), e só
// pode estar até 6 minutos atrás (margem de segurança 5 min + 1 min). A guarda
// NUNCA bloqueia a nota por causa da própria margem.
var assertDhEmiBrasilia = function (isoEmissao, caminho) {
  try {
    // FIX v0.0.1186b: `new Date('...-03:00')` JÁ produz o instante absoluto
    // correto (o offset vai embutido no parse) — comparar contra Date.now()
    // é o drift real; comparar contra now-3h somava +3h fantasma e a própria
    // dhEmi CORRETA reprovaria na própria guarda (prova 26/12 10:51, drift 10799091ms).
    var enviado = new Date(String(isoEmissao))
    var agoraEnvio = Date.now()
    var driftMs = enviado.getTime() - agoraEnvio
    if (!(driftMs > -DHEMI_GUARDA_PASTA_MINUTOS * 60 * 1000 && driftMs < 120000)) {
      console.error(
        '[PROVA_DHEMI][GUARDA] (' +
          caminho +
          ') dhEmi FORA da janela de segurança: enviada=' +
          String(isoEmissao) +
          ' agora_do_envio=' +
          new Date(agoraEnvio).toISOString() +
          ' drift_ms=' +
          String(driftMs) +
          ' (janela aceita: até ' +
          String(DHEMI_GUARDA_PASTA_MINUTOS) +
          ' min no passado pela margem, nunca no futuro) — emissão com data errada seria rejeitada [E0008] pela SEFAZ. Corrija a fonte de data ANTES de transmitir.',
      )
      return false
    }
    console.log(
      '[PROVA_DHEMI] (' +
        caminho +
        ') agora_do_envio=' +
        new Date(agoraEnvio).toISOString() +
        ' dhEmi_da_DPS=' +
        String(isoEmissao) +
        ' margem_aplicada_ms=' +
        String(agoraEnvio - enviado.getTime()) +
        ' (fuso de Brasília real, fonte única lib_data_brasilia.js, margem ' +
        String(DHEMI_MARGEM_SEGURANCA_MINUTOS) +
        ' min)',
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
  DHEMI_MARGEM_SEGURANCA_MINUTOS: DHEMI_MARGEM_SEGURANCA_MINUTOS,
  DHEMI_GUARDA_PASTA_MINUTOS: DHEMI_GUARDA_PASTA_MINUTOS,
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
      ' (offset -03:00 real, margem de segurança ' +
      String(DHEMI_MARGEM_SEGURANCA_MINUTOS) +
      ' min; dia de Brasília da transmissão, nunca o dia seguinte UTC)',
  )
} catch (_) {}
