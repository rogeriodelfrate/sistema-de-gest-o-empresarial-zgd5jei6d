migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('employees')
    if (!col.fields.getByName('escala_semanal')) {
      col.fields.add(
        new JSONField({
          name: 'escala_semanal',
          maxSize: 2000000,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('employees')
    const field = col.fields.getByName('escala_semanal')
    if (field) {
      col.fields.removeByName('escala_semanal')
      app.save(col)
    }
  },
)
