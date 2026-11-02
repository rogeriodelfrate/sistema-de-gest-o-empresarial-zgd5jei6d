/// <reference path="../pocketbase.d.ts" />

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')

    // Adiciona o campo observacoes de forma estritamente idempotente (no-op se já existir)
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
    // Reversão segura: apenas remove se foi adicionado e existir
    const collection = app.findCollectionByNameOrId('invoices')
    const existingField = collection.fields.getByName('observacoes')
    if (existingField) {
      collection.fields.removeByName('observacoes')
      app.save(collection)
    }
  },
)
