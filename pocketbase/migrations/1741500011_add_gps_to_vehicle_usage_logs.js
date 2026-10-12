migrate(
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      let changed = false

      if (!usageLogsCol.fields.getByName('latitude')) {
        usageLogsCol.fields.add(new NumberField({ name: 'latitude', required: false }))
        changed = true
      }
      if (!usageLogsCol.fields.getByName('longitude')) {
        usageLogsCol.fields.add(new NumberField({ name: 'longitude', required: false }))
        changed = true
      }
      if (!usageLogsCol.fields.getByName('localizacao_precisao')) {
        usageLogsCol.fields.add(new NumberField({ name: 'localizacao_precisao', required: false }))
        changed = true
      }
      if (!usageLogsCol.fields.getByName('sem_geolocalizacao')) {
        usageLogsCol.fields.add(new BoolField({ name: 'sem_geolocalizacao', required: false }))
        changed = true
      }
      if (!usageLogsCol.fields.getByName('localizacao_texto')) {
        usageLogsCol.fields.add(new TextField({ name: 'localizacao_texto', required: false }))
        changed = true
      }

      if (changed) {
        app.save(usageLogsCol)
      }
    } catch (e) {
      console.log('Erro ao atualizar vehicle_usage_logs com geolocalizacao:', e)
    }
  },
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      usageLogsCol.fields.removeByName('latitude')
      usageLogsCol.fields.removeByName('longitude')
      usageLogsCol.fields.removeByName('localizacao_precisao')
      usageLogsCol.fields.removeByName('sem_geolocalizacao')
      usageLogsCol.fields.removeByName('localizacao_texto')
      app.save(usageLogsCol)
    } catch (_) {}
  },
)
