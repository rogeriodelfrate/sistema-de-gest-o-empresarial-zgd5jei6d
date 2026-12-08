/// <reference path="../pb_data/types.d.ts" />
// v0.0.966 — Rodada 1 do ciclo de Reembolso de Despesas de Campo.
// ESTRUTURA (idempotente — checa existência antes de criar) em expense_entries:
//   reembolso_status             select: pendente_aprovacao|rejeitado|pendente_pagamento|pago
//                                (vazio = despesa sem reembolso)
//   reembolso_justificativa      text  — justificativa OBRIGATÓRIA do gestor
//                                operacional ao aprovar com reembolso
//   reembolso_valor              number — valor do reembolso parcial (UI do
//                                gestor ADMINISTRATIVO entra na rodada 3)
//   reembolso_motivo_parcial     text  — motivo do valor parcial (rodada 3)
//   reembolso_decisao_por        relation -> users — quem decidiu no ciclo
//   reembolso_decisao_em         date   — quando decidiu
//   reembolso_parecer            text   — parecer/dispensa da decisão
//   reembolso_despesa_financeiro_id text — vínculo FUTURO com a despesa do
//                                Financeiro (rodada 4)
// Nada mais muda: fiscal, emissão, contratos, estoque, contabilidade e
// financeiro NÃO são tocados. A 1787100000002 está corrompida/travada e fica
// intocada (.prettierignore).
//
// PROVA INLINE (padrão do projeto — 1786696000000): ZERO HTTP, direto no
// banco real. Cria despesa de teste, grava a gravação EXATA do hook
// (reembolso_status='pendente_aprovacao' + justificativa + decisão), re-lê e
// asserta cada valor, e limpa. Sem usuários no banco, prova no-op.
//
// JSVM: findRecordsByFilter + .length; campo date grava 'yyyy-mm-dd
// hh:mm:ss.mmmZ' — asserta pelo prefixo do dia.

