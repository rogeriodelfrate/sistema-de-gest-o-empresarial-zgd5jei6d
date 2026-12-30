// =====================================================================
// lib_rps_faixa_guard.js — TRAVA DE SALTO DE FAIXA RPS (v0.0.1247)
// =====================================================================
// Faixa 1600–1699 QUEIMADA no provedor (sequência anterior ao Portal
// Nacional da NFS-e, iniciado em 11/2026 — o sistema tentou 1683 e o
// provedor rejeitou).
//
// REGRA v0.0.1247 (regra do usuário: "só AUTORIZAÇÃO consome DPS" —
// nenhuma gravação em fiscal_settings ANTES da transmissão):
//   - candidato FORA de 1600–1699: no-op — o candidato passa intacto
//     (ex.: 107), SEM tocar em fiscal_settings.
//   - candidato DENTRO de 1600–1699 (exceto oficiais 1609/1633/1675/1678):
//     a função NÃO grava NADA em fiscal_settings — apenas informa o salto;
//     o CHAMADOR reserva a DPS nova (max do contador real + 1) e usa no
//     payload. fiscal_settings só é gravado DEPOIS da AUTORIZAÇÃO
//     (gancho de avanço pós-autorização, intocado).
//
// Consumidores (padrão JSVM provado v0.0.942/v0.0.1182/v0.0.1186 — handler
// isolado não enxerga globais top-level): require DEVE ser template literal
// INLINE dentro do callback — require(`${__hooks}/lib_rps_faixa_guard.js`) —
// com fallback globalThis.__rpsFaixaGuard. Concatenação (__hooks + '/...')
// NÃO é reconhecida pelo loader do JSVM ("Invalid module").
// =====================================================================

function __aplicarTravaFaixaRps(app, candidato) {
  var n = Math.floor(Number(candidato) || 0)
  if (n <= 0) return { numero: n, saltou: false }

  // Zona de aproximação + faixa queimada (garantia dupla, um único teste).
  if (n >= 1590 && n <= 1699) {
    console.log(
      '[RPS_FAIXA_GUARD] Candidato ' +
        n +
        ' está na faixa 1600-1699 queimada — SALTO APENAS INFORMADO: NENHUMA escrita em fiscal_settings pré-transmissão (contador só avança pós-AUTORIZAÇÃO); o chamador reserva a DPS nova no payload.',
    )
    return { numero: n, saltou: true, de: n }
  }

  return { numero: n, saltou: false }
}

var __rpsFaixaGuard = { aplicarTravaFaixaRps: __aplicarTravaFaixaRps }

if (typeof globalThis !== 'undefined') {
  globalThis.__rpsFaixaGuard = __rpsFaixaGuard
}
module.exports = __rpsFaixaGuard
console.log('[LIB_CARREGADA] lib_rps_faixa_guard.js | via require')
