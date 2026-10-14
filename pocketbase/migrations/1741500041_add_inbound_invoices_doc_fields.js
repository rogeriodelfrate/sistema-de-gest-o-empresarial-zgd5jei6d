migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('inbound_invoices')

    // Campo tipo_documento: nfe (mercadorias/produtos) ou nfse (serviços)
    if (!col.fields.getByName('tipo_documento')) {
      col.fields.add(
        new SelectField({
          name: 'tipo_documento',
          values: ['nfe', 'nfse', 'cte'],
          maxSelect: 1,
        }),
      )
    }

    // Campo url_danfe / pdf da nota recebida
    if (!col.fields.getByName('url_danfe')) {
      col.fields.add(
        new TextField({
          name: 'url_danfe',
        }),
      )
    }

    // Campo data_cancelamento_provedor
    if (!col.fields.getByName('data_cancelamento_provedor')) {
      col.fields.add(
        new TextField({
          name: 'data_cancelamento_provedor',
        }),
      )
    }

    // Campo situacao_provedor
    if (!col.fields.getByName('situacao_provedor')) {
      col.fields.add(
        new TextField({
          name: 'situacao_provedor',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('inbound_invoices')
    const f1 = col.fields.getByName('tipo_documento')
    if (f1) col.fields.remove(f1)
    const f2 = col.fields.getByName('url_danfe')
    if (f2) col.fields.remove(f2)
    const f3 = col.fields.getByName('data_cancelamento_provedor')
    if (f3) col.fields.remove(f3)
    const f4 = col.fields.getByName('situacao_provedor')
    if (f4) col.fields.remove(f4)
    app.save(col)
  },
)
