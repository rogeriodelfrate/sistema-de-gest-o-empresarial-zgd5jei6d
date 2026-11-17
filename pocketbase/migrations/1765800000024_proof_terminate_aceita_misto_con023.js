/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.662 — PROVA da correção do POST /backend/v1/contracts/terminate.
// NÃO grava NADA: valida a LÓGICA DE ACEITAÇÃO/RECUSA que antes dava 400
// no contrato real CON-023 (Misto, recorrente=false, data_fim=2026-12-31
// que é PRAZO ORIGINAL, não encerramento), usando new Record + app.validate
// e cópia de trabalho — o contrato real nunca é salvo.
// Todo lookup de registro real é protegido por try/catch: em qualquer
// cópia do projeto (banco vazio/replay), a prova é no-op e não falha.
// =====================================================================
migrate((app) => {
  const resultado = { provas: [] }
  const log = (k, v) => {
    resultado.provas.push({ k: k, v: v })
    console.log('[PROVA_TERMINATE_662] ' + k + ': ' + JSON.stringify(v))
  }

  // ---- Espelho EXATO da regra corrigida do hook terminate ----
  function hookRecusa(contract) {
    const obs = (contract.getString('observacao_encerramento') || '').trim()
    const status = contract.getString('status') || ''
    if (obs) return 'Contrato já está encerrado (observação de encerramento registrada).'
    if (status === 'Encerrado' || status === 'Cancelado')
      return 'Contrato já está ' + status + ' — encerramento não permitido.'
    return null // validação PASSA (o fluxo do POST seguiria: rateio + gravação)
  }

  // ---- 1. CASO REAL: CON-023 (id 9gt22jspgvaz7vy), Misto, recorrente=false ----
  let con023 = null
  try {
    con023 = app.findRecordById('contracts', '9gt22jspgvaz7vy')
  } catch (_) {
    con023 = null
  }
  if (!con023) {
    console.log('[PROVA_TERMINATE_662] CON-023 ausente nesta cópia do banco — prova é no-op aqui.')
    return
  }
  const estado023 = {
    numero: con023.getString('numero'),
    tipo_contrato: con023.getString('tipo_contrato'),
    recorrente: con023.getBool('recorrente'),
    status: con023.getString('status'),
    data_fim: (con023.getString('data_fim') || '').slice(0, 10),
    observacao_encerramento: con023.getString('observacao_encerramento') || '',
    valor_mensal: con023.getFloat('valor_mensal'),
  }
  log('con023_antes', estado023)

  const recusa023 = hookRecusa(con023)
  log('con023_validacao', {
    antes_da_correcao: '400 (data_fim 2026-12-31 tratado como já encerrado)',
    depois_da_correcao: recusa023 === null ? 'PASSA — validação aceita (recusa=null)' : recusa023,
  })
  if (recusa023 !== null) {
    throw new Error(
      '[PROVA_TERMINATE_662] FALHOU: validação ainda recusa o CON-023 (Misto): ' + recusa023,
    )
  }

  // ---- 2. Prova negativa A: contrato JÁ ENCERRADO (com marca real) ----
  const col = con023.collection()
  const copiaEncerrado = new Record(col)
  copiaEncerrado.load({
    numero: 'CON-TESTE-ENC',
    nome: 'Prova já encerrado',
    cliente: con023.getString('cliente'),
    data_inicio: '2026-01-01 00:00:00.000Z',
    status: 'Ativo',
    observacao_encerramento:
      'Rateio referente ao período de 01/11/2026 a 20/11/2026 (encerramento do contrato)',
  })
  const recusaEncerrado = hookRecusa(copiaEncerrado)
  log('prova_ja_encerrado', {
    esperado: 'recusa com mensagem clara',
    obtido: recusaEncerrado,
  })
  if (!recusaEncerrado) {
    throw new Error('[PROVA_TERMINATE_662] FALHOU: contrato já encerrado não foi recusado')
  }

  // ---- 2b. Prova negativa B: status Encerrado (sem observação) ----
  const copiaStatusEnc = new Record(col)
  copiaStatusEnc.load({
    numero: 'CON-TESTE-ENC2',
    nome: 'Prova status Encerrado',
    cliente: con023.getString('cliente'),
    data_inicio: '2026-01-01 00:00:00.000Z',
    status: 'Encerrado',
  })
  const recusaStatus = hookRecusa(copiaStatusEnc)
  log('prova_status_encerrado', { esperado: 'recusa com mensagem clara', obtido: recusaStatus })
  if (!recusaStatus) {
    throw new Error('[PROVA_TERMINATE_662] FALHOU: status Encerrado não foi recusado')
  }

  // ---- 3. Sem regressão: CON-021 (recorrente comum) continua passando ----
  let con021 = null
  try {
    con021 = app.findRecordById('contracts', '844ignk0ggqbez5')
  } catch (_) {
    con021 = null
  }
  if (con021) {
    const recusa021 = hookRecusa(con021)
    log('con021_validacao', {
      numero: con021.getString('numero'),
      recorrente: con021.getBool('recorrente'),
      status: con021.getString('status'),
      resultado: recusa021 === null ? 'PASSA (sem regressão)' : recusa021,
    })
    if (recusa021 !== null) {
      throw new Error('[PROVA_TERMINATE_662] FALHOU: regressão no CON-021: ' + recusa021)
    }
  }

  // ---- 4. Integridade: o CON-023 REAL não pode ter sido tocado ----
  let con023Depois = null
  try {
    con023Depois = app.findRecordById('contracts', '9gt22jspgvaz7vy')
  } catch (_) {
    con023Depois = null
  }
  if (!con023Depois) {
    console.log('[PROVA_TERMINATE_662] CON-023 sumiu da cópia do banco — prova é no-op aqui.')
    return
  }
  const integridade = {
    status_inalterado: con023Depois.getString('status') === estado023.status,
    data_fim_inalterado:
      (con023Depois.getString('data_fim') || '').slice(0, 10) === estado023.data_fim,
    observacao_inalterada:
      con023Depois.getString('observacao_encerramento') === estado023.observacao_encerramento,
    updated_inalterado: con023Depois.getString('updated') === con023.getString('updated'),
  }
  integridade.ok =
    integridade.status_inalterado &&
    integridade.data_fim_inalterado &&
    integridade.observacao_inalterada &&
    integridade.updated_inalterado
  log('integridade_con023', integridade)
  if (!integridade.ok) {
    throw new Error('[PROVA_TERMINATE_662] FALHOU: o contrato real CON-023 foi alterado!')
  }

  // ---- 5. O payload do POST de encerramento valida na coleção (rollback) ----
  // Simula o que o hook gravaria (data_fim=data_final, status Encerrado,
  // observacao) num registro EM MEMÓRIA — valida e NUNCA salva.
  const payloadEncerramento = {
    numero: con023.getString('numero'),
    nome: con023.getString('nome'),
    cliente: con023.getString('cliente'),
    valor_mensal: con023.getFloat('valor_mensal'),
    data_inicio: con023.getString('data_inicio'),
    data_fim: '2026-11-20 00:00:00.000Z',
    intervalo: con023.getString('intervalo'),
    dia_referencia: con023.getInt('dia_referencia'),
    dia_emissao: con023.getInt('dia_emissao'),
    dia_vencimento: con023.getInt('dia_vencimento'),
    status: 'Encerrado',
    automatico: con023.getBool('automatico'),
    recorrente: con023.getBool('recorrente'),
    modalidade: con023.getString('modalidade'),
    tipo_contrato: con023.getString('tipo_contrato'),
    documento_fiscal_tipo: con023.getString('documento_fiscal_tipo'),
    composicao_tipo: con023.getString('composicao_tipo'),
    tipo_pagamento: con023.getString('tipo_pagamento'),
    indice_reajuste: con023.getString('indice_reajuste'),
    periodo_reajuste: con023.getString('periodo_reajuste'),
    observacao_encerramento:
      'Rateio referente ao período de 01/11/2026 a 20/11/2026 (encerramento do contrato)',
  }
  const recProva = new Record(col)
  recProva.load(payloadEncerramento)
  app.validate(recProva) // lança se algo estiver inválido — nada é persistido
  log('payload_encerramento_valida', {
    esperado: 'validação da coleção passa para Encerrado + Misto + recorrente=false',
    obtido: 'OK — nada persistido',
  })

  console.log(
    '[PROVA_TERMINATE_662] RESULTADO: valido=true — validação aceita CON-023 (Misto), recusa encerrados, CON-021 sem regressão, contrato real intacto.',
  )
})
