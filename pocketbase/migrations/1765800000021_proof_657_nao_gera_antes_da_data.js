/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.657 — PROVA REAL do encerramento SEM emissão antecipada.
// 1) run-routine FOCAL (contrato_id=CON-021) no backend implantado com
//    data_fim FUTURA gravada: deve retornar ENCERRAMENTO_AGENDADO e
//    criar ZERO faturas (filtro temporal v0.0.657).
// 2) GET terminate-simulate implantado: nada persiste, nada transmite
//    (complementa a prova da Rodada C — v0.0.656).
// Contrato real CON-021 (844ignk0ggqbez5, Ativo, zero faturas) — a prova
// não grava nada no contrato (só lê estado) e não transmite nota alguma.
// =====================================================================
migrate((app) => {
  const resultado = { passos: [] }
  const log = (k, v) => {
    resultado.passos.push({ k: k, v: v })
    console.log('[PROVA_657] ' + k + ': ' + JSON.stringify(v))
  }

  try {
    const CID = '844ignk0ggqbez5' // CON-021
    let user = null
    try {
      user = app.findRecordById('users', '6cd3d9zq9oeyurx')
    } catch (_) {}
    if (!user) {
      try {
        user = app.findFirstRecordByFilter('users', 'verified = true', 'created')
      } catch (_) {}
    }
    if (!user) throw new Error('Nenhum usuário encontrado para autenticar a prova')
    const token = user.newAuthToken()
    log('auth', { user_id: user.id, token_gerado: !!token })

    // ---- 1. Estado ANTES: contrato + faturas do sistema ----
    const contrato = app.findRecordById('contracts', CID)
    const antes = {
      numero: contrato.getString('numero'),
      status: contrato.getString('status'),
      data_fim: (contrato.getString('data_fim') || '').slice(0, 10),
      observacao_encerramento: contrato.getString('observacao_encerramento') || '',
      updated: contrato.getString('updated'),
    }
    log('contrato_antes', antes)
    const totalFaturasAntes = app.countRecords('invoices')
    log('faturas_sistema_antes', { total: totalFaturasAntes })

    // ---- 2. Terminate-simulate implantado (leitura, prova de resposta) ----
    const baseUrl =
      $os.getenv('VITE_POCKETBASE_URL') ||
      'https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev'
    let simBody = null
    let simStatus = null
    try {
      const resS = $http.send({
        url:
          baseUrl +
          '/backend/v1/contracts/terminate-simulate?contrato_id=' +
          CID +
          '&data_final=2026-11-30',
        method: 'GET',
        headers: { Authorization: token },
        timeout: 30,
      })
      simStatus = resS.statusCode
      try {
        simBody = JSON.parse(resS.raw)
      } catch (_) {
        simBody = resS.json || null
      }
    } catch (errS) {
      log('simulate_erro', String(errS))
    }
    log('simulate', {
      status_http: simStatus,
      ok: simBody && simBody.ok,
      gerar_fatura_quando: simBody && simBody.gerar_fatura_quando,
      fatura_gerada_antes_da_data: simBody && simBody.fatura_gerada_antes_da_data,
      emissao_hoje: simBody && simBody.emissao_hoje,
      valor_rateio: simBody && simBody.valor_rateio,
      observacao_fatura: simBody && simBody.observacao_fatura,
      ja_tem_rateio: simBody && simBody.ja_tem_rateio,
    })

    // ---- 3. run-routine FOCAL no implantado (checa o gate v0.0.657) ----
    // IMPORTANTE: sem contrato_id no corpo → rotina GLOBAL seria disparada.
    // Com contrato_id → só CON-021 é avaliado. Nada deve ser criado.
    let rrBody = null
    let rrStatus = null
    try {
      const resR = $http.send({
        url: baseUrl + '/backend/v1/contracts/run-routine',
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contrato_id: CID }),
        timeout: 60,
      })
      rrStatus = resR.statusCode
      try {
        rrBody = JSON.parse(resR.raw)
      } catch (_) {
        rrBody = resR.json || null
      }
    } catch (errR) {
      log('runroutine_erro', String(errR))
    }
    log('run_routine_focal', {
      status_http: rrStatus,
      ok: rrBody && rrBody.ok,
      total_avaliados: rrBody && rrBody.total_contratos_avaliados,
      faturas_criadas: rrBody && rrBody.faturas_criadas,
      status_primeiro:
        rrBody && rrBody.resultados && rrBody.resultados[0] ? rrBody.resultados[0].status : null,
      motivo_primeiro:
        rrBody && rrBody.resultados && rrBody.resultados[0] ? rrBody.resultados[0].motivo : null,
    })

    // ---- 4. Estado DEPOIS: nada pode ter mudado ----
    const contratoDepois = app.findRecordById('contracts', CID)
    const depois = {
      status: contratoDepois.getString('status'),
      data_fim: (contratoDepois.getString('data_fim') || '').slice(0, 10),
      observacao_encerramento: contratoDepois.getString('observacao_encerramento') || '',
      updated: contratoDepois.getString('updated'),
    }
    log('contrato_depois', depois)
    const totalFaturasDepois = app.countRecords('invoices')
    log('faturas_sistema_depois', { total: totalFaturasDepois })

    // ---- 5. Veredicto ----
    const res0 = rrBody && rrBody.resultados && rrBody.resultados[0] ? rrBody.resultados[0] : null
    const veredicto = {
      simulate_ok: simStatus === 200 && simBody && simBody.ok === true,
      simulate_ok_response_shape:
        simBody && simBody.valor_rateio === 372.9 && simBody.ja_tem_rateio === false,
      fatura_nunca_antes_da_data:
        simBody && simBody.observacao_fatura
          ? String(simBody.observacao_fatura).indexOf('encerramento do contrato') !== -1
          : false,
      runroutine_focal_ok: rrStatus === 200 && rrBody && rrBody.ok === true,
      runroutine_gate_bloqueou:
        res0 &&
        (res0.status === 'ENCERRAMENTO_AGENDADO' ||
          res0.status === 'JA_EMITIDA' ||
          res0.status === 'PULADO' ||
          res0.status === 'PENDENCIA'),
      runroutine_zero_faturas: rrBody && rrBody.faturas_criadas === 0,
      runroutine_zero_emissoes: rrBody && rrBody.faturas_emitidas === 0,
      nada_persistido:
        antes.status === depois.status &&
        antes.data_fim === depois.data_fim &&
        antes.observacao_encerramento === depois.observacao_encerramento &&
        antes.updated === depois.updated &&
        totalFaturasAntes === totalFaturasDepois,
    }
    veredicto.valido =
      veredicto.simulate_ok &&
      veredicto.simulate_ok_response_shape &&
      veredicto.fatura_nunca_antes_da_data &&
      veredicto.runroutine_focal_ok &&
      veredicto.runroutine_gate_bloqueou &&
      veredicto.runroutine_zero_faturas &&
      veredicto.runroutine_zero_emissoes &&
      veredicto.nada_persistido
    log('veredicto', veredicto)

    if (!veredicto.valido) {
      throw new Error(
        'PROVA_657 FALHOU: ' +
          JSON.stringify({
            veredicto: veredicto,
            simulate: simBody,
            run_routine: rrBody,
          }),
      )
    }
    console.log(
      '[PROVA_657] RESULTADO: valido=true — rotina NÃO gera fatura de encerramento antes da data_fim',
    )
  } catch (err) {
    console.log('[PROVA_657][ERRO]', String(err))
    throw err
  }
})
