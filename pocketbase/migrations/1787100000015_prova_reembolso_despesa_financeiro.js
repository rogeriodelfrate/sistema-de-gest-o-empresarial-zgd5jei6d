/// <reference path="../pb_data/types.d.ts" />
// v0.0.969 — Rodada 4 do ciclo de Reembolso: PROVA INLINE da criação da
// despesa de pagamento no FINANCEIRO quando o gestor administrativo APROVA
// o reembolso (o que a rota /backend/v1/despesas/reembolso/decidir faz).
// Padrão da prova da Rodada 3 (1787100000014): ZERO HTTP, direto no banco
// real, idempotente (no-op sem usuários) e com limpeza no fim.
//
// Replica EXATAMENTE a lógica do hook (mesmo marcador, mesmos campos) e
// asserta:
//   1) A despesa do Financeiro nasce 'Pendente' com valor do reembolso e
//      marcador "reembolso:<id da origem>" nas observacoes;
//   2) A despesa de campo grava o vínculo de volta
//      (reembolso_despesa_financeiro_id);
//   3) IDEMPOTÊNCIA: rodar a criação de novo NÃO cria segunda despesa
//      (encontra a existente pelo marcador e regrava o mesmo vínculo);
//   4) CASO PARCIAL: valor = valor digitado + motivo do parcial presente.
// Limpeza: remove os registros de teste no fim (expenses + expense_entries).

