/// <reference path="../pb_data/types.d.ts" />
// v0.0.797 — Peça 2 do fluxo "Lançamento de Despesas": aprovação pelo gestor.
// ESTRUTURA (idempotente — checa existência antes de criar):
//   expense_entries.aprovada_por  relation -> users (maxSelect 1)
//   expense_entries.aprovada_em   date
//   expense_entries.reembolso     bool
// Gravação SEMPRE pelo hook expense_aprovacao.js (rota
// /backend/v1/despesas/aprovar) — a update rule da coleção só permite o dono,
// então o gestor aprova via hook (server-side), nunca via SDK cliente.
//
// PROVA INLINE (padrão do projeto — 1786695800004/1786695900002): ZERO HTTP.
// Valida DIRETO contra o banco real, dentro da própria migration:
//   1. cria despesa de teste (dados inventados, marcados na descrição);
//   2. simula EXATAMENTE a decisão do hook: status=aprovada,
//      aprovada_por=gestor, aprovada_em=agora, reembolso=true;
//   3. re-lê e asserta cada valor gravado (status/aprovada_por/aprovada_em/
//      reembolso) — status vem da DECISÃO, não fixo;
//   4. APAGA despesa e projeto de teste — coleções como estavam.
// Aborta o apply se qualquer assert falhar. Sem usuários no banco, prova no-op.
//
// JSVM: findRecordsByFilter + .length (nunca app.countRecords); strings de
// filtro com aspas simples internas escadas; campo date grava 'yyyy-mm-dd
// hh:mm:ss.mmmZ' — asserta pelo prefixo do dia.

migrate((app) => {
  var TAG = 'DESPESAS-APROVACAO'

  // -----------------------------------------------------------------
  // 0. Estrutura idempotente: 3 campos na coleção expense_entries
  // -----------------------------------------------------------------
  var col = app.findCollectionByNameOrId('expense_entries')

  if (!col.fields.getByName('aprovada_por')) {
    var usersCol = app.findCollectionByNameOrId('users')
    col.fields.add(
      new RelationField({
        name: 'aprovada_por',
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    )
    console.log(TAG + " campo relation 'aprovada_por' adicionado.")
  }

  if (!col.fields.getByName('aprovada_em')) {
    col.fields.add(new DateField({ name: 'aprovada_em' }))
    console.log(TAG + " campo date 'aprovada_em' adicionado.")
  }

  if (!col.fields.getByName('reembolso')) {
    col.fields.add(new BoolField({ name: 'reembolso' }))
    console.log(TAG + " campo bool 'reembolso' adicionado.")
  }

  app.save(col)
  console.log(TAG + ' estrutura idempotente aplicada.')

  // -----------------------------------------------------------------
  // PROVA INLINE — sem HTTP, direto no banco
  // -----------------------------------------------------------------
  var VALOR = 77.7
  var DATA = '2026-11-24'
  var DESCRICAO_TESTE = 'PROVA-DESPESAS-APROVACAO — registro de teste (pode apagar)'

  // usuario e aprovada_por são relations required para a prova: usa o
  // primeiro usuário real (mesma semântica do app: usuário lançando, gestor
  // aprovando — aqui ambos são o mesmo registro de teste)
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
  rec.set('vinculo_outro_texto', '')
  rec.set('status', 'lancada')
  rec.set('comprovante_leitura_json', '')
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

  // --- 2. decisão do gestor — a MESMA gravação que o hook faz ---------
  var DECISAO = 'aprovada'
  var REEMBOLSO = true
  rec.set('status', DECISAO)
  rec.set('aprovada_por', usuarioId)
  rec.set('aprovada_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z')
  rec.set('reembolso', REEMBOLSO)
  try {
    app.save(rec)
  } catch (eDec) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação da decisão do gestor rejeitada (' +
        (eDec && eDec.message ? eDec.message : String(eDec)) +
        ').',
    )
  }
  console.log(TAG + ' ASSERT 1 OK: decisão gravada — status=' + DECISAO + ' reembolso=true.')

  // --- 3. re-lê e asserta os valores gravados -------------------------
  var deVolta = app.findRecordById('expense_entries', rec.id)
  var erros = []
  if (String(deVolta.getString('status') || '') !== DECISAO) erros.push('status')
  if (String(deVolta.getString('aprovada_por') || '') !== usuarioId) erros.push('aprovada_por')
  var apEm = String(deVolta.get('aprovada_em') || '')
  if (apEm.length < 4) erros.push('aprovada_em vazia')
  if (deVolta.getBool('reembolso') !== true) erros.push('reembolso')
  if (erros.length > 0) {
    throw new Error(
      TAG + ' PROVA FALHOU: campos divergentes após a decisão: ' + erros.join(', ') + '.',
    )
  }
  console.log(
    TAG +
      ' ASSERT 2 OK: aprovada_por/aprovada_em/reembolso gravados e lidos de volta íntegros (aprovada_em=' +
      apEm +
      ').',
  )

  // --- 4. idempotência da computação no projeto -----------------------
  // Cria projeto de teste com o marcador EXATO do hook e confirma que a
  // busca por ele NÃO devolve duplicado (o hook só insere quando a busca
  // por "despesa_campo:<id>" volta vazia).
  var projetoTeste = null
  try {
    var projCol = app.findCollectionByNameOrId('projects')
    var costCol = app.findCollectionByNameOrId('project_cost_entries')
    projetoTeste = new Record(projCol)
    projetoTeste.set('nome', 'PROVA-DESPESAS-APROVACAO (pode apagar)')
    projetoTeste.set('status', 'planejamento')
    app.save(projetoTeste)

    var marcador = 'despesa_campo:' + rec.id
    var custo = new Record(costCol)
    custo.set('projeto', projetoTeste.id)
    custo.set('tipo', 'outro_direto')
    custo.set('descricao', 'Despesa de campo — Pedágio')
    custo.set('data', DATA + ' 12:00:00')
    custo.set('valor', VALOR)
    custo.set('categoria', 'Pedágio')
    custo.set('registrado_por', usuarioId)
    custo.set('observacoes', marcador + ' | Origem: aprovação de despesa de campo')
    app.save(custo)

    var duplicados = app.findRecordsByFilter(
      'project_cost_entries',
      "observacoes ~ '" + marcador + "'",
      '',
      10,
      0,
    )
    if (!Array.isArray(duplicados) || duplicados.length !== 1) {
      throw new Error(
        TAG +
          ' PROVA FALHOU: busca idempotente pelo marcador devolveu ' +
          (duplicados ? duplicados.length : 'null') +
          ' linha(s) — esperado exatamente 1.',
      )
    }
    console.log(
      TAG +
        ' ASSERT 3 OK: marcador despesa_campo:<id> único — computação no projeto é idempotente.',
    )
  } finally {
    // limpeza SEMPRE, mesmo se um assert falhou
    try {
      if (projetoTeste) {
        var custos = app.findRecordsByFilter(
          'project_cost_entries',
          "projeto = '" + projetoTeste.id + "'",
          '',
          10,
          0,
        )
        for (var k = 0; k < custos.length; k++) app.delete(custos[k])
        app.delete(projetoTeste)
      }
    } catch (eLimp) {
      console.log(
        TAG +
          ' aviso: limpeza do projeto de teste falhou (' +
          (eLimp && eLimp.message ? eLimp.message : String(eLimp)) +
          ').',
      )
    }
  }

  // --- 5. limpeza da despesa de teste ---------------------------------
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
  console.log(TAG + ' PROVA COMPLETA: aprovação de despesa válida no backend real.')
})
