migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('vehicles')

    // 1. Campo tem_seguro (bool)
    if (!col.fields.getByName('tem_seguro')) {
      col.fields.add(
        new BoolField({
          name: 'tem_seguro',
          required: false,
        }),
      )
    }

    // 2. Campo seguradora (text)
    if (!col.fields.getByName('seguradora')) {
      col.fields.add(
        new TextField({
          name: 'seguradora',
          required: false,
        }),
      )
    }

    // 3. Campo contato_sinistro (text)
    if (!col.fields.getByName('contato_sinistro')) {
      col.fields.add(
        new TextField({
          name: 'contato_sinistro',
          required: false,
        }),
      )
    }

    // 4. Campo numero_apolice (text)
    if (!col.fields.getByName('numero_apolice')) {
      col.fields.add(
        new TextField({
          name: 'numero_apolice',
          required: false,
        }),
      )
    }

    // 5. Campo validade_apolice (date)
    if (!col.fields.getByName('validade_apolice')) {
      col.fields.add(
        new DateField({
          name: 'validade_apolice',
          required: false,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('vehicles')
    const fieldsToRemove = [
      'tem_seguro',
      'seguradora',
      'contato_sinistro',
      'numero_apolice',
      'validade_apolice',
    ]
    for (const f of fieldsToRemove) {
      const field = col.fields.getByName(f)
      if (field) {
        col.fields.remove(field)
      }
    }
    app.save(col)
  },
)
