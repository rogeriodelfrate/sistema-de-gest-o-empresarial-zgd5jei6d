/// <reference path="../pb_data/types.d.ts" />
// v0.0.1028 — Estrutura MATRIZ / FILIAL no cadastro de clientes (customers).
//
// Vínculo REAL gravado no banco: campo relation 'cliente_matriz' no próprio
// customer da filial, apontando para o customer matriz. Sem vínculo = cliente
// comum (comportamento idêntico ao de antes — nada muda para a base atual).
// Cadeia de UM nível: matriz -> filiais. Uma filial não pode ser matriz de
// outra (a matriz de um cliente é sempre um cliente SEM matriz própria).
//
// Migration ADITIVA e idempotente: só cria o campo se não existir. Sem
// backfill, sem tocar em nenhum registro existente.

migrate(
  (app) => {
    var TAG = 'CLIENTES-MATRIZ-FILIAL'

    var col = app.findCollectionByNameOrId('customers')

    if (!col.fields.getByName('cliente_matriz')) {
      col.fields.add(
        new RelationField({
          name: 'cliente_matriz',
          collectionId: col.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo relation 'cliente_matriz' adicionado a customers.")
    }

    app.save(col)
    console.log(TAG + ' estrutura aditiva e idempotente aplicada.')
  },
  (app) => {
    var TAG = 'CLIENTES-MATRIZ-FILIAL'
    try {
      var col = app.findCollectionByNameOrId('customers')
      if (col.fields.getByName('cliente_matriz')) {
        col.fields.removeByName('cliente_matriz')
        app.save(col)
        console.log(TAG + ' campo relation removido no rollback.')
      }
    } catch (_e) {}
  },
)
