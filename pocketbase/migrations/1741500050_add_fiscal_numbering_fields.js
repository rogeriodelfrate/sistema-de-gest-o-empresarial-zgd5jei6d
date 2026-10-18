// pocketbase/migrations/1741500050_add_fiscal_numbering_fields.js
// Adiciona campos de controle e verificação automática de numeração para NFS-e e NF-e em fiscal_settings

migrate(
  (app) => {
    const fiscalSettings = app.findCollectionByNameOrId('fiscal_settings')

    // Campos para NFS-e
    if (!fiscalSettings.fields.getByName('serie_nfse')) {
      fiscalSettings.fields.add(
        new TextField({
          name: 'serie_nfse',
          required: false,
        }),
      )
    }

    if (!fiscalSettings.fields.getByName('proximo_numero_nfse')) {
      fiscalSettings.fields.add(
        new NumberField({
          name: 'proximo_numero_nfse',
          required: false,
        }),
      )
    }

    if (!fiscalSettings.fields.getByName('ultimo_numero_nfse_autorizado')) {
      fiscalSettings.fields.add(
        new NumberField({
          name: 'ultimo_numero_nfse_autorizado',
          required: false,
        }),
      )
    }

    // Campos para NF-e (Materiais)
    if (!fiscalSettings.fields.getByName('serie_nfe')) {
      fiscalSettings.fields.add(
        new TextField({
          name: 'serie_nfe',
          required: false,
        }),
      )
    }

    if (!fiscalSettings.fields.getByName('proximo_numero_nfe')) {
      fiscalSettings.fields.add(
        new NumberField({
          name: 'proximo_numero_nfe',
          required: false,
        }),
      )
    }

    if (!fiscalSettings.fields.getByName('ultimo_numero_nfe_autorizado')) {
      fiscalSettings.fields.add(
        new NumberField({
          name: 'ultimo_numero_nfe_autorizado',
          required: false,
        }),
      )
    }

    // Flag de verificação automática
    if (!fiscalSettings.fields.getByName('verificacao_automatica_numeracao')) {
      fiscalSettings.fields.add(
        new BoolField({
          name: 'verificacao_automatica_numeracao',
          required: false,
        }),
      )
    }

    app.save(fiscalSettings)

    // Atualiza o singleton padrão se existir
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        if (!fs.getString('serie_nfse')) fs.set('serie_nfse', '1')
        if (!fs.getInt('proximo_numero_nfse')) fs.set('proximo_numero_nfse', 1)
        if (!fs.getString('serie_nfe')) fs.set('serie_nfe', '1')
        if (!fs.getInt('proximo_numero_nfe')) fs.set('proximo_numero_nfe', 1)
        fs.set('verificacao_automatica_numeracao', true)
        app.save(fs)
      }
    } catch (_) {}

    // Também adiciona campos de registro de número/série na tabela invoices
    const invoices = app.findCollectionByNameOrId('invoices')
    if (!invoices.fields.getByName('numero_rps')) {
      invoices.fields.add(
        new TextField({
          name: 'numero_rps',
          required: false,
        }),
      )
    }
    if (!invoices.fields.getByName('serie_rps')) {
      invoices.fields.add(
        new TextField({
          name: 'serie_rps',
          required: false,
        }),
      )
    }
    if (!invoices.fields.getByName('numero_nfe_oficial')) {
      invoices.fields.add(
        new TextField({
          name: 'numero_nfe_oficial',
          required: false,
        }),
      )
    }
    if (!invoices.fields.getByName('serie_nfe_oficial')) {
      invoices.fields.add(
        new TextField({
          name: 'serie_nfe_oficial',
          required: false,
        }),
      )
    }
    if (!invoices.fields.getByName('numeracao_avancada_info')) {
      invoices.fields.add(
        new TextField({
          name: 'numeracao_avancada_info',
          required: false,
        }),
      )
    }
    app.save(invoices)
  },
  (app) => {
    // Rollback não destrutivo
  },
)
