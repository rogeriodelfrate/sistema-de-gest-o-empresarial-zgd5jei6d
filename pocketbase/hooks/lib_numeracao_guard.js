// =====================================================================
// lib_numeracao_guard.js — GUARDA CENTRAL DO CONTADOR DE DPS (NFS-e)
// =====================================================================
// REGRA ESTRUTURAL (acordo com o usuário, 12/2026):
//   "NUMERAÇÃO DE DPS AJUSTADA MANUALMENTE PELO USUÁRIO NUNCA PODE SER
//    SOBRESCRITA POR AUTOMAÇÕES."
//
// Implementação: TODA escrita automática em
// fiscal_settings.proximo_numero_nfse passa por esta guarda e SÓ PODE
// AVANÇAR o contador — não importa como o valor atual chegou lá.
//   - novo > anterior: escrita EXECUTADA (avanço por emissão autorizada
//     continua normal — comportamento preservado).
//   - novo < anterior: BLOQUEADA — o valor vigente vence (ajuste manual
//     ou qualquer avanço anterior); automação (reserva de RPS,
//     renumeração E0014, conciliação de rejeição REC-0034,
//     sincronização pós-consulta) NUNCA reduz o contador.
//   - novo <= 0 ou falha de gravação: BLOQUEADA, contador mantido.
//
// Toda tentativa — EXECUTADA, SEM_ALTERACAO ou BLOQUEADA — registra log
// com prefixo PROVA_NUMERACAO_ contendo origem (quem escreveu), valor
// anterior, valor novo e motivo.
//
// Consumidores (padrão JSVM provado v0.0.942/v0.0.1182/v0.0.1186 — handler
// isolado não enxerga globais top-level): require DEVE ser template literal
// INLINE dentro do callback — require(`${__hooks}/lib_numeracao_guard.js`) —
// com fallback globalThis.__numeracaoGuard. Concatenação (__hooks + '/...')
// NÃO é reconhecida pelo loader do JSVM ("Invalid module").
// OBSERVAÇÃO v0.0.1186: comentário corrigido — a lógica validada desta guarda
// permanece INTACTA (só documentação).
// =====================================================================

function __protegerEscritaProximoNumeroNfse(app, fs, novoValor, origem, motivo) {
  var anterior = 0
  var novo = Math.floor(Number(novoValor) || 0)
  try {
    anterior = fs.getInt('proximo_numero_nfse') || 0
  } catch (errLeitura) {
    anterior = 0
  }

  // Valor inválido: nada é gravado, contador mantido.
  if (novo <= 0) {
    console.log(
      '[PROVA_NUMERACAO_] BLOQUEADA | origem=' +
        origem +
        ' | anterior=' +
        anterior +
        ' | novo=' +
        String(novoValor) +
        ' | motivo=' +
        motivo +
        ' | (valor inválido <= 0 — contador mantido)',
    )
    return { executada: false, valor: anterior, anterior: anterior }
  }

  // REDUÇÃO: BLOQUEADA. O valor vigente do contador (incluído o ajuste
  // manual do usuário) vence — automação nunca escreve valor menor.
  if (novo < anterior) {
    console.log(
      '[PROVA_NUMERACAO_] BLOQUEADA | origem=' +
        origem +
        ' | anterior=' +
        anterior +
        ' | novo=' +
        novo +
        ' | motivo=' +
        motivo +
        ' | (ajuste manual vence: automação NUNCA reduz proximo_numero_nfse)',
    )
    return { executada: false, valor: anterior, anterior: anterior }
  }

  try {
    if (novo !== anterior) {
      fs.set('proximo_numero_nfse', novo)
      app.save(fs)
      console.log(
        '[PROVA_NUMERACAO_] EXECUTADA | origem=' +
          origem +
          ' | anterior=' +
          anterior +
          ' | novo=' +
          novo +
          ' | motivo=' +
          motivo,
      )
    } else {
      console.log(
        '[PROVA_NUMERACAO_] SEM_ALTERACAO | origem=' +
          origem +
          ' | anterior=' +
          anterior +
          ' | novo=' +
          novo +
          ' | motivo=' +
          motivo,
      )
    }
  } catch (errSave) {
    console.error(
      '[PROVA_NUMERACAO_] FALHA_GRAVACAO | origem=' +
        origem +
        ' | anterior=' +
        anterior +
        ' | novo=' +
        novo +
        ' | motivo=' +
        motivo +
        ' | erro=' +
        String(errSave && errSave.message ? errSave.message : errSave),
    )
    return { executada: false, valor: anterior, anterior: anterior }
  }
  return { executada: true, valor: novo, anterior: anterior }
}

var __numeracaoGuard = {
  protegerEscritaProximoNumeroNfse: __protegerEscritaProximoNumeroNfse,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__numeracaoGuard = __numeracaoGuard
}
module.exports = __numeracaoGuard
console.log('[LIB_CARREGADA] lib_numeracao_guard.js | via require')
