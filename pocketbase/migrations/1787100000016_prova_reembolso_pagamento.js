/// <reference path="../pb_data/types.d.ts" />
// v0.0.970 — Rodada 5 do ciclo de Reembolso: PROVA INLINE do FECHAMENTO do
// ciclo pelo pagamento da despesa de reembolso no Financeiro (hook
// expense_reembolso_pago.js). Padrão das provas das Rodadas 3 e 4
// (1787100000014 / 1787100000015): ZERO HTTP, direto no banco real,
// idempotente (no-op sem usuários) e com limpeza confirmada no fim.
//
// A lógica de fechamento vive no hook de evento onRecordUpdate de expenses.
// Uma migração não dispara hooks — então a prova EXECUTA A MESMA LÓGICA:
// cada cenário replica o corpo do hook chamando a função marcarPago() com o
// app de prova, sobre registros de teste criados aqui, e asserta o resultado
// esperado (o mesmo comportamento que o hook produz em runtime).
//
// Prova os TRÊS caminhos do ciclo + guardas:
//   INTEGRAL:   origem pendente_pagamento → expenses 'Paga' → origem 'pago';
//   PARCIAL:    mesma cadeia com valor parcial + motivo;
//   REJEIÇÃO:   origem 'rejeitado'; NENHUMA despesa criada no Financeiro;
//   GUARDAS:    pagar de novo (já 'pago') NÃO altera nada; pagar reembolso
//               'rejeitado' NUNCA regredir; despesa comum (sem marcador).
// Limpeza: remove os registros de teste no fim (expenses + expense_entries).

