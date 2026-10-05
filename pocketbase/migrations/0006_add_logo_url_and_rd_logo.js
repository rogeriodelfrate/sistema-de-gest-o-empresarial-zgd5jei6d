migrate(
  (app) => {
    // 1. Garantir existência do campo logo_url em company_settings
    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (!colCompany.fields.getByName('logo_url')) {
      colCompany.fields.add(new TextField({ name: 'logo_url' }))
      app.save(colCompany)
    }

    // 2. Preencher logotipo oficial RD no registro singleton
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      // Se logo_url estiver vazio ou não definido, apontamos para o asset oficial
      const currentLogo = cs.getString('logo_url')
      if (!currentLogo || currentLogo.trim() === '') {
        cs.set('logo_url', '/assets/logo-rd.png')
        app.save(cs)
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs.getString('logo_url') === '/assets/logo-rd.png') {
        cs.set('logo_url', '')
        app.save(cs)
      }
    } catch (_) {}
  },
)
