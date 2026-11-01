migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')

    // 1. dia_emissao (number)
    if (!col.fields.getByName('dia_emissao')) {
      col.fields.add(
        new NumberField({
          name: 'dia_emissao',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    if (col.fields.getByName('dia_emissao')) {
      col.fields.removeByName('dia_emissao')
      app.save(col)
    }
  },
)
