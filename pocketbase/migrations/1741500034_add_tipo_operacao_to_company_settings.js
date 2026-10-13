migrate(
  (app) => {
    try {
      const companySettings = app.findCollectionByNameOrId('company_settings')
      if (!companySettings.fields.getByName('tipo_operacao')) {
        companySettings.fields.add(
          new SelectField({
            name: 'tipo_operacao',
            required: false,
            values: ['Ambos', 'Produtos', 'Serviços'],
            maxSelect: 1,
          }),
        )
        app.save(companySettings)
      }

      // Definir valor default 'Ambos' no singleton se ainda não definido
      try {
        const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
        if (cs && !cs.getString('tipo_operacao')) {
          cs.set('tipo_operacao', 'Ambos')
          app.save(cs)
        }
      } catch (errRec) {
        console.log('Registro singleton company_settings não encontrado ou já atualizado:', errRec)
      }
    } catch (e) {
      console.log('Erro ao adicionar tipo_operacao em company_settings:', e)
    }
  },
  (app) => {
    try {
      const companySettings = app.findCollectionByNameOrId('company_settings')
      companySettings.fields.removeByName('tipo_operacao')
      app.save(companySettings)
    } catch (_) {}
  },
)
