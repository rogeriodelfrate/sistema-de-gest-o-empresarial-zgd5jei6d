// pocketbase/hooks/route_simulacao_numeracao_contratos.js
// GET /backend/v1/fiscal/simulacao-numeracao-contratos
// =====================================================================
// Prova ANTES de devolver o botão "Emitir notas dos contratos" (v0.0.1230).
// Lista contrato por contrato o numero_rps (DPS) que cada fatura levaria,
// RESERVANDO NADA: é uma simulação somente-leitura — nenhum contador avança,
// nenhum registro é gravado, nenhuma transmissão ocorre.
//
// Fonte da numeração = a MESMA da emissão real: lib_numeracao_dps.js
// (fiscal_settings.proximo_numero_nfse, ajuste manual de 25/12: 96 → 96, 97, 98...).
// Nenhum caminho da simulação lê serie_rps velha ou ultimo_numero_nfse_autorizado.
// =====================================================================

routerAdd('GET', '/backend/v1/fiscal/simulacao-numeracao-contratos', (e) => {
  const app = e.app
  var log = []

  function num(v, def) {
    const n = Number(v)
    return isFinite(n) ? n : def || 0
  }
  function str(v, def) {
    if (v === null || v === undefined) return def || ''
    return String(v)
  }

  // ---------------------------------------------------------------
  // fiscal_settings + resolver DA LIB (mesma fonte da emissão real)
  // ---------------------------------------------------------------
  var fs = null
  try {
    fs = app.findFirstRecordByFilter('fiscal_settings', 'singleton_key != ""')
  } catch (errFs) {
    return e.json(500, { error: 'fiscal_settings não encontrado: ' + errFs })
  }
  // ---------------------------------------------------------------
  // CARREGAMENTO DA LIB — require INLINE com template literal (padrão
  // JSVM provado v0.0.942/v0.0.1182: concatenação __hooks+'...' dá
  // "Invalid module"; globalThis sozinho não é garantia entre callbacks).
  // A v0.0.1230 lia globalThis direto — se a lib não tiver sido carregada
  // por outro arquivo, isso estoura TypeError silencioso ou 500 genérico.
  // REGRA DO USUÁRIO (v0.0.1218): se a lib não carregar, ERRO DURO —
  // NUNCA fallback silencioso para outra fonte de numeração.
  // ---------------------------------------------------------------
  var __errReqLibSim = ''
  var __libNumDpsSim = null
  try {
    __libNumDpsSim = require(`${__hooks}/lib_numeracao_dps.js`)
  } catch (errReqLibSim) {
    __errReqLibSim = String(
      errReqLibSim && errReqLibSim.message ? errReqLibSim.message : errReqLibSim,
    )
  }
  if (!__libNumDpsSim && typeof globalThis !== 'undefined') {
    __libNumDpsSim = globalThis.__numeracaoDps || null
  }
  if (!__libNumDpsSim || !__libNumDpsSim.resolverProximoDpsNfse) {
    console.error(
      '[PROVA_NUMERACAO] (simulacao contratos) ERRO DURO: lib_numeracao_dps.js NAO carregou (require inline + globalThis falharam' +
        (__errReqLibSim ? ': ' + __errReqLibSim : '') +
        ') — simulacao abortada, sem fallback silencioso de numeracao.',
    )
    return e.json(500, {
      error:
        'lib_numeracao_dps.js não carregou — simulação abortada (nunca fallback silencioso na numeração)',
      detalhe: __errReqLibSim,
    })
  }
  console.log(
    '[LIB_CARREGADA] lib_numeracao_dps.js (simulacao contratos) — fonte: fiscal_settings.proximo_numero_nfse',
  )
  const numeracao = __libNumDpsSim.resolverProximoDpsNfse(app, fs)
  const refManual = num(fs.get('proximo_numero_nfse'))

  // A emissão real, numeração = referência + 1 (95 → 96). A simulação lista
  // esta sequência 96, 97, 98... CONTRA A REFERÊNCIA — sem avançar nada.
  const proximoTransmitir = numeracao.aplicavel ? numeracao.proximoTransmitir : 0
  const serieDps = num(fs.get('serie_nfse')) || 1

  // ---------------------------------------------------------------
  // Contratos ativos com faturas de serviço aptas (mesmos gatilhos da rotina)
  // ---------------------------------------------------------------
  let contratos = []
  try {
    contratos = app.findRecordsByFilter('contracts', 'status = "Ativo"', 'numero', 500, 0)
  } catch (errC) {
    return e.json(500, { error: 'contracts: ' + errC })
  }

  const linhas = []
  let seq = proximoTransmitir
  for (let i = 0; i < contratos.length; i++) {
    const c = contratos[i]
    let invs = []
    try {
      invs = app.findRecordsByFilter(
        'invoices',
        'contrato_id = {:cid} && tipo = "servico" && status = "Emitida" && status_servico = "Erro"',
        '-created',
        50,
        0,
        { cid: c.id },
      )
    } catch (errI) {
      invs = []
    }
    for (let j = 0; j < invs.length; j++) {
      const inv = invs[j]
      const numeroDpsPrevisto = seq
      linhas.push({
        contrato: str(c.get('numero')),
        contrato_id: c.id,
        fatura: str(inv.get('numero')),
        fatura_id: inv.id,
        ref: str(inv.get('numero_provedor')),
        status_atual: str(inv.get('status')),
        status_servico_atual: str(inv.get('status_servico')),
        numero_rps_velho_reservado: num(inv.get('numero_rps')),
        serie_rps_velha: str(inv.get('serie_rps')),
        serie_rps_ou_serieDps: serieDps,
        numero_rps_previsto: numeroDpsPrevisto,
        fonte: 'fiscal_settings.proximo_numero_nfse (lib_numeracao_dps)',
      })
      seq = seq + 1
    }
  }

  log.push(
    '[PROVA_NUMERACAO] (simulacao contratos) referencia=' +
      refManual +
      ' -> 1a a transmitir=' +
      proximoTransmitir +
      '; faturas listadas=' +
      linhas.length,
  )
  console.log(log.join(' '))

  return e.json(200, {
    simulacao: true,
    somente_leitura: true,
    aviso:
      'Nada é gravado, nada transmite, nenhum contador avança nesta chamada — espelho do que cada fatura LEVARIA.',
    fonte: {
      proximo_numero_nfse: refManual,
      ajuste_manual_em: str(fs.get('numeracao_ajuste_manual_em')),
      proximo_transmitir: proximoTransmitir,
      origem: numeracao.origem,
      aplicavel: numeracao.aplicavel,
    },
    sequencia_projetada: {
      primeira: proximoTransmitir,
      ultima: seq > 0 && linhas.length > 0 ? seq - 1 : 0,
      total_faturas: linhas.length,
    },
    faturas: linhas,
    notas_fiscais:
      'Nenhuma transmitida (emissão é SEMPRE manual; a rotina reserva/avança apenas na emissão real, via lib_numeracao_dps).',
  })
})
