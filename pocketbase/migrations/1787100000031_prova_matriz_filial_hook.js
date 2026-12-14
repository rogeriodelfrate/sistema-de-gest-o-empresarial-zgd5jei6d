/// <reference path="../pb_data/types.d.ts" />
// PROVA server-side da proteção MATRIZ/FILIAL de clientes (customers).
// Executa UMA vez no apply e imprime o resultado via console.log (lido em
// list_logs source=hooks). Usa app.save()/app.delete() DIRETO na JSVM, que
// disparam os hooks onRecordCreate/onRecordUpdate/onRecordDelete do
// customers_matriz_filial.pb.js — exatamente o alvo da prova.
// Casos: (a) auto-vínculo, (b) neto (matriz que já é filial), (c) vínculo
// válido como controle, (d) exclusão de matriz com filial. Limpa temporários.

migrate((app) => {
  var TAG = 'PROVA-MATRIZ-FILIAL'
  var col = app.findCollectionByNameOrId('customers')

  function log(descricao, bloqueado, msg) {
    console.log(
      TAG +
        ' | ' +
        descricao +
        ' | resultado=' +
        (bloqueado ? 'BLOQUEADO' : 'PASSOU') +
        (msg ? ' | ' + msg : ''),
    )
  }

  function tentar(descricao, fn) {
    try {
      fn()
      log(descricao, false)
      return true
    } catch (err) {
      var msg = err && err.message ? String(err.message) : String(err)
      log(descricao, true, 'mensagem=' + msg)
      return false
    }
  }

  function novoCliente(nome, doc) {
    var r = new Record(col)
    r.set('nome_razao', nome)
    r.set('tipo', 'PJ')
    r.set('documento', doc)
    r.set('status', 'Ativo')
    return r
  }

  // ---- (c) controle: vínculo VÁLIDO (matriz limpa -> filial) deve passar
  var matriz = novoCliente('PROVA MF - MATRIZ TEMP', '00.000.000/00001-00')
  app.save(matriz)

  var filial = novoCliente('PROVA MF - FILIAL TEMP', '00.000.000/00002-00')
  filial.set('cliente_matriz', matriz.id)
  app.save(filial)

  // ---- (a) auto-vínculo (update com cliente_matriz = próprio id)
  filial.set('cliente_matriz', filial.id)
  tentar('(a) AUTO-VINCULO: cliente_matriz = proprio id', function () {
    app.save(filial)
  })
  filial.set('cliente_matriz', matriz.id) // restaura vínculo válido

  // ---- (b) cadeia de 2 níveis: novo cliente apontando para uma FILIAL
  var neto = novoCliente('PROVA MF - NETO TEMP', '00.000.000/00003-00')
  neto.set('cliente_matriz', filial.id)
  tentar('(b) CADEIA 2 NIVEIS: matriz selecionada ja e filial', function () {
    app.save(neto)
  })

  // ---- (d) exclusão de matriz que tem filial
  tentar('(d) EXCLUIR MATRIZ com filial vinculada', function () {
    app.delete(matriz)
  })

  // ---- limpeza dos temporários (desvincula antes de excluir a matriz)
  filial.set('cliente_matriz', '')
  app.save(filial)
  app.delete(filial)
  if (matriz.id && app.findRecordById('customers', matriz.id)) {
    app.delete(matriz)
  }
  console.log(TAG + ' | limpeza concluida')
}, null)
