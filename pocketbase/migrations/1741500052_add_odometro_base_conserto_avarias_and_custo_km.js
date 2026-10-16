migrate(
  (app) => {
    // 1. vehicles: adicionar km_base_odometro (NumberField, default 0)
    const vehiclesCol = app.findCollectionByNameOrId('vehicles')
    if (!vehiclesCol.fields.getByName('km_base_odometro')) {
      vehiclesCol.fields.add(
        new NumberField({
          name: 'km_base_odometro',
          min: 0,
        }),
      )
      app.save(vehiclesCol)
    }

    // 2. vehicle_usage_logs: adicionar campos de conserto de avarias
    const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
    let usageLogsChanged = false

    if (!usageLogsCol.fields.getByName('conserto_realizado')) {
      usageLogsCol.fields.add(
        new BoolField({
          name: 'conserto_realizado',
        }),
      )
      usageLogsChanged = true
    }
    if (!usageLogsCol.fields.getByName('conserto_data')) {
      usageLogsCol.fields.add(
        new DateField({
          name: 'conserto_data',
        }),
      )
      usageLogsChanged = true
    }
    if (!usageLogsCol.fields.getByName('conserto_descricao')) {
      usageLogsCol.fields.add(
        new TextField({
          name: 'conserto_descricao',
        }),
      )
      usageLogsChanged = true
    }
    if (!usageLogsCol.fields.getByName('conserto_custo')) {
      usageLogsCol.fields.add(
        new NumberField({
          name: 'conserto_custo',
          min: 0,
        }),
      )
      usageLogsChanged = true
    }
    if (!usageLogsCol.fields.getByName('conserto_responsavel')) {
      usageLogsCol.fields.add(
        new TextField({
          name: 'conserto_responsavel',
        }),
      )
      usageLogsChanged = true
    }

    if (usageLogsChanged) {
      app.save(usageLogsCol)
    }

    // 3. company_settings: adicionar custo_deslocamento_km se ainda não existir
    const companySettingsCol = app.findCollectionByNameOrId('company_settings')
    if (!companySettingsCol.fields.getByName('custo_deslocamento_km')) {
      companySettingsCol.fields.add(
        new NumberField({
          name: 'custo_deslocamento_km',
          min: 0,
        }),
      )
      app.save(companySettingsCol)
    }

    // 4. Idempotente: Zerar odômetro do veículo Fiat Uno (ID 'pcuy35pcgsle5wr') preservando o histórico
    // Grava km_base_odometro = 243280 e km_atual = 0 (se km_atual > 0)
    try {
      const uno = app.findRecordById('vehicles', 'pcuy35pcgsle5wr')
      if (uno) {
        const currentKm = uno.get('km_atual') || 0
        const currentBase = uno.get('km_base_odometro') || 0
        if (currentKm > 0 && currentBase === 0) {
          uno.set('km_base_odometro', currentKm)
          uno.set('km_atual', 0)
          app.save(uno)
        }
      }
    } catch (err) {
      console.warn('Veículo pcuy35pcgsle5wr não encontrado ou já zerado:', err)
    }
  },
  (app) => {
    // Reverter campos adicionados se necessário
    try {
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')
      if (vehiclesCol.fields.getByName('km_base_odometro')) {
        vehiclesCol.fields.removeByName('km_base_odometro')
        app.save(vehiclesCol)
      }
    } catch (_) {}

    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      const fieldsToRemove = [
        'conserto_realizado',
        'conserto_data',
        'conserto_descricao',
        'conserto_custo',
        'conserto_responsavel',
      ]
      let changed = false
      for (const f of fieldsToRemove) {
        if (usageLogsCol.fields.getByName(f)) {
          usageLogsCol.fields.removeByName(f)
          changed = true
        }
      }
      if (changed) app.save(usageLogsCol)
    } catch (_) {}

    try {
      const companySettingsCol = app.findCollectionByNameOrId('company_settings')
      if (companySettingsCol.fields.getByName('custo_deslocamento_km')) {
        companySettingsCol.fields.removeByName('custo_deslocamento_km')
        app.save(companySettingsCol)
      }
    } catch (_) {}
  },
)
