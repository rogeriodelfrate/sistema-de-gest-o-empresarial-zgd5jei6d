// =====================================================================
// lib_rps_faixa_guard.js — TRAVA DE SALTO DE FAIXA RPS (v0.0.1095)
// =====================================================================
// Faixa 1600–1699 QUEIMADA no provedor (sequência anterior ao Portal
// Nacional da NFS-e, iniciado em 11/2026 — o sistema tentou 1683 e o
// provedor rejeitou). O contador em fiscal_settings.proximo_numero_nfse
// está no piso 94 (migration 1787100000060), então a trava é preventiva:
// entra em ação só quando o contador se aproximar da faixa queimada.
//
// REGRA:
//   - candidato < 1590: nada muda (incremental normal).
//   - candidato entre 1590 e 1699 (zona de aproximação, margem de 10):
//     salta para 1700 e grava de volta em fiscal_settings.
//   - candidato DENTRO de 1600–1699 (garantia dupla): também salta para
//     1700 — nunca sai número da faixa queimada.
//
// Consumidores (padrão JSVM v0.0.942 — handler isolado não enxerga
// globais top-level): require(__hooks + '/lib_rps_faixa_guard.js')
// INLINE no callback com fallback globalThis.__rpsFaixaGuard.
// SEM template literal, SEM spread — restrições JSVM.
// =====================================================================

function __aplicarTravaFaixaRps(app, candidato) {
  var n = Math.floor(Number(candidato) || 0)
  if (n <= 0) return { numero: n, saltou: false }

  // Zona de aproximação + faixa queimada (garantia dupla, um único teste).
  if (n >= 1590 && n <= 1699) {
    var novo = 1700
    try {
      var fs = app.findFirstRecordByFilter('fiscal_settings')
      if (fs) {
        // Só grava se ainda não estiver além (idempotente; nunca rebaixa).
        if ((fs.getInt('proximo_numero_nfse') || 0) < novo) {
          fs.set('proximo_numero_nfse', novo)
          app.save(fs)
          console.log(
            '[RPS_FAIXA_GUARD] Faixa 1600-1699 queimada — salto ' +
              n +
              ' -> 1700 gravado em fiscal_settings.',
          )
        }
      }
    } catch (errGuard) {
      // Mesmo se a gravação falhar, o número USADO nesta emissão já é 1700.
      console.error(
        '[RPS_FAIXA_GUARD] Falha ao gravar salto em fiscal_settings: ' + String(errGuard),
      )
    }
    return { numero: novo, saltou: true, de: n }
  }

  return { numero: n, saltou: false }
}

var __rpsFaixaGuard = { aplicarTravaFaixaRps: __aplicarTravaFaixaRps }

if (typeof globalThis !== 'undefined') {
  globalThis.__rpsFaixaGuard = __rpsFaixaGuard
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __rpsFaixaGuard
}
