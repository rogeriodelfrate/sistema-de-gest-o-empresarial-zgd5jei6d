migrate(
  (app) => {
    // 1. Adicionar campo codigo_municipal em products
    const colProd = app.findCollectionByNameOrId('products')
    if (!colProd.fields.getByName('codigo_municipal')) {
      colProd.fields.add(new TextField({ name: 'codigo_municipal' }))
    }
    app.save(colProd)

    // 2. Adicionar campo codigo_municipal em invoice_items para emissão/faturamento de NFS-e
    const colInvItems = app.findCollectionByNameOrId('invoice_items')
    if (!colInvItems.fields.getByName('codigo_municipal')) {
      colInvItems.fields.add(new TextField({ name: 'codigo_municipal' }))
    }
    if (!colInvItems.fields.getByName('cnae')) {
      colInvItems.fields.add(new TextField({ name: 'cnae' }))
    }
    if (!colInvItems.fields.getByName('lc116')) {
      colInvItems.fields.add(new TextField({ name: 'lc116' }))
    }
    app.save(colInvItems)

    // 3. Adicionar campo cnaes em fiscal_settings e company_settings
    try {
      const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
      if (!colFiscal.fields.getByName('cnae_principal')) {
        colFiscal.fields.add(new TextField({ name: 'cnae_principal' }))
      }
      if (!colFiscal.fields.getByName('cnaes_secundarios')) {
        colFiscal.fields.add(new JSONField({ name: 'cnaes_secundarios' }))
      }
      app.save(colFiscal)

      // Atualizar singleton de fiscal_settings se existir com CNAE padrão da RD Engenharia
      try {
        const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fs && !fs.getString('cnae_principal')) {
          fs.set('cnae_principal', '43.21-5-00')
          fs.set('cnaes_secundarios', [
            '43.22-3-01',
            '43.29-1-04',
            '71.12-0-00',
            '80.20-0-01',
            '95.21-5-00',
          ])
          app.save(fs)
        }
      } catch (_) {}
    } catch (_) {}

    try {
      const colCompany = app.findCollectionByNameOrId('company_settings')
      if (!colCompany.fields.getByName('cnaes')) {
        colCompany.fields.add(new JSONField({ name: 'cnaes' }))
      }
      app.save(colCompany)

      try {
        const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
        if (
          cs &&
          (!cs.get('cnaes') || (Array.isArray(cs.get('cnaes')) && cs.get('cnaes').length === 0))
        ) {
          cs.set('cnaes', [
            '43.21-5-00 - Instalação e manutenção elétrica',
            '43.22-3-01 - Instalações hidráulicas, sanitárias e de gás',
            '43.29-1-04 - Montagem e instalação de sistemas de prevenção contra incêndio',
            '71.12-0-00 - Serviços de engenharia',
            '80.20-0-01 - Atividades de monitoramento de sistemas de segurança eletrônica',
            '95.21-5-00 - Reparação e manutenção de equipamentos eletroeletrônicos',
          ])
          app.save(cs)
        }
      } catch (_) {}
    } catch (_) {}
  },
  (app) => {
    try {
      const colProd = app.findCollectionByNameOrId('products')
      if (colProd.fields.getByName('codigo_municipal')) {
        colProd.fields.removeByName('codigo_municipal')
        app.save(colProd)
      }
    } catch (_) {}

    try {
      const colInvItems = app.findCollectionByNameOrId('invoice_items')
      if (colInvItems.fields.getByName('codigo_municipal')) {
        colInvItems.fields.removeByName('codigo_municipal')
      }
      if (colInvItems.fields.getByName('cnae')) {
        colInvItems.fields.removeByName('cnae')
      }
      if (colInvItems.fields.getByName('lc116')) {
        colInvItems.fields.removeByName('lc116')
      }
      app.save(colInvItems)
    } catch (_) {}

    try {
      const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
      if (colFiscal.fields.getByName('cnae_principal')) {
        colFiscal.fields.removeByName('cnae_principal')
      }
      if (colFiscal.fields.getByName('cnaes_secundarios')) {
        colFiscal.fields.removeByName('cnaes_secundarios')
      }
      app.save(colFiscal)
    } catch (_) {}

    try {
      const colCompany = app.findCollectionByNameOrId('company_settings')
      if (colCompany.fields.getByName('cnaes')) {
        colCompany.fields.removeByName('cnaes')
      }
      app.save(colCompany)
    } catch (_) {}
  },
)
