migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    if (!col.fields.getByName('dias_semana')) {
      col.fields.add(new JSONField({ name: 'dias_semana' }))
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    const field = col.fields.getByName('dias_semana')
    if (field) {
      col.fields.removeByName('dias_semana')
      app.save(col)
    }
  },
)
