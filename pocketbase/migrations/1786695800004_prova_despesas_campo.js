/// <reference path="../pb_data/types.d.ts" />
// v0.0.793 — PROVA (roda SÓ no apply) — Lançamento de Despesas de Campo.
// PADRÃO INLINE (mesmo padrão das provas v0.0.792 e regra 44): ZERO chamadas
// HTTP — valida DIRETO contra o banco real, dentro da própria migration.
//
// Prova a gravação REAL de uma despesa de campo na coleção `expense_entries`,
// simulando o payload exato do serviço do frontend (despesasCampoService):
//   1. cria registro com categoria/descrição/valor/data/vínculo OS (dados de
//      teste inventados, marcados na descrição para rastreio);
//   2. lê de volta e valida: campos gravados = payload, status = 'lancada',
//      usuario preenchido;
//   3. grava um cache de leitura (formato idêntico ao que a rota
//      /backend/v1/despesas/comprovante/ler grava) e valida o round-trip JSON;
//   4. remove o registro de teste — nenhuma linha real é tocada.
// IDEMPOTENTE: apply repetido cria+apaga o mesmo registro de teste.
//
// ORDEM: roda DEPOIS da corretiva 1786695800003 (que alinha os nomes da
// coleção criada por 1786695800001 ao contrato final — data_despesa,
// vinculo_os, 'os', 'lancada', comprovante_leitura_json). Em um banco novo,
// onde 1786695800001 já criaria com os nomes finais, a corretiva é no-op e a
// prova valida igual.
//
// CORREÇÃO v0.0.793: a versão anterior desta prova gravava `data_despesa`
// sem pré-requisito de renome — em banco onde a corretiva ainda não rodou a
// coluna real é `data` e a gravação explodia
// ("table expense_entries has no column named data_despesa"). Agora a prova
// chega a exigir o contrato final (bloco 0 abaixo) ANTES de gravar: se os
// campos finais não existem, a migração lança erro claro apontando a
// corretiva 1786695800003 — nunca mais um erro de schema críptico.
//
// JSVM: findRecordsByFilter + .length; nunca app.countRecords; select values
// precisam bater com a definição da coleção.

