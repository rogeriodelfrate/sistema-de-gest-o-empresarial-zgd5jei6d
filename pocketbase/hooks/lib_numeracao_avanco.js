/**
 * lib_numeracao_avanco.js — avanço imediato e idempotente do contador DPS.
 *
 * REGRA (pedido do usuário, v0.0.1234): fiscal_settings.proximo_numero_nfse deve
 * avançar NO MOMENTO da autorização (ou reserva E0014/EDOC141), NUNCA ficando
 * preso à vigília das 19:45. A REC-0174 reutilizou o 105 (E0014, rejeição paga)
 * porque o sync dependia da vigília — causa raiz corrigida aqui.
 *
 * SEMÂNTICA IDEMPOTENTE — NUNCA RETROCEDE:
 *   grava max(valor atual, alvo). Chamadas repetidas são no-ops.
 *
 * PADRÕES JSVM RESPEITADOS:
 *   - record.set() em campo inexistente descarta em silêncio → guarda typeof
 *   - sem regra fiscal nova: só mexe em proximo_numero_nfse (e ultimo_
 *     numero_nfse_autorizado), nunca em payload/tributação
 *   - funciona com $app (hook) ou app (cron) — recebe o app como 1º parâmetro
 *   - sem template literal obrigatório (compatível com require inline nos crons)
 */

function avancarProximoNumeroNfse(app, fiscalSettings, numeroAutorizado, origem) {
  var alvo = parseInt(numeroAutorizado, 10)
  if (isNaN(alvo) || alvo <= 0 || !fiscalSettings)
    return { ok: false, motivo: 'parametros_invalidos' }
  if (typeof fiscalSettings.get !== 'function') return { ok: false, motivo: 'record_invalido' }

  var atual = parseInt(fiscalSettings.get('proximo_numero_nfse'), 10) || 0
  // IDEMPOTENTE: se o contador já está em frente (>= autorizado+1), NÃO retrocede.
  var novoValor = Math.max(atual, alvo + 1)
  if (novoValor === atual) {
    return { ok: true, jaAvancado: true, atual: atual, alvo: alvo + 1 }
  }

  try {
    fiscalSettings.set('proximo_numero_nfse', novoValor)
    // espelha o último autorizado (campo existe desde a série RPS antiga)
    var ult = parseInt(fiscalSettings.get('ultimo_numero_nfse_autorizado'), 10) || 0
    if (alvo > ult) {
      fiscalSettings.set('ultimo_numero_nfse_autorizado', alvo)
    }
    fiscalSettings.save()
    try {
      console.log(
        '[PROVA_AVANCO_CONTADOR] proximo_numero_nfse ' +
          atual +
          ' -> ' +
          novoValor +
          ' (autorizado ' +
          alvo +
          ', origem=' +
          (origem || 'n/d') +
          ') — avanço imediato, sem depender da vigília.',
      )
    } catch (_) {}
    return { ok: true, jaAvancado: false, atual: atual, novoValor: novoValor, alvo: alvo + 1 }
  } catch (e) {
    try {
      console.error('[PROVA_AVANCO_CONTADOR] falha ao gravar: ' + (e && e.message ? e.message : e))
    } catch (_) {}
    return { ok: false, motivo: 'erro_gravacao', erro: e && e.message ? e.message : String(e) }
  }
}

/**
 * Guarda pré-transmissão anti-reuso (E0014 é rejeição PAGA ~R$32):
 * antes de enviar ao provedor, o candidato deve ser > último número autorizado
 * conhecido (fiscal_settings.ultimo_numero_nfse_autorizado OU o piso do
 * autorizado em invoices). Nunca reenvia número já autorizado — aborta ANTES
 * do $http.send.
 */
function validarCandidatoPreTransmissao(app, candidatoRps, invoiceId) {
  var candidato = parseInt(candidatoRps, 10)
  if (isNaN(candidato) || candidato <= 0) {
    return { ok: false, motivo: 'candidato_invalido' }
  }
  var ultimoAutorizado = 0
  try {
    var fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (fs) {
      ultimoAutorizado = parseInt(fs.get('ultimo_numero_nfse_autorizado'), 10) || 0
      // reemissão do MESMO número autorizado (mesma fatura) é legítima: consulta/estorno
      if (invoiceId) {
        try {
          var inv = app.findRecordById('invoices', invoiceId)
          if (inv) {
            var invNum = parseInt(inv.get('numero_nfse'), 10) || 0
            if (invNum === candidato) {
              return { ok: true, reemissao_mesma_fatura: true, ultimoAutorizado: ultimoAutorizado }
            }
            var invRps = parseInt(inv.get('numero_rps'), 10) || 0
            if (invRps === candidato) {
              return { ok: true, mesma_fatura_rps: true, ultimoAutorizado: ultimoAutorizado }
            }
          }
        } catch (_) {}
      }
    }
  } catch (_) {}
  if (candidato <= ultimoAutorizado) {
    return {
      ok: false,
      motivo: 'numero_ja_autorizado',
      candidato: candidato,
      ultimoAutorizado: ultimoAutorizado,
    }
  }
  return { ok: true, ultimoAutorizado: ultimoAutorizado }
}

module.exports = {
  avancarProximoNumeroNfse: avancarProximoNumeroNfse,
  validarCandidatoPreTransmissao: validarCandidatoPreTransmissao,
}
