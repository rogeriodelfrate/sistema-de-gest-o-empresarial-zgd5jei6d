// =====================================================================
// lib_numeracao_dps.js — RESOLUÇÃO DO PRÓXIMO DPS DE NFS-e (serviço)
// =====================================================================
// REGRA DO USUÁRIO (fechamento v0.0.1218 — semântica única do contador):
//   fiscal_settings.proximo_numero_nfse é o PRÓXIMO NÚMERO LIVRE a
//   transmitir. O ajuste manual de 25/12 gravou 96 exatamente porque a
//   última DPS autorizada foi a 95 (REC-171/REC-170-SRV) — provado no
//   banco: numero_nfse=95 é a maior DPS autorizada, e a sequência real
//   das faturas acompanha o campo (RPS 90 → numero_nfse 90, etc.).
//
// Portanto:
//   - COM ajuste manual gravado (numeracao_ajuste_manual): o candidato a
//     transmitir É o valor do contador (96 → transmite 96).
//   - A reserva atômica do chamador grava candidato + 1 no contador — a
//     emissão seguinte transmite 97, depois 98. Contagem segue dali.
//   - Se o usuário gravar nova referência (ex.: 200), a próxima transmite
//     200 e a contagem segue (201, 202...).
//   - SEM ajuste manual válido: mesmo comportamento — contador = próximo a
//     transmitir (o fluxo de reserva/max/piso dos chamadores fica intacto,
//     e a lib devolve aplicavel=false só para o chamador logar a origem).
//
// HISTÓRICO DO DEFEITO CORRIGIDO AQUI (v0.0.1165 → v0.0.1218): a versão
// anterior tratava o contador como "última DPS usada" e somava +1
// (96 → transmitiria 97), criando gap permanente de +1 em CADA emissão e
// contradizendo o valor que o usuário digitou. Era o último ponto vivo da
// divergência de numeração (o 1692/E0041 já foi eliminado nas rodadas
// anteriores: require inline + ajuste manual vence + faixa-guard).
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

  // Sem registro de ajuste manual (ou sem referência positiva): o chamador
  // usa o fluxo anterior — que tem a MESMA semântica (contador = próximo a
  // transmitir). A lib só marca a origem.
  if (!houveAjuste || refManual <= 0) {
    console.log(
      '[PROVA_NUMERACAO] (resolver) SEM ajuste manual válido (bool=' +
        String(houveAjuste) +
        ', ref=' +
        refManual +
        ') — contador proximo_numero_nfse é o próximo a transmitir (fluxo anterior).',
    )
    return {
      aplicavel: false,
      proximoTransmitir: refManual,
      referencia: refManual,
      origem: 'fluxo_anterior',
    }
  }

  // REGRA: o contador É o próximo número livre a transmitir (96 → 96).
  // A reserva do chamador grava candidato + 1 — a contagem segue (97, 98...).
  var proximoTransmitir = refManual
  console.log(
    '[PROVA_NUMERACAO] (resolver) AJUSTE MANUAL ativo (gravado em ' +
      (dataAjuste || '(sem data)') +
      '): contador=' +
      refManual +
      ' -> PROXIMO DPS A TRANSMITIR=' +
      proximoTransmitir +
      ' (contagem segue: ' +
      (proximoTransmitir + 1) +
      ', ' +
      (proximoTransmitir + 2) +
      ', ...). Nenhum piso/max de registros prevalece sobre esta referência.',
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
