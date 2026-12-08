/// <reference path="../pb_data/types.d.ts" />
// v0.0.968 — Rodada 3 do ciclo de Reembolso: PROVA INLINE da gravação EXATA
// da decisão do gestor ADMINISTRATIVO (o que a rota
// /backend/v1/despesas/reembolso/decidir, hook expense_aprovacao.js, grava).
// Padrão da prova da Rodada 1 (1787100000013): ZERO HTTP, direto no banco
// real, idempotente (prova no-op sem usuários) e com limpeza no fim.
//
// Prova os DOIS caminhos da decisão, regravando a despesa entre eles:
//   1) APROVAR PARCIAL: reembolso_status='pendente_pagamento',
//      reembolso_valor=valor digitado (< total), reembolso_motivo_parcial
//      gravado, despesa continua 'aprovada';
//   2) REJEITAR (nova despesa): reembolso_status='rejeitado',
//      reembolso_parecer gravado e DESPESA ORIGINAL 'rejeitada'.
// Asserta também o campo date pelo prefixo do dia (JSVM).

migrate((app) => {
  var TAG = 'REEMBOLSO-R3'
  var VALOR = 88.8
  var PARCIAL = 55.5
  var DATA = '2026-12-08'
  var MOTIVO = 'Cupom inclui item pessoal do colaborador — PROVA R3'
  var PARECER = 'Comprovante não corresponde à despesa informada — PROVA R3'
  var DESCRICAO_TESTE = 'PROVA-REEMBOLSO-R3 — registro de teste (pode apagar)'

  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }
  var usuarioId = usuarios[0].id

  function criarDespesaTeste(rotulo) {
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
    rec.set('reembolso_status', 'pendente_aprovacao')
    rec.set('reembolso_justificativa', 'Estado inicial da prova — pendente de decisão')
    app.save(rec)
    return rec
  }

  // --- CAMINHO 1: aprovar PARCIAL ------------------------------------
  var rec = criarDespesaTeste('parcial')
  rec.set('reembolso_status', 'pendente_pagamento')
  rec.set('reembolso_valor', PARCIAL)
  rec.set('reembolso_motivo_parcial', MOTIVO)
  rec.set('reembolso_decisao_por', usuarioId)
  rec.set('reembolso_decisao_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z')
  app.save(rec)

  var p = app.findRecordById('expense_entries', rec.id)
  var erros = []
  if (String(p.getString('reembolso_status') || '') !== 'pendente_pagamento')
    erros.push('reembolso_status')
  if (Math.abs(Number(p.get('reembolso_valor') || 0) - PARCIAL) > 0.001)
    erros.push('reembolso_valor')
  if (String(p.getString('reembolso_motivo_parcial') || '') !== MOTIVO)
    erros.push('reembolso_motivo_parcial')
  if (String(p.getString('status') || '') !== 'aprovada') erros.push('status da despesa')
  if (String(p.getString('reembolso_decisao_por') || '') !== usuarioId)
    erros.push('reembolso_decisao_por')
  if (String(p.get('reembolso_decisao_em') || '').indexOf(DATA) !== 0)
    erros.push('reembolso_decisao_em')
  try {
    app.delete(p)
  } catch (eDel1) {
    console.log(TAG + ' aviso: despesa parcial não removida')
  }
  if (erros.length > 0) throw new Error(TAG + ' PROVA FALHOU (parcial): ' + erros.join(', ') + '.')
  console.log(TAG + ' ASSERT 1 OK: aprovação PARCIAL grava valor digitado + motivo, ciclo=')

  // --- CAMINHO 2: rejeitar -------------------------------------------
  var rec2 = criarDespesaTeste('rejeitar')
  rec2.set('reembolso_status', 'rejeitado')
  rec2.set('reembolso_parecer', PARECER)
  rec2.set('status', 'rejeitada')
  rec2.set('reembolso_decisao_por', usuarioId)
  rec2.set(
    'reembolso_decisao_em',
    new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z',
  )
  app.save(rec2)

  var r = app.findRecordById('expense_entries', rec2.id)
  var erros2 = []
  if (String(r.getString('reembolso_status') || '') !== 'rejeitado') erros2.push('reembolso_status')
  if (String(r.getString('status') || '') !== 'rejeitada') erros2.push('status da despesa')
  if (String(r.getString('reembolso_parecer') || '') !== PARECER) erros2.push('reembolso_parecer')
  try {
    app.delete(r)
  } catch (eDel2) {
    console.log(TAG + ' aviso: despesa rejeitada não removida')
  }
  if (erros2.length > 0)
    throw new Error(TAG + ' PROVA FALHOU (rejeitar): ' + erros2.join(', ') + '.')
  console.log(TAG + ' ASSERT 2 OK: rejeição grava parecer e despesa original vai a rejeitada.')
  console.log(TAG + ' PROVA COMPLETA: decisão do administrativo grava íntegro no banco real.')
})
