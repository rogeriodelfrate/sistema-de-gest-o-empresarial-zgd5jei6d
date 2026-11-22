/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.767 — PROVA REAL da validação proporcional de encerramento no
// BACKEND IMPLANTADO (regra Combinados Fiscal/ordem 46).
//
// Chama a ROTA REAL /backend/v1/contracts/validate-routine do hook
// implantado (padrão $http.send da prova 1765800000021) para o contrato
// REAL CON-023 (9gt22jspgvaz7vy, Encerrado, data_fim 2026-11-20,
// valor_mensal 1305). Veredicto exige:
//   - ok=true e relatorio[0].valido === true (contrato encerrado pronto
//     para emitir a última nota);
//   - baseUsada ≈ 870,00 (tolerância de CENTAVOS, nunca float exato)
//     — fórmula do helper contracts_rateio.js (mensal/30)×20;
//   - NUNCA 1.035,00 (fórmula paralela 23/29 que o usuário ainda vê)
//     nem 1.305,00 (mensal integral vazando na base de emissão);
//   - valorMensal=1305, dataEncerramento=2026-11-20 e
//     periodoRateio='01/11/2026 a 20/11/2026' no relatório (DTO
//     ContractValidationItem).
// A prova é SÓ LEITURA: nada é gravado nem transmitido. Apply sem erro
// = prova feita no implantado.
// =====================================================================
migrate((app) => {
  const resultado = { passos: [] }
  const log = (k, v) => {
    resultado.passos.push({ k: k, v: v })
    console.log('[PROVA_RATEIO_767] ' + k + ': ' + JSON.stringify(v))
  }

  try {
    const CID = '9gt22jspgvaz7vy' // CON-023 (real, Encerrado, rateio 20/30)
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

    // ---- 1. Estado ANTES (contrato real, leitura) ----
    const contrato = app.findRecordById('contracts', CID)
    const antes = {
      numero: contrato.getString('numero'),
      status: contrato.getString('status'),
      data_fim: (contrato.getString('data_fim') || '').slice(0, 10),
      valor_mensal: contrato.getFloat('valor_mensal'),
    }
    log('contrato_antes', antes)

    // ---- 2. Faturas de rateio ANTES (nada pode ser criado pela prova) ----
    const faturasAntes = app.countRecords('invoices')
    log('faturas_sistema_antes', { total: faturasAntes })

    // ---- 3. validate-routine FOCAL no IMPLANTADO (rota real do hook) ----
    const baseUrl =
      $os.getenv('VITE_POCKETBASE_URL') ||
      'https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev'
    let vrBody = null
    let vrStatus = null
    try {
      const resV = $http.send({
        url: baseUrl + '/backend/v1/contracts/validate-routine',
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contrato_id: CID }),
        timeout: 60,
      })
      vrStatus = resV.statusCode
      try {
        vrBody = JSON.parse(resV.raw)
      } catch (_) {
        vrBody = resV.json || null
      }
    } catch (errV) {
      log('validate_erro', String(errV))
    }
    const r0 = vrBody && vrBody.relatorio && vrBody.relatorio[0] ? vrBody.relatorio[0] : null
    log('validate_routine_focal', {
      status_http: vrStatus,
      ok: vrBody && vrBody.ok,
      valido: r0 && r0.valido,
      baseUsada: r0 && r0.baseUsada,
      valorMensal: r0 && r0.valorMensal,
      dataEncerramento: r0 && r0.dataEncerramento,
      periodoRateio: r0 && r0.periodoRateio,
      valor_mensal: r0 && r0.valor_mensal,
      pendencias: r0 && r0.pendencias,
    })

    // ---- 4. Estado DEPOIS: nada pode ter mudado ----
    const contratoDepois = app.findRecordById('contracts', CID)
    const depois = {
      status: contratoDepois.getString('status'),
      data_fim: (contratoDepois.getString('data_fim') || '').slice(0, 10),
      valor_mensal: contratoDepois.getFloat('valor_mensal'),
      updated: contratoDepois.getString('updated'),
    }
    log('contrato_depois', depois)
    const faturasDepois = app.countRecords('invoices')
    log('faturas_sistema_depois', { total: faturasDepois })

    // ---- 5. Veredicto (tolerância de CENTAVOS, não igualdade de float) ----
    const tol = function (v, alvo) {
      return typeof v === 'number' && Math.abs(v - alvo) < 0.01
    }
    const veredicto = {
      rota_ok: vrStatus === 200 && vrBody && vrBody.ok === true,
      contrato_encerrado_valido: !!r0 && r0.valido === true,
      base_proporcional_870: r0 ? tol(r0.baseUsada, 870.0) : false,
      base_nunca_1035_ou_1305: r0
        ? !tol(r0.baseUsada, 1035.0) && !tol(r0.baseUsada, 1305.0)
        : false,
      valor_mensal_preservado: r0 ? tol(r0.valorMensal, 1305.0) : false,
      dto_periodo:
        !!r0 &&
        r0.dataEncerramento === '2026-11-20' &&
        r0.periodoRateio === '01/11/2026 a 20/11/2026',
      nada_persistido:
        antes.status === depois.status &&
        antes.data_fim === depois.data_fim &&
        antes.valor_mensal === depois.valor_mensal &&
        faturasAntes === faturasDepois,
    }
    veredicto.valido =
      veredicto.rota_ok &&
      veredicto.contrato_encerrado_valido &&
      veredicto.base_proporcional_870 &&
      veredicto.base_nunca_1035_ou_1305 &&
      veredicto.valor_mensal_preservado &&
      veredicto.dto_periodo &&
      veredicto.nada_persistido
    log('veredicto', veredicto)

    if (!veredicto.valido) {
      throw new Error(
        'PROVA_RATEIO_767 FALHOU: ' +
          JSON.stringify({
            veredicto: veredicto,
            resposta: r0,
          }),
      )
    }
    console.log(
      '[PROVA_RATEIO_767] RESULTADO: valido=true — validate-routine implantado responde baseUsada=870,00 (proporcional 01/11 a 20/11), mensal integral preservado, nada persistido',
    )
  } catch (err) {
    console.error('[PROVA_RATEIO_767] ERRO:', err)
    throw err
  }
})
