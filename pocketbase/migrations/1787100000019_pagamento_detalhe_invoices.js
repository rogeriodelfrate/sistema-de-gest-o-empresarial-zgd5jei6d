/// <reference path="../pb_data/types.d.ts" />
// v0.0.981 — Peça 1: detalhamento do pagamento em CONTAS A RECEBER (Financeiro).
// A baixa ("Marcar como Paga") passa a registrar, na própria fatura, a
// composição do recebimento: acréscimos (multa, juros/mora, outras taxas),
// retenções/deduções (retenção de imposto, descontos) e o valor efetivamente
// pago — SEM ALTERAR invoice.valor (o documento fiscal continua intocado).
//
// ESTRUTURA (idempotente — checa existência antes de criar) em invoices:
//   pagamento_detalhe_json  json — composição completa da baixa, gravada pelo
//                          modal de baixa (quem registrou, quando, cada
//                          componente do valor e o valor efetivo). Vazio =
//                          baixa simples, fluxo atual inalterado.
//   pagamento_detalhe_por   relation -> users — último usuário que registrou
//                          o detalhamento (acesso direto à auditoria).
//   pagamento_detalhe_em    date — momento do registro.
// Nada mais muda: Contabilidade, contas a pagar, emissão fiscal, contratos,
// estoque e ciclo de reembolso NÃO são tocados. A 1787100000002 está
// corrompida/travada e fica intocada.
//
// PROVA INLINE (padrão do projeto — 1787100000013): ZERO HTTP, direto no banco
// real. Cria fatura de teste, grava a gravação EXATA do modal (JSON do
// detalhamento + por + em), re-lê e asserta cada componente, e limpa. Sem
// clientes no banco, prova no-op (idempotente).
//
// JSVM: record.get() retorna object em campo json — normVal canonicaliza antes
// de comparar (ordem de chaves do Go não é determinística, v0.0.725).