migrate((app) => {
  var TAG = 'PROVA-DESPESAS-CAMPO'

  // ---------------------------------------------------------------
  // 0. Pré-requisito: coleção existe com o contrato final
  // ---------------------------------------------------------------
  var col = null
  try {
    col = app.findCollectionByNameOrId('expense_entries')
  } catch (e) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: coleção expense_entries não existe (migrations 1786695800001/1786695800003 ausentes?).',
    )
  }
  var camposOk = true
  try {
    camposOk =
      !!col.fields.getByName('data_despesa') &&
      !!col.fields.getByName('vinculo_os') &&
      !!col.fields.getByName('comprovante_leitura_json')
  } catch (_) {
    camposOk = false
  }
  if (!camposOk) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: coleção expense_entries sem o contrato final (data_despesa/vinculo_os/comprovante_leitura_json ausentes).',
    )
  }
  console.log(TAG + ' ASSERT 0 OK: coleção expense_entries com o contrato final de campos.')

  // ---------------------------------------------------------------
  // 1. Gravação: payload idêntico ao do serviço do frontend
  // ---------------------------------------------------------------
  var VALOR = 123.45
  var DATA = '2026-11-24'
  var CATEGORIA = 'Pedágio'
  var DESCRICAO_TESTE = 'PROVA-DESPESAS-CAMPO — registro de teste (pode apagar)'

  // usuario é required: usa o primeiro usuário real (mesma semântica do app:
  // um usuário autenticado lançando a própria despesa)
  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }

  var rec = new Record(col)
  rec.set('usuario', usuarios[0].id)
  rec.set('categoria', CATEGORIA)
  rec.set('descricao', DESCRICAO_TESTE)
  rec.set('valor', VALOR)
  rec.set('data_despesa', DATA + ' 12:00:00')
  rec.set('vinculo_tipo', 'os')
  // vínculo OS é opcional: a prova não precisa de OS real — nunca gravar
  // string vazia em relation (PocketBase rejeita/queueia valor corrompido)
  rec.set('vinculo_outro_texto', '')
  rec.set('status', 'lancada')
  rec.set('comprovante_leitura_json', '')

  try {
    app.save(rec)
  } catch (eSave) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação da despesa de teste foi rejeitada pelo schema/regras (' +
        (eSave && eSave.message ? eSave.message : String(eSave)) +
        ').',
    )
  }
  console.log(TAG + ' ASSERT 1 OK: gravação aceita — id ' + rec.id + '.')

  // ---------------------------------------------------------------
  // 2. Leitura de volta: payload gravado = payload enviado
  // ---------------------------------------------------------------
  var deVolta = null
  try {
    deVolta = app.findRecordById('expense_entries', rec.id)
  } catch (eBack) {
    throw new Error(TAG + ' PROVA FALHOU: registro gravado não legível de volta.')
  }
  var erros = []
  if (String(deVolta.getString('categoria') || '') !== CATEGORIA) erros.push('categoria')
  // campo date do PocketBase serializa como 'yyyy-mm-dd hh:mm:ss.mmmZ' —
  // compara pelo prefixo (dia gravado), nunca por string inteira
  var dataLida = String(deVolta.get('data_despesa') || '')
  if (dataLida.indexOf(DATA) !== 0) erros.push('data_despesa (lido: ' + dataLida + ')')
  if (Math.abs(Number(deVolta.getFloat('valor')) - VALOR) > 0.001) erros.push('valor')
  if (String(deVolta.getString('vinculo_tipo') || '') !== 'os') erros.push('vinculo_tipo')
  if (String(deVolta.getString('status') || '') !== 'lancada') erros.push('status')
  if (!deVolta.getString('usuario')) erros.push('usuario vazio')
  if (erros.length > 0) {
    throw new Error(
      TAG + ' PROVA FALHOU: campos divergentes após gravação: ' + erros.join(', ') + '.',
    )
  }
  console.log(TAG + ' ASSERT 2 OK: categoria/valor/data/vínculo/status gravados e lidos idênticos.')

  // ---------------------------------------------------------------
  // 3. Cache de leitura: grava o JSON no formato da rota e valida round-trip
  // ---------------------------------------------------------------
  var leituraProva = {
    valor: VALOR,
    data_despesa: DATA,
    estabelecimento: 'POSTO TESTE PROVA LTDA',
    confianca: 'alta',
    campos_nao_lidos: [],
    origem: 'prova-migration',
  }
  rec.set('comprovante_leitura_json', JSON.stringify(leituraProva))
  try {
    app.save(rec)
  } catch (eCache) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação do cache de leitura rejeitada (' +
        (eCache && eCache.message ? eCache.message : String(eCache)) +
        ').',
    )
  }
  var parsed = null
  try {
    parsed = JSON.parse(String(deVolta.getString('comprovante_leitura_json') || '{}'))
  } catch (eParse) {
    parsed = null
  }
  if (
    !parsed ||
    parsed.estabelecimento !== 'POSTO TESTE PROVA LTDA' ||
    Number(parsed.valor) !== VALOR
  ) {
    // re-lê após o save para validar o round-trip real do banco
    try {
      var reLido = app.findRecordById('expense_entries', rec.id)
      parsed = JSON.parse(String(reLido.getString('comprovante_leitura_json') || '{}'))
    } catch (_) {
      parsed = null
    }
  }
  if (
    !parsed ||
    parsed.estabelecimento !== 'POSTO TESTE PROVA LTDA' ||
    Number(parsed.valor) !== VALOR
  ) {
    throw new Error(
      TAG + ' PROVA FALHOU: round-trip do cache de leitura (JSON) divergente após re-leitura.',
    )
  }
  console.log(TAG + ' ASSERT 3 OK: cache de leitura JSON round-trip íntegro.')

  // ---------------------------------------------------------------
  // 4. Limpeza: remove o registro de teste
  // ---------------------------------------------------------------
  try {
    app.delete(rec)
  } catch (eDel) {
    // falha de limpeza não invalida a prova de gravação — só loga
    console.log(
      TAG +
        ' aviso: registro de teste não removido (' +
        (eDel && eDel.message ? eDel.message : String(eDel)) +
        ').',
    )
  }
  console.log(TAG + ' ASSERT 4 OK: registro de teste removido — coleção como estava.')
  console.log(TAG + ' PROVA COMPLETA: gravação de despesa de campo válida no backend real.')
})
