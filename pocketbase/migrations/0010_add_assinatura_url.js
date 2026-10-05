migrate(
  (app) => {
    // 1. Garantir existência do campo assinatura_url em company_settings
    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (!colCompany.fields.getByName('assinatura_url')) {
      colCompany.fields.add(new TextField({ name: 'assinatura_url' }))
      app.save(colCompany)
    }

    // 2. Preencher assinatura oficial RD no registro singleton se estiver vazio
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      const currentAssinatura = cs.getString('assinatura_url')
      if (!currentAssinatura || currentAssinatura.trim() === '') {
        cs.set('assinatura_url', '/assinatura-rd.png')
        app.save(cs)
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs.getString('assinatura_url') === '/assinatura-rd.png') {
        cs.set('assinatura_url', '')
        app.save(cs)
      }
    } catch (_) {}

    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (colCompany.fields.getByName('assinatura_url')) {
      colCompany.fields.removeByName('assinatura_url')
      app.save(colCompany)
    }
  },
)
