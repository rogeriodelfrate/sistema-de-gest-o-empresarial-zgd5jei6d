/// <reference path="../pocketbase.d.ts" />

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('service_orders')

    // Adiciona o campo observacoes se ainda não existir
    const existingField = collection.fields.getByName('observacoes')
    if (!existingField) {
      collection.fields.addAt(
        collection.fields.length,
        new TextField({
          name: 'observacoes',
          required: false,
        }),
      )
      app.save(collection)
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('service_orders')
    const existingField = collection.fields.getByName('observacoes')
    if (existingField) {
      collection.fields.removeByName('observacoes')
      app.save(collection)
    }
  },
)
