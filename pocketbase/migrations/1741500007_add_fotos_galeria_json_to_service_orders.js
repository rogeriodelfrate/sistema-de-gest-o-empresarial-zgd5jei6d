migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('service_orders')
    if (!collection.fields.getByName('fotos_galeria_json')) {
      collection.fields.add(
        new JSONField({
          name: 'fotos_galeria_json',
          required: false,
        }),
      )
      app.save(collection)
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('service_orders')
    const field = collection.fields.getByName('fotos_galeria_json')
    if (field) {
      collection.fields.removeByName('fotos_galeria_json')
      app.save(collection)
    }
  },
)
