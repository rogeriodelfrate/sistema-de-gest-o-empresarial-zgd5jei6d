// route_prova_dhemi.js — PROVA EM SIMULAÇÃO da fonte de data de Brasília
// ([PROVA_DHEMI], fix v0.0.1186 da REC-171). NÃO transmite nota: apenas exercita
// (1) o require da lib_data_brasilia.js no formato provado (template literal
// inline `${__hooks}/...`), (2) o catch LOGADO ([LIB_CARREGADA][FALHA]) e
// (3) o fallback embutido (fórmula canônica v0.0.1128/1159) — o mesmo bloco dos
// 3 caminhos de emissão (route_provider_emit.js, cron_invoices.js,
// route_nfse_substitutiva_v2.js). NÃO é o arquivo antigo de simulação (intocado).
//
// GET /backend/v1/fiscal/prova-dhemi — read-only, sem dados fiscais na resposta.

routerAdd('GET', '/backend/v1/fiscal/prova-dhemi', (e) => {
  // 1) CARGA DA LIB — formato provado: template literal INLINE no callback.
  var fonte = null
  var via = ''
  try {
    fonte = require(`${__hooks}/lib_data_brasilia.js`)
    via = 'require template literal inline'
    console.log('[LIB_CARREGADA] lib_data_brasilia.js (route_prova_dhemi)')
  } catch (errProva) {
    // Mesma tratativa dos 3 caminhos de emissão: causa real LOGADA.
    console.error('[LIB_CARREGADA][FALHA] lib_data_brasilia.js: ' + String(errProva))
    var gProva = typeof globalThis !== 'undefined' ? globalThis.__libDataBrasilia : null
    if (gProva) {
      fonte = gProva
      via = 'globalThis fallback'
    } else {
      // 2) FALLBACK EMBUTIDO (fórmula canônica provada — idêntica à da lib):
      // instante − 3h montado campo a campo em UTC com offset -03:00.
      console.warn(
        '[PROVA_DHEMI][FALLBACK] usando fórmula embutida (lib não carregou: ' +
          String(errProva) +
          ')',
      )
      var p2Fb = function (n) {
        return String(n).length < 2 ? '0' + String(n) : String(n)
      }
      fonte = {
        getSaoPauloIsoDateTime: function () {
          var dFb = new Date(Date.now() - 3 * 60 * 60 * 1000)
          return (
            dFb.getUTCFullYear() +
            '-' +
            p2Fb(dFb.getUTCMonth() + 1) +
            '-' +
            p2Fb(dFb.getUTCDate()) +
            'T' +
            p2Fb(dFb.getUTCHours()) +
            ':' +
            p2Fb(dFb.getUTCMinutes()) +
            ':' +
            p2Fb(dFb.getUTCSeconds()) +
            '-03:00'
          )
        },
        assertDhEmiBrasilia: function (isoEmissao, caminho) {
          // FIX v0.0.1186b: `new Date('...-03:00')` JÁ embute o offset no parse —
          // comparar contra Date.now() é o drift real (now-3h somava +3h fantasma).
          var enviadoFb = new Date(String(isoEmissao))
          var driftFb = enviadoFb.getTime() - Date.now()
          if (!(driftFb > -120000 && driftFb < 120000)) {
            console.error(
              '[PROVA_DHEMI][GUARDA] (' +
                caminho +
                ') dhEmi FORA do instante real de Brasília (fallback embutido): drift_ms=' +
                String(driftFb),
            )
            return false
          }
          console.log(
            '[PROVA_DHEMI] (' +
              caminho +
              ') dhEmi válida: ' +
              String(isoEmissao) +
              ' (fuso de Brasília real, fórmula embutida)',
          )
          return true
        },
        __fallbackEmbutido: true,
      }
      via = 'fallback embutido'
    }
  }

  // 3) GUARDA + PROVA: dhEmi gerada pela fonte resolvida, validada com drift ±2 min.
  var dhemi = fonte.getSaoPauloIsoDateTime()
  var guardaOk = fonte.assertDhEmiBrasilia(dhemi, 'prova-dhemi (simulação, sem transmissão)')
  var driftOk = guardaOk === true
  console.log(
    '[PROVA_DHEMI] (prova-dhemi) dhEmi da DPS seria: ' +
      dhemi +
      ' | fonte=' +
      via +
      ' | guarda_ok=' +
      driftOk,
  )

  return e.json(200, {
    ok: driftOk,
    dhemi_brasilia: dhemi,
    fonte: via,
    fallback_embutido: fonte.__fallbackEmbutido === true,
    lib_carregada: fonte.__fallbackEmbutido !== true,
    guarda_drift_2min_ok: driftOk,
    prova:
      'Nenhuma nota transmitida — apenas a fonte de data foi exercitada (mesmo bloco dos 3 caminhos de emissão).',
  })
})