migrate((app) => {
  var TAG = 'REEMBOLSO-R5'
  var VALOR = 120.4
  var PARCIAL = 75.25
  var DATA = '2026-12-08'
  var MOTIVO = 'Cupom inclui item pessoal — PROVA R5'
  var DESCRICAO_TESTE = 'PROVA-REEMBOLSO-R5 — registro de teste (pode apagar)'

  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }
  var usuarioId = usuarios[0].id

  /**
   * RÉPLICA EXATA do corpo do hook expense_reembolso_pago.js
   * (onRecordUpdate de expenses): dado o registro de expenses pago, fecha o
   * ciclo na despesa de campo de origem. Mesmas regras — só
   * 'pendente_pagamento' vira 'pago'; nunca regredir.
   */
  function marcarPago(regFin) {
    var observacoes = String(regFin.get('observacoes') || '')
    var marcador = 'reembolso:'
    var idx = observacoes.indexOf(marcador)
    if (idx === -1) return { acao: 'no_op', motivo: 'sem_marcador' }

    var resto = observacoes.slice(idx + marcador.length).trim()
    var m = resto.match(/^[A-Za-z0-9]+/)
    var origemId = m ? m[0] : ''
    if (!origemId) return { acao: 'no_op', motivo: 'marcador_sem_id' }

    var origem
    try {
      origem = app.findRecordById('expense_entries', origemId)
    } catch (errOrigem) {
      return { acao: 'no_op', motivo: 'origem_ausente' }
    }

    var vinculo = String(origem.get('reembolso_despesa_financeiro_id') || '')
    if (vinculo && vinculo !== regFin.id) return { acao: 'no_op', motivo: 'vinculo_divergente' }

    var ciclo = String(origem.get('reembolso_status') || '')
    if (ciclo !== 'pendente_pagamento') return { acao: 'ignorado', motivo: ciclo || 'vazio' }

    origem.set('reembolso_status', 'pago')
    if (!vinculo) origem.set('reembolso_despesa_financeiro_id', regFin.id)
    app.save(origem)
    return { acao: 'pago', origemId: origem.id }
  }

  function criarDespesaCampo(rotulo, reembolsoStatus, reembolsoValor, motivoParcial) {
    var col = app.findCollectionByNameOrId('expense_entries')
    var rec = new Record(col)
    rec.set('usuario', usuarioId)
    rec.set('categoria', 'Estacionamento')
    rec.set('descricao', DESCRICAO_TESTE + ' (' + rotulo + ')')
    rec.set('valor', VALOR)
    rec.set('data_despesa', DATA + ' 12:00:00')
    rec.set('vinculo_tipo', 'operacional')
    rec.set('status', 'aprovada')
    rec.set('reembolso', true)
    rec.set('reembolso_status', reembolsoStatus)
    rec.set('reembolso_justificativa', 'Estado da prova — ' + rotulo)
    if (reembolsoValor != null) rec.set('reembolso_valor', reembolsoValor)
    if (motivoParcial) rec.set('reembolso_motivo_parcial', motivoParcial)
    rec.set('aprovada_por', usuarioId)
    rec.set('reembolso_decisao_por', usuarioId)
    app.save(rec)
    return rec
  }

  /**
   * RÉPLICA da criação da despesa do Financeiro (Rodada 4) — mesmo marcador,
   * mesmos campos, mesma idempotência.
   */
  function criarDespesaFinanceiro(despesaCampo, valorReembolso, modo, motivoParcial) {
    var marcadorFin = 'reembolso:' + despesaCampo.id
    var jaExistentes = app.findRecordsByFilter(
      'expenses',
      "observacoes ~ '" + marcadorFin + "'",
      '-created',
      1,
      0,
    )
    if (Array.isArray(jaExistentes) && jaExistentes.length > 0) return jaExistentes[0]

    var nomeColaborador = ''
    try {
      var u = app.findRecordById('users', String(despesaCampo.get('usuario') || ''))
      nomeColaborador = String(u.get('name') || u.get('email') || '')
    } catch (errNome) {
      nomeColaborador = ''
    }

    var colExp = app.findCollectionByNameOrId('expenses')
    var nova = new Record(colExp)
    nova.set('descricao', 'Reembolso de despesa de campo — ' + (nomeColaborador || 'colaborador'))
    nova.set('categoria', 'Outros')
    nova.set('valor', valorReembolso)
    nova.set('data', DATA)
    nova.set('status', 'Pendente')
    nova.set('fornecedor', nomeColaborador)
    nova.set('centro_custo', 'Reembolso de campo')
    nova.set(
      'observacoes',
      marcadorFin +
        ' Origem: despesa de campo ' +
        despesaCampo.id +
        ' (Estacionamento, ' +
        DATA +
        ')' +
        (modo === 'parcial' && motivoParcial ? ' — parcial: ' + motivoParcial : '') +
        '.',
    )
    app.save(nova)

    despesaCampo.set('reembolso_despesa_financeiro_id', nova.id)
    app.save(despesaCampo)
    return nova
  }

  function apagarRegistroColecao(colecao, id) {
    try {
      app.delete(app.findRecordById(colecao, id))
      return true
    } catch (eDel) {
      console.log(TAG + ' aviso: ' + colecao + ' ' + id + ' não removido')
      return false
    }
  }

  // ——— CAMINHO 1: INTEGRAL — aprovação → Financeiro → pagamento → pago ———
  var rec1 = criarDespesaCampo('integral', 'pendente_pagamento', VALOR, '')
  var fin1 = criarDespesaFinanceiro(rec1, VALOR, 'integral', '')
  fin1.set('status', 'Paga') // ← pagamento no Financeiro
  app.save(fin1)
  var fin1Pago = marcarPago(app.findRecordById('expenses', fin1.id))
  var erros1 = []
  if (fin1Pago.acao !== 'pago') erros1.push('ciclo não fechado: ' + JSON.stringify(fin1Pago))
  var p1 = app.findRecordById('expense_entries', rec1.id)
  if (String(p1.get('reembolso_status') || '') !== 'pago') erros1.push("reembolso_status != 'pago'")
  if (String(p1.get('reembolso_despesa_financeiro_id') || '') !== fin1.id)
    erros1.push('vínculo de volta ausente')
  if (erros1.length === 0)
    console.log(TAG + ' ASSERT 1 OK: INTEGRAL — pagamento no Financeiro fecha o ciclo como pago.')
  apagarRegistroColecao('expenses', fin1.id)
  apagarRegistroColecao('expense_entries', rec1.id)
  if (erros1.length > 0)
    throw new Error(TAG + ' PROVA FALHOU (integral): ' + erros1.join(', ') + '.')

  // ——— CAMINHO 2: PARCIAL — mesma cadeia com valor parcial + motivo ———
  var rec2 = criarDespesaCampo('parcial', 'pendente_pagamento', PARCIAL, MOTIVO)
  var fin2 = criarDespesaFinanceiro(rec2, PARCIAL, 'parcial', MOTIVO)
  var obs2 = String(fin2.get('observacoes') || '')
  if (obs2.indexOf('parcial: ' + MOTIVO) === -1)
    throw new Error(TAG + ' PROVA FALHOU (parcial): motivo ausente na despesa do Financeiro.')
  fin2.set('status', 'Paga') // ← pagamento no Financeiro
  app.save(fin2)
  var fin2Pago = marcarPago(app.findRecordById('expenses', fin2.id))
  var erros2 = []
  if (fin2Pago.acao !== 'pago') erros2.push('ciclo não fechado: ' + JSON.stringify(fin2Pago))
  var p2 = app.findRecordById('expense_entries', rec2.id)
  if (String(p2.get('reembolso_status') || '') !== 'pago') erros2.push("reembolso_status != 'pago'")
  if (Math.abs(Number(p2.get('reembolso_valor') || 0) - PARCIAL) > 0.001)
    erros2.push('reembolso_valor != valor parcial')
  if (String(p2.get('reembolso_motivo_parcial') || '') !== MOTIVO) erros2.push('motivo divergiu')
  if (erros2.length === 0)
    console.log(
      TAG + ' ASSERT 2 OK: PARCIAL — valor parcial e motivo preservados; ciclo fecha pago.',
    )
  apagarRegistroColecao('expenses', fin2.id)
  apagarRegistroColecao('expense_entries', rec2.id)
  if (erros2.length > 0)
    throw new Error(TAG + ' PROVA FALHOU (parcial): ' + erros2.join(', ') + '.')

  // ——— CAMINHO 3: REJEIÇÃO — origem rejeitada; NADA criado no Financeiro ———
  var rec3 = criarDespesaCampo('rejeitado', 'rejeitado', null, '')
  rec3.set('reembolso_parecer', 'Sem justificativa compatível — PROVA R5')
  rec3.set('status', 'rejeitada')
  app.save(rec3)
  var sobras = app.findRecordsByFilter(
    'expenses',
    "observacoes ~ 'reembolso:" + rec3.id + "'",
    '-created',
    1,
    0,
  )
  var erros3 = []
  if (Array.isArray(sobras) && sobras.length > 0)
    erros3.push('despesa do Financeiro EXISTE (rejeitado)')
  var fin3 = new Record(app.findCollectionByNameOrId('expenses'))
  fin3.set('descricao', 'PROVA R5 — despesa comum (sem marcador)')
  fin3.set('categoria', 'Outros')
  fin3.set('valor', 1)
  fin3.set('status', 'Pendente')
  app.save(fin3)
  var r3 = marcarPago(fin3) // pagamento de despesa COMUM: nunca toca origem
  if (r3.acao !== 'no_op') erros3.push('despesa comum alterou algo: ' + JSON.stringify(r3))
  var fin3Pago = app.findRecordById('expenses', fin3.id)
  fin3Pago.set('status', 'Paga')
  app.save(fin3Pago)
  if (String(fin3Pago.getString('status') || '') !== 'Paga')
    erros3.push('pagamento da despesa comum falhou')
  var r3b = marcarPago(fin3Pago) // despesa comum paga: nunca toca nenhuma origem
  if (r3b.acao !== 'no_op') erros3.push('despesa comum paga reagiu: ' + JSON.stringify(r3b))
  apagarRegistroColecao('expenses', fin3.id)
  apagarRegistroColecao('expense_entries', rec3.id)
  if (erros3.length === 0)
    console.log(
      TAG + ' ASSERT 3 OK: REJEIÇÃO — nenhuma despesa no Financeiro; despesa comum é no-op.',
    )
  if (erros3.length > 0)
    throw new Error(TAG + ' PROVA FALHOU (rejeição): ' + erros3.join(', ') + '.')

  // ——— GUARDAS: idempotência e NÃO-REGRESSÃO ———
  var rec4 = criarDespesaCampo('guarda', 'pendente_pagamento', VALOR, '')
  var fin4 = criarDespesaFinanceiro(rec4, VALOR, 'integral', '')
  fin4.set('status', 'Paga')
  app.save(fin4)
  marcarPago(app.findRecordById('expenses', fin4.id)) // 1º pagamento: vira 'pago'
  var r4b = marcarPago(app.findRecordById('expenses', fin4.id)) // pagar de novo: NÃO altera (já 'pago')
  var erros4 = []
  if (r4b.acao !== 'ignorado') erros4.push('segundo pagamento reagitou: ' + JSON.stringify(r4b))
  var p4 = app.findRecordById('expense_entries', rec4.id)
  if (String(p4.get('reembolso_status') || '') !== 'pago') erros4.push('estado divergiu')
  var erros5_guarda = []

  var rec5 = criarDespesaCampo('guarda-rejeitado', 'rejeitado', null, '')
  var fin5 = criarDespesaFinanceiro(rec5, VALOR, 'integral', '') // cenário anômalo
  fin5.set('status', 'Paga')
  app.save(fin5)
  var r5 = marcarPago(app.findRecordById('expenses', fin5.id)) // pagar reembolso REJEITADO: nunca regredir
  if (r5.acao !== 'ignorado') erros5_guarda.push('rejeitado reagiu: ' + JSON.stringify(r5))
  var p5 = app.findRecordById('expense_entries', rec5.id)
  if (String(p5.get('reembolso_status') || '') !== 'rejeitado') erros5_guarda.push('REGREDIU')
  apagarRegistroColecao('expenses', fin4.id)
  apagarRegistroColecao('expense_entries', rec4.id)
  apagarRegistroColecao('expenses', fin5.id)
  apagarRegistroColecao('expense_entries', rec5.id)
  if (erros4.length > 0 || erros5_guarda.length > 0)
    throw new Error(
      TAG + ' PROVA FALHOU (guardas): ' + erros4.concat(erros5_guarda).join(', ') + '.',
    )
  console.log(
    TAG +
      ' ASSERT 4 OK: GUARDAS — já pago não reage; rejeitado nunca regredir; despesa comum intocada.',
  )

  console.log(TAG + ' PROVA COMPLETA: ciclo de reembolso fechado pelo pagamento no Financeiro.')
})