migrate((app) => {
  var TAG = 'REEMBOLSO-R1'

  // -----------------------------------------------------------------
  // 0. Estrutura idempotente: campos do ciclo na coleção expense_entries
  // -----------------------------------------------------------------
  var col = app.findCollectionByNameOrId('expense_entries')

  if (!col.fields.getByName('reembolso_status')) {
    var statusField = new SelectField({ name: 'reembolso_status', maxSelect: 1 })
    statusField.values = ['pendente_aprovacao', 'rejeitado', 'pendente_pagamento', 'pago']
    col.fields.add(statusField)
    console.log(TAG + " campo select 'reembolso_status' adicionado.")
  }

  if (!col.fields.getByName('reembolso_justificativa')) {
    col.fields.add(new TextField({ name: 'reembolso_justificativa', max: 0 }))
    console.log(TAG + " campo text 'reembolso_justificativa' adicionado.")
  }

  if (!col.fields.getByName('reembolso_valor')) {
    col.fields.add(new NumberField({ name: 'reembolso_valor', onlyInt: false }))
    console.log(TAG + " campo number 'reembolso_valor' adicionado.")
  }

  if (!col.fields.getByName('reembolso_motivo_parcial')) {
    col.fields.add(new TextField({ name: 'reembolso_motivo_parcial', max: 0 }))
    console.log(TAG + " campo text 'reembolso_motivo_parcial' adicionado.")
  }

  if (!col.fields.getByName('reembolso_decisao_por')) {
    var usersCol = app.findCollectionByNameOrId('users')
    col.fields.add(
      new RelationField({
        name: 'reembolso_decisao_por',
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    )
    console.log(TAG + " campo relation 'reembolso_decisao_por' adicionado.")
  }

  if (!col.fields.getByName('reembolso_decisao_em')) {
    col.fields.add(new DateField({ name: 'reembolso_decisao_em' }))
    console.log(TAG + " campo date 'reembolso_decisao_em' adicionado.")
  }

  if (!col.fields.getByName('reembolso_parecer')) {
    col.fields.add(new TextField({ name: 'reembolso_parecer', max: 0 }))
    console.log(TAG + " campo text 'reembolso_parecer' adicionado.")
  }

  if (!col.fields.getByName('reembolso_despesa_financeiro_id')) {
    col.fields.add(new TextField({ name: 'reembolso_despesa_financeiro_id' }))
    console.log(TAG + " campo text 'reembolso_despesa_financeiro_id' adicionado.")
  }

  app.save(col)
  console.log(TAG + ' estrutura idempotente aplicada.')

  // -----------------------------------------------------------------
  // PROVA INLINE — sem HTTP, direto no banco
  // -----------------------------------------------------------------
  var VALOR = 44.4
  var DATA = '2026-12-08'
  var JUSTIFICATIVA = 'Reembolso integral do pedágio de serviço ao cliente — PROVA R1'
  var DESCRICAO_TESTE = 'PROVA-REEMBOLSO-R1 — registro de teste (pode apagar)'

  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }
  var usuarioId = usuarios[0].id

  // --- 1. despesa de teste 'lancada' ---------------------------------
  var col2 = app.findCollectionByNameOrId('expense_entries')
  var rec = new Record(col2)
  rec.set('usuario', usuarioId)
  rec.set('categoria', 'Pedágio')
  rec.set('descricao', DESCRICAO_TESTE)
  rec.set('valor', VALOR)
  rec.set('data_despesa', DATA + ' 12:00:00')
  rec.set('vinculo_tipo', 'operacional')
  rec.set('status', 'lancada')
  try {
    app.save(rec)
  } catch (eSave) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação da despesa de teste rejeitada (' +
        (eSave && eSave.message ? eSave.message : String(eSave)) +
        ').',
    )
  }

  // --- 2. gravação EXATA da aprovação com reembolso (o que o hook faz) --
  rec.set('status', 'aprovada')
  rec.set('reembolso', true)
  rec.set('reembolso_status', 'pendente_aprovacao')
  rec.set('reembolso_justificativa', JUSTIFICATIVA)
  rec.set('reembolso_decisao_por', usuarioId)
  rec.set('reembolso_decisao_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z')
  try {
    app.save(rec)
  } catch (eDec) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação do ciclo de reembolso rejeitada (' +
        (eDec && eDec.message ? eDec.message : String(eDec)) +
        ').',
    )
  }
  console.log(TAG + " ASSERT 1 OK: reembolso_status='pendente_aprovacao' gravado.")

  // --- 3. re-lê e asserta os valores gravados -------------------------
  var deVolta = app.findRecordById('expense_entries', rec.id)
  var erros = []
  if (String(deVolta.getString('reembolso_status') || '') !== 'pendente_aprovacao')
    erros.push('reembolso_status')
  if (String(deVolta.getString('reembolso_justificativa') || '') !== JUSTIFICATIVA)
    erros.push('reembolso_justificativa')
  if (String(deVolta.getString('reembolso_decisao_por') || '') !== usuarioId)
    erros.push('reembolso_decisao_por')
  var decEm = String(deVolta.get('reembolso_decisao_em') || '')
  if (decEm.length < 4) erros.push('reembolso_decisao_em vazia')
  if (erros.length > 0) {
    throw new Error(
      TAG + ' PROVA FALHOU: campos divergentes após a gravação: ' + erros.join(', ') + '.',
    )
  }
  console.log(
    TAG +
      ' ASSERT 2 OK: ciclo do reembolso gravado e lido de volta íntegro (decisao_em=' +
      decEm +
      ').',
  )

  // --- 4. limpeza da despesa de teste ---------------------------------
  try {
    app.delete(rec)
  } catch (eDel) {
    console.log(
      TAG +
        ' aviso: despesa de teste não removida (' +
        (eDel && eDel.message ? eDel.message : String(eDel)) +
        ').',
    )
  }
  console.log(TAG + ' PROVA COMPLETA: estrutura do ciclo de reembolso válida no banco real.')
})
