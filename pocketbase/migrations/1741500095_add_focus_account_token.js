migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('fiscal_settings')
    if (!col.fields.getByName('focus_account_token')) {
      col.fields.add(
        new TextField({
          name: 'focus_account_token',
          required: false,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('fiscal_settings')
    const field = col.fields.getByName('focus_account_token')
    if (field) {
      col.fields.remove(field)
      app.save(col)
    }
  },
)
