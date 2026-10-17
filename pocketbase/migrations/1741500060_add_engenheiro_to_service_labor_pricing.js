migrate(
  (app) => {
    // 1. Atualizar campo estrutura_execucao na collection products para incluir opções com engenheiro
    const productsCol = app.findCollectionByNameOrId('products')
    const existingField = productsCol.fields.getByName('estrutura_execucao')

    const newValues = [
      '1 técnico',
      '1 técnico + 1 auxiliar',
      '2 técnicos',
      '1 técnico + 2 auxiliares',
      '2 técnicos + 2 auxiliares',
      '1 engenheiro',
      '1 engenheiro + 1 técnico',
      '1 engenheiro + 2 técnicos + 2 auxiliares',
    ]

    if (existingField) {
      existingField.values = newValues
    } else {
      productsCol.fields.add(
        new SelectField({
          name: 'estrutura_execucao',
          values: newValues,
          maxSelect: 1,
        }),
      )
    }
    app.save(productsCol)

    // 2. Expandir collection pricing_settings com salario_ref_engenheiro
    const pricingCol = app.findCollectionByNameOrId('pricing_settings')
    if (!pricingCol.fields.getByName('salario_ref_engenheiro')) {
      pricingCol.fields.add(new NumberField({ name: 'salario_ref_engenheiro' }))
    }
    app.save(pricingCol)

    // 3. Inicializar default de salario_ref_engenheiro no registro singleton 'default' (fallback padrão: 6250)
    try {
      const rec = app.findFirstRecordByData('pricing_settings', 'singleton_key', 'default')
      if (rec) {
        if (!rec.get('salario_ref_engenheiro')) {
          rec.set('salario_ref_engenheiro', 6250)
          app.save(rec)
        }
      }
    } catch (err) {
      console.log('Aviso ao inicializar default salario_ref_engenheiro em pricing_settings:', err)
    }
  },
  (app) => {
    // Reversão defensiva
    try {
      const productsCol = app.findCollectionByNameOrId('products')
      const existingField = productsCol.fields.getByName('estrutura_execucao')
      if (existingField) {
        existingField.values = [
          '1 técnico',
          '1 técnico + 1 auxiliar',
          '2 técnicos',
          '1 técnico + 2 auxiliares',
          '2 técnicos + 2 auxiliares',
        ]
        app.save(productsCol)
      }
    } catch (_) {}
  },
)
