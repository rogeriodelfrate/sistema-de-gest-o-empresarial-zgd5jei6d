/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.656 — PROVA REAL do rateio de encerramento (Rodada C), SEM transmitir.
// Chama a rota GET /backend/v1/contracts/terminate-simulate IMPLANTADA
// (mesma auth do frontend: token de usuário via newAuthToken), para o
// contrato real ATIVO CON-021 (id 844ignk0ggqbez5, valor_mensal 372.89,
// ZERO faturas vinculadas — nada a perder). A rota é LEITURA apenas.
// Depois reconfirma: contrato segue Ativo, data_fim inalterado, nenhuma
// fatura REC nova criada.
// =====================================================================
migrate((app) => {
  const resultado = { passos: [] }
  const log = (k, v) => {
    resultado.passos.push({ k: k, v: v })
    console.log('[PROVA_RATEIO] ' + k + ': ' + JSON.stringify(v))
  }

  try {
    // ---- 0. Usuário real para autenticar como o frontend faz ----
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

    // ---- 1. Estado ANTES do contrato CON-021 ----
    const contrato = app.findRecordById('contracts', '844ignk0ggqbez5')
    const antes = {
      numero: contrato.getString('numero'),
      status: contrato.getString('status'),
      data_fim: (contrato.getString('data_fim') || '').slice(0, 10),
      observacao_encerramento: contrato.getString('observacao_encerramento') || '',
      valor_mensal: contrato.getFloat('valor_mensal'),
      valor_locacao_mensal: contrato.getFloat('valor_locacao_mensal'),
      updated: contrato.getString('updated'),
    }
    log('contrato_antes', antes)

    const faturasAntes = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "844ignk0ggqbez5"',
      '-created',
      200,
      0,
    )
    const totalFaturasSistemaAntes = app.countRecords('invoices')
    log('faturas_antes', {
      do_contrato: faturasAntes.length,
      total_sistema: totalFaturasSistemaAntes,
    })

    // ---- 2. Chamadas GET ao backend implantado (dry-run, sem persistir) ----
    const baseUrl =
      $os.getenv('VITE_POCKETBASE_URL') ||
      'https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev'
    const datas = ['2026-11-30', '2026-11-15']
    const simulacoes = []

    for (let i = 0; i < datas.length; i++) {
      const dataFinal = datas[i]
      let res = null
      let body = null
      let erro = ''
      try {
        res = $http.send({
          url:
            baseUrl +
            '/backend/v1/contracts/terminate-simulate?contrato_id=844ignk0ggqbez5&data_final=' +
            dataFinal,
          method: 'GET',
          headers: { Authorization: token },
          timeout: 30,
        })
        try {
          body = JSON.parse(res.raw)
        } catch (_) {
          body = res.json || null
        }
      } catch (err) {
        erro = String(err)
      }
      simulacoes.push({
        data_final: dataFinal,
        status_http: res ? res.statusCode : null,
        erro: erro,
        ok: body && body.ok,
        contrato_numero: body && body.contrato ? body.contrato.numero : null,
        status_contrato: body && body.contrato ? body.contrato.status : null,
        valor_mensal: body ? body.valor_mensal : null,
        dias_no_mes: body ? body.dias_no_mes : null,
        dias_considerados: body ? body.dias_considerados : null,
        valor_rateio: body ? body.valor_rateio : null,
        observacao_fatura: body ? body.observacao_fatura : null,
        faturas_futuras_pendentes: body ? body.faturas_futuras_pendentes : null,
        ja_tem_rateio: body ? body.ja_tem_rateio : null,
        avisos: body ? body.avisos : null,
        raw_erro: body && body.error ? body.error : '',
      })
    }
    log('simulacoes', simulacoes)

    // ---- 3. Conferência manual do cálculo esperado ----
    const vm = Math.round(antes.valor_mensal * 100) / 100
    const esperados = datas.map((d) => {
      const partes = d.split('-').map((v) => parseInt(v, 10))
      const diasNoMes = new Date(Date.UTC(partes[0], partes[1], 0)).getUTCDate()
      const diario = Math.round((vm / diasNoMes) * 100) / 100
      const rateio = Math.round(diario * partes[2] * 100) / 100
      return {
        data_final: d,
        valor_mensal: vm,
        dias_no_mes: diasNoMes,
        dias_considerados: partes[2],
        diario: diario,
        rateio_esperado: rateio,
      }
    })
    log('calculo_manual_esperado', esperados)

    // ---- 4. Estado DEPOIS: nada pode ter mudado ----
    const contratoDepois = app.findRecordById('contracts', '844ignk0ggqbez5')
    const faturasDepois = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "844ignk0ggqbez5"',
      '-created',
      200,
      0,
    )
    const totalFaturasSistemaDepois = app.countRecords('invoices')
    const depois = {
      status: contratoDepois.getString('status'),
      data_fim: (contratoDepois.getString('data_fim') || '').slice(0, 10),
      observacao_encerramento: contratoDepois.getString('observacao_encerramento') || '',
      updated: contratoDepois.getString('updated'),
      faturas_do_contrato: faturasDepois.length,
      total_faturas_sistema: totalFaturasSistemaDepois,
    }
    log('contrato_depois', depois)

    const integridade = {
      status_inalterado: antes.status === depois.status,
      data_fim_inalterado: antes.data_fim === depois.data_fim,
      observacao_inalterada: antes.observacao_encerramento === depois.observacao_encerramento,
      record_inalterado: antes.updated === depois.updated,
      nenhuma_fatura_nova_contrato: faturasAntes.length === faturasDepois.length,
      nenhuma_fatura_nova_sistema: totalFaturasSistemaAntes === totalFaturasSistemaDepois,
    }
    integridade.ok =
      integridade.status_inalterado &&
      integridade.data_fim_inalterado &&
      integridade.observacao_inalterada &&
      integridade.record_inalterado &&
      integridade.nenhuma_fatura_nova_contrato &&
      integridade.nenhuma_fatura_nova_sistema
    log('integridade', integridade)

    // ---- 5. Veredicto final ----
    const rateio30 = simulacoes[0]
    const esp30 = esperados[0]
    const veredicto = {
      simulate_200: rateio30.status_http === 200 && rateio30.ok === true,
      rateio_confere: rateio30.valor_rateio === esp30.rateio_esperado,
      periodo_confere:
        rateio30.dias_no_mes === esp30.dias_no_mes &&
        rateio30.dias_considerados === esp30.dias_considerados,
      valor_mensal_confere: rateio30.valor_mensal === esp30.valor_mensal,
      nada_persistido: integridade.ok,
    }
    veredicto.valido =
      veredicto.simulate_200 &&
      veredicto.rateio_confere &&
      veredicto.periodo_confere &&
      veredicto.valor_mensal_confere &&
      veredicto.nada_persistido
    log('veredicto', veredicto)

    if (!veredicto.valido) {
      throw new Error(
        'PROVA_RATEIO FALHOU: ' +
          JSON.stringify({
            veredicto: veredicto,
            simulacoes: simulacoes,
            integridade: integridade,
          }),
      )
    }
    console.log('[PROVA_RATEIO] RESULTADO: valido=true — rateio CONFIRMADO sem transmitir nada')
  } catch (err) {
    console.log('[PROVA_RATEIO][ERRO]', String(err))
    throw err
  }
})
