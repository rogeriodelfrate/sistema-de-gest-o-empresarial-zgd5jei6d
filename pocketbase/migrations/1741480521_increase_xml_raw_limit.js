migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('inbound_invoices')
    const field = col.fields.getByName('xml_raw')
    if (field) {
      field.max = 500000
    } else {
      col.fields.add(new TextField({ name: 'xml_raw', max: 500000 }))
    }
    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('inbound_invoices')
      const field = col.fields.getByName('xml_raw')
      if (field) {
        field.max = 5000
      }
      app.save(col)
    } catch (_) {}
  },
)
