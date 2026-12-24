// =====================================================================
// lib_numeracao_dps.js — RESOLUÇÃO DO PRÓXIMO DPS DE NFS-e (serviço)
// =====================================================================
// REGRA DO USUÁRIO (21/12/2026, v0.0.1165+):
//   "O sistema permitiu entrar manualmente com o número da última DPS, mas
//    não assumiu a contagem automática a partir dela. Ajuste a regra, para
//    aceitar a inserção manual, mas continue contando a partir dela.
//    A próxima tem que ser a 96. E se eu quiser mudar pra 200, a próxima
//    tem que ser 201. E se eu mudar de novo, segue a contagem a partir da
//    nova referência."
//
// Portanto:
//   - fiscal_settings.proximo_numero_nfse é a REFERÊNCIA (a "última DPS"
//     informada pelo usuário no ajuste manual).
//   - O número que a próxima emissão TRANSMITE é referência + 1.
//   - A reserva atômica grava referência + 2 no contador (a próxima
//     emissão seguinte transmite referência + 2) — a contagem segue dali.
//   - Quando o usuário grava uma NOVA referência (bool numeracao_ajuste_manual
//     + data numeracao_ajuste_manual_em), a contagem recomeça dela.
//   - SEM ajuste manual gravado: comportamento anterior (o contador é o
//     próximo a transmitir, fallback — nada muda no fluxo sem referência).
//
// A emissão SEMPRE lê o campo de ajuste manual quando existir; a contagem
// por registros/piso é só fallback quando não há referência manual.
// =====================================================================

function __resolverProximoDpsNfse(app, fs) {
  var refManual = 0
  var houveAjuste = false
  var dataAjuste = ''
  try {
    houveAjuste = fs.getBool('numeracao_ajuste_manual') || false
  } catch (_) {
    houveAjuste = false
  }
  try {
    dataAjuste = String(fs.getDateTimeString('numeracao_ajuste_manual_em') || '')
  } catch (_) {
    dataAjuste = ''
  }
  try {
    refManual = fs.getInt('proximo_numero_nfse') || 0
  } catch (_) {
    refManual = 0
  }

  // Fallback estrutural: sem registro de ajuste manual (ou sem referência
  // positiva), a emissão NÃO parte daqui — quem decide é o fluxo antigo
  // (contador por piso local). A lib só vence COM referência manual gravada.
  if (!houveAjuste || refManual <= 0) {
    console.log(
      '[PROVA_NUMERACAO] (resolver) SEM ajuste manual válido (bool=' +
        String(houveAjuste) +
        ', ref=' +
        refManual +
        ') — numeração resolve pelo fluxo anterior (contador = próximo a transmitir).',
    )
    return {
      aplicavel: false,
      proximoTransmitir: 0,
      referencia: refManual,
      origem: 'fluxo_anterior',
    }
  }

  // REGRA: referência manual é a ÚLTIMA DPS informada; a próxima a
  // transmitir é referência + 1 (95 → 96; 200 → 201).
  var proximoTransmitir = refManual + 1
  console.log(
    '[PROVA_NUMERACAO] (resolver) AJUSTE MANUAL ativo (gravado em ' +
      (dataAjuste || '(sem data)') +
      '): referencia=' +
      refManual +
      ' -> PROXIMO DPS A TRANSMITIR=' +
      proximoTransmitir +
      ' (contagem segue: ' +
      (proximoTransmitir + 1) +
      ', ' +
      (proximoTransmitir + 2) +
      ', ...). Nenhuma contagem de registros/piso prevalece sobre esta referência.',
  )
  return {
    aplicavel: true,
    proximoTransmitir: proximoTransmitir,
    referencia: refManual,
    origem: 'ajuste_manual',
  }
}

var __numeracaoDps = {
  resolverProximoDpsNfse: __resolverProximoDpsNfse,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__numeracaoDps = __numeracaoDps
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __numeracaoDps
}
