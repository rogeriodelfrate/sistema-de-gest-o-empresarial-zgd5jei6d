// pocketbase/migrations/1741500208_add_codigo_tributacao_municipal_nfsen.js
migrate(
  (app) => {
    // 1. Adicionar campo codigo_tributacao_municipal em fiscal_settings
    const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
    if (!colFiscal.fields.getByName('codigo_tributacao_municipal')) {
      colFiscal.fields.add(
        new TextField({
          name: 'codigo_tributacao_municipal',
          required: false,
        }),
      )
      app.save(colFiscal)
    }

    // 2. Adicionar campo codigo_tributacao_municipal em company_settings
    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (!colCompany.fields.getByName('codigo_tributacao_municipal')) {
      colCompany.fields.add(
        new TextField({
          name: 'codigo_tributacao_municipal',
          required: false,
        }),
      )
      app.save(colCompany)
    }

    // 3. Preencher default '001' no singleton de fiscal_settings se vazio
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs && !fs.getString('codigo_tributacao_municipal')) {
        fs.set('codigo_tributacao_municipal', '001')
        app.save(fs)
      }
    } catch (_) {}

    // 4. Preencher default '001' no singleton de company_settings se vazio
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs && !cs.getString('codigo_tributacao_municipal')) {
        cs.set('codigo_tributacao_municipal', '001')
        app.save(cs)
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
      if (colFiscal.fields.getByName('codigo_tributacao_municipal')) {
        colFiscal.fields.removeByName('codigo_tributacao_municipal')
        app.save(colFiscal)
      }
    } catch (_) {}
    try {
      const colCompany = app.findCollectionByNameOrId('company_settings')
      if (colCompany.fields.getByName('codigo_tributacao_municipal')) {
        colCompany.fields.removeByName('codigo_tributacao_municipal')
        app.save(colCompany)
      }
    } catch (_) {}
  },
)