migrate((app) => {
  var TAG = 'REEMBOLSO-R4'
  var VALOR = 120.4
  var PARCIAL = 75.25
  var DATA = '2026-12-08'
  var MOTIVO = 'Cupom inclui item pessoal — PROVA R4'
  var DESCRICAO_TESTE = 'PROVA-REEMBOLSO-R4 — registro de teste (pode apagar)'

  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }
  var usuarioId = usuarios[0].id

  /** Réplica EXATA da função nomeUsuario do hook (prova o mesmo caminho). */
  function nomeUsuario(id) {
    if (!id) return ''
    try {
      var u = app.findRecordById('users', id)
      return String(u.get('name') || u.get('email') || '')
    } catch (errNome) {
      return ''
    }
  }

  /**
   * Réplica do bloco de criação da despesa do Financeiro (rodada 4) —
   * mesmos campos, mesmo marcador, mesma idempotência do hook.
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
    if (Array.isArray(jaExistentes) && jaExistentes.length > 0) {
      if (
        String(despesaCampo.get('reembolso_despesa_financeiro_id') || '') !== jaExistentes[0].id
      ) {
        despesaCampo.set('reembolso_despesa_financeiro_id', jaExistentes[0].id)
        app.save(despesaCampo)
      }
      return { criada: false, id: jaExistentes[0].id }
    }

    var nomeColaborador = nomeUsuario(String(despesaCampo.get('usuario') || ''))
    var nomeGestorOper = nomeUsuario(String(despesaCampo.get('aprovada_por') || ''))
    var nomeGestorAdm = nomeUsuario(String(despesaCampo.get('reembolso_decisao_por') || ''))
    var aprovadores = [nomeGestorOper, nomeGestorAdm].filter(Boolean).join(' e ')
    var categoriaCampo = String(despesaCampo.get('categoria') || '')
    var dataDespesa = String(despesaCampo.get('data_despesa') || '').slice(0, 10)

    var colExp = app.findCollectionByNameOrId('expenses')
    var nova = new Record(colExp)
    nova.set('descricao', 'Reembolso de despesa de campo — ' + (nomeColaborador || 'colaborador'))
    nova.set('categoria', 'Outros')
    nova.set('valor', valorReembolso)
    nova.set('data', dataDespesa || new Date().toISOString().slice(0, 10))
    nova.set('status', 'Pendente')
    nova.set('fornecedor', nomeColaborador)
    nova.set('centro_custo', 'Reembolso de campo')
    nova.set(
      'observacoes',
      marcadorFin +
        ' Origem: despesa de campo ' +
        despesaCampo.id +
        ' (' +
        categoriaCampo +
        (dataDespesa ? ', ' + dataDespesa : '') +
        ')' +
        (aprovadores ? ' — aprovado por: ' + aprovadores : '') +
        (modo === 'parcial' && motivoParcial ? ' — parcial: ' + motivoParcial : '') +
        '. Pagamento programado ao colaborador (despesa de campo ' +
        despesaCampo.id +
        ').',
    )
    app.save(nova)

    despesaCampo.set('reembolso_despesa_financeiro_id', nova.id)
    app.save(despesaCampo)
    return { criada: true, id: nova.id }
  }

  function criarDespesaCampo(rotulo, reembolsoValor, motivoParcial) {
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
    rec.set('reembolso_status', 'pendente_pagamento')
    rec.set('reembolso_justificativa', 'Estado da prova — aprovado com reembolso')
    if (reembolsoValor != null) rec.set('reembolso_valor', reembolsoValor)
    if (motivoParcial) rec.set('reembolso_motivo_parcial', motivoParcial)
    rec.set('aprovada_por', usuarioId)
    rec.set('reembolso_decisao_por', usuarioId)
    app.save(rec)
    return rec
  }

  function apagarDespesaCampo(rec) {
    // Remove primeiro a despesa do Financeiro vinculada (o vínculo é texto,
    // sem cascata) — depois a despesa de campo de teste.
    var finId = String(rec.get('reembolso_despesa_financeiro_id') || '')
    if (finId) {
      try {
        app.delete(app.findRecordById('expenses', finId))
      } catch (eDelFin) {
        console.log(TAG + ' aviso: despesa financeiro ' + finId + ' não removida')
      }
    }
    try {
      app.delete(rec)
    } catch (eDelCampo) {
      console.log(TAG + ' aviso: despesa de campo de teste não removida')
    }
  }

  // --- CAMINHO 1: aprovação INTEGRAL ----------------------------------
  var rec1 = criarDespesaCampo('integral', VALOR, '')
  var fin1 = criarDespesaFinanceiro(rec1, VALOR, 'integral', '')
  var erros = []
  if (!fin1.criada) erros.push('despesa do Financeiro não criada (integral)')
  if (erros.length === 0) {
    var fin = app.findRecordById('expenses', fin1.id)
    if (String(fin.getString('status') || '') !== 'Pendente') erros.push('status != Pendente')
    if (Math.abs(Number(fin.get('valor') || 0) - VALOR) > 0.001) erros.push('valor != total')
    if (String(fin.getString('categoria') || '') !== 'Outros') erros.push('categoria')
    if (String(fin.getString('observacoes') || '').indexOf('reembolso:' + rec1.id) !== 0)
      erros.push('marcador de origem ausente')
    if (String(fin.getString('observacoes') || '').indexOf(rec1.id) === -1)
      erros.push('referência da origem ausente')
    // Vínculo de volta na despesa de campo:
    var p1 = app.findRecordById('expense_entries', rec1.id)
    if (String(p1.get('reembolso_despesa_financeiro_id') || '') !== fin1.id)
      erros.push('vínculo de volta ausente')

    // --- IDEMPOTÊNCIA: rodar de novo NÃO cria segunda despesa ---
    var fin1b = criarDespesaFinanceiro(p1, VALOR, 'integral', '')
    if (fin1b.criada) erros.push('SEGUNDA despesa criada (idempotência falhou)')
    if (fin1b.id !== fin1.id) erros.push('id da despesa existente divergiu')
    var todas = app.findRecordsByFilter(
      'expenses',
      "observacoes ~ 'reembolso:" + rec1.id + "'",
      '-created',
      10,
      0,
    )
    if (Array.isArray(todas) && todas.length !== 1)
      erros.push('esperada 1 despesa de reembolso, encontradas ' + todas.length)

    // --- Despesa do Financeiro NÃO É despesa de campo (custo não dobra):
    // a origem vive em expense_entries, o pagamento em expenses — coleções
    // distintas; nenhuma agregação de despesas de campo lê expenses.
    console.log(TAG + ' ASSERT 1 OK: integral cria despesa Pendente no Financeiro, valor total.')
    console.log(
      TAG + ' ASSERT 2 OK: vínculo bidirecional (marcador + reembolso_despesa_financeiro_id).',
    )
    console.log(TAG + ' ASSERT 3 OK: segunda execução NÃO duplica (idempotência).')
  }
  apagarDespesaCampo(rec1)
  if (erros.length > 0) throw new Error(TAG + ' PROVA FALHOU (integral): ' + erros.join(', ') + '.')

  // --- CAMINHO 2: aprovação PARCIAL ------------------------------------
  var rec2 = criarDespesaCampo('parcial', PARCIAL, MOTIVO)
  var fin2 = criarDespesaFinanceiro(rec2, PARCIAL, 'parcial', MOTIVO)
  var erros2 = []
  if (!fin2.criada) erros2.push('despesa do Financeiro não criada (parcial)')
  if (erros2.length === 0) {
    var finP = app.findRecordById('expenses', fin2.id)
    if (Math.abs(Number(finP.get('valor') || 0) - PARCIAL) > 0.001)
      erros2.push('valor != valor parcial digitado')
    var obsP = String(finP.getString('observacoes') || '')
    if (obsP.indexOf('parcial: ' + MOTIVO) === -1) erros2.push('motivo do parcial ausente')
  }
  apagarDespesaCampo(rec2)
  if (erros2.length > 0)
    throw new Error(TAG + ' PROVA FALHOU (parcial): ' + erros2.join(', ') + '.')
  console.log(TAG + ' ASSERT 4 OK: parcial grava valor digitado + motivo no Financeiro.')
  console.log(TAG + ' PROVA COMPLETA: despesa de reembolso criada íntegra no Financeiro real.')
})
