migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('serial_numbers')
    const prodField = col.fields.getByName('produto')
    if (prodField) {
      prodField.required = false
    }
    if (!col.fields.getByName('descricao_equipamento')) {
      col.fields.add(new TextField({ name: 'descricao_equipamento' }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('serial_numbers')
    if (col.fields.getByName('descricao_equipamento')) {
      col.fields.removeByName('descricao_equipamento')
    }
    app.save(col)
  },
)