migrate((app) => {
  var TAG = 'PAGTO-DETALHE-R1'

  // -----------------------------------------------------------------
  // 0. Estrutura idempotente: campos na coleção invoices
  // -----------------------------------------------------------------
  var col = app.findCollectionByNameOrId('invoices')

  if (!col.fields.getByName('pagamento_detalhe_json')) {
    col.fields.add(new JSONField({ name: 'pagamento_detalhe_json', maxSize: 2000000 }))
    console.log(TAG + " campo json 'pagamento_detalhe_json' adicionado.")
  }

  if (!col.fields.getByName('pagamento_detalhe_por')) {
    var usersCol = app.findCollectionByNameOrId('users')
    col.fields.add(
      new RelationField({
        name: 'pagamento_detalhe_por',
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    )
    console.log(TAG + " campo relation 'pagamento_detalhe_por' adicionado.")
  }

  if (!col.fields.getByName('pagamento_detalhe_em')) {
    col.fields.add(new DateField({ name: 'pagamento_detalhe_em' }))
    console.log(TAG + " campo date 'pagamento_detalhe_em' adicionado.")
  }

  app.save(col)
  console.log(TAG + ' estrutura idempotente aplicada.')

  // -----------------------------------------------------------------
  // PROVA INLINE — sem HTTP, direto no banco
  // -----------------------------------------------------------------
  var emissao = 1200.0
  var multa = 25.5
  var juros = 10.0
  var taxas = 5.0
  var retencao = 72.0
  var desconto = 30.0
  var efetivo = 1138.5

  var clientes = app.findRecordsByFilter('customers', '', '-created', 1, 0)
  if (!Array.isArray(clientes) || clientes.length === 0) {
    console.log(TAG + ' sem clientes no banco — prova no-op (idempotente).')
    return
  }
  var clienteId = clientes[0].id

  var invoicesCol = app.findCollectionByNameOrId('invoices')
  var rec = new Record(invoicesCol)
  rec.set('numero', 'REC-PROVA-DETALHE-R1')
  rec.set('cliente', clienteId)
  rec.set('tipo', 'servico')
  rec.set('status', 'Emitida')
  rec.set('valor', emissao)
  rec.set('data_emissao', '2026-12-08 12:00:00.000Z')
  try {
    app.save(rec)
  } catch (eSave) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: criação da fatura de teste rejeitada (' +
        (eSave && eSave.message ? eSave.message : String(eSave)) +
        ').',
    )
  }

  // --- 1. gravação EXATA do modal de baixa (o que o frontend grava) ----
  var usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  var usuarioId = Array.isArray(usuarios) && usuarios.length > 0 ? usuarios[0].id : ''

  var detalhe = {
    versao: 1,
    registrado_em: '2026-12-09T12:00:00.000Z',
    registrado_por_nome: 'PROVA-R1',
    valor_emissao: emissao,
    acrescimos: { multa: multa, juros_mora: juros, outras_taxas: taxas },
    retencoes: { retencao_imposto: retencao, descontos: desconto },
    valor_efetivo: efetivo,
    observacoes: 'Recebimento com multa e juros - PROVA R1',
  }
  rec.set('status', 'Paga')
  rec.set('pagamento_detalhe_json', detalhe)
  if (usuarioId) rec.set('pagamento_detalhe_por', usuarioId)
  rec.set('pagamento_detalhe_em', '2026-12-09 12:00:00.000Z')
  try {
    app.save(rec)
  } catch (eGrav) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: gravação do detalhamento rejeitada (' +
        (eGrav && eGrav.message ? eGrav.message : String(eGrav)) +
        ').',
    )
  }
  console.log(TAG + " ASSERT 1 OK: pagamento_detalhe_json gravado com status 'Paga'.")

  // --- 2. re-lê e asserta cada componente ------------------------------
  var deVolta = app.findRecordById('invoices', rec.id)
  var json = deVolta.get('pagamento_detalhe_json')
  // JSVM: campo json pode voltar como string OU array de bytes de caracteres.
  if (Array.isArray(json)) {
    json = json
      .map(function (c) {
        return String.fromCharCode(Number(c) || 0)
      })
      .join('')
  }
  if (!json || typeof json === 'string') {
    try {
      json = JSON.parse(String(json || '{}'))
    } catch (eParse) {
      json = null
    }
  }
  // JSVM: a ordem das chaves do json do Go não é determinística (v0.0.725) —
  // compara campo a campo, nunca o JSON serializado inteiro.
  var errosDetalhe = []
  var assertNum = function (obj, caminho, esperadoVal) {
    var atual = Number(obj && obj[caminho])
    if (isNaN(atual) || Math.abs(atual - esperadoVal) > 0.001)
      errosDetalhe.push(caminho + '=' + String(obj ? obj[caminho] : 'ausente'))
  }
  if (!json || typeof json !== 'object') {
    throw new Error(TAG + ' PROVA FALHOU: pagamento_detalhe_json vazio/ilegível de volta.')
  }
  assertNum(json, 'valor_emissao', emissao)
  assertNum(json, 'valor_efetivo', efetivo)
  if (Number(json.acrescimos && json.acrescimos.multa) !== multa)
    errosDetalhe.push('acrescimos.multa')
  if (Number(json.acrescimos && json.acrescimos.juros_mora) !== juros)
    errosDetalhe.push('acrescimos.juros_mora')
  if (Number(json.acrescimos && json.acrescimos.outras_taxas) !== taxas)
    errosDetalhe.push('acrescimos.outras_taxas')
  if (Number(json.retencoes && json.retencoes.retencao_imposto) !== retencao)
    errosDetalhe.push('retencoes.retencao_imposto')
  if (Number(json.retencoes && json.retencoes.descontos) !== desconto)
    errosDetalhe.push('retencoes.descontos')
  if (String(json.registrado_por_nome || '') !== 'PROVA-R1')
    errosDetalhe.push('registrado_por_nome')
  if (errosDetalhe.length > 0) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: componentes divergentes após a gravação: ' +
        errosDetalhe.join(', ') +
        '.',
    )
  }
  console.log(TAG + ' ASSERT 2 OK: composição do pagamento lida de volta íntegra.')

  // --- 3. valor da fatura NUNCA muda -----------------------------------
  if (Math.abs((Number(deVolta.get('valor')) || 0) - emissao) > 0.001) {
    throw new Error(TAG + ' PROVA FALHOU: invoice.valor foi alterado pela baixa detalhada.')
  }
  console.log(TAG + ' ASSERT 3 OK: invoice.valor mantém ' + emissao + ' (documento intocado).')

  // --- 4. limpeza ------------------------------------------------------
  try {
    app.delete(rec)
  } catch (eDel) {
    console.log(
      TAG +
        ' aviso: fatura de teste não removida (' +
        (eDel && eDel.message ? eDel.message : String(eDel)) +
        ').',
    )
  }
  console.log(TAG + ' PROVA COMPLETA: estrutura do detalhamento de pagamento válida no banco real.')
})
