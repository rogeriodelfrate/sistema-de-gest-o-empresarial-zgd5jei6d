migrate(
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      let changed = false

      // 1. Tipo da avaria: 'interna' | 'externa'
      if (!usageLogsCol.fields.getByName('tipo_avaria')) {
        usageLogsCol.fields.add(
          new TextField({
            name: 'tipo_avaria',
            required: false,
          }),
        )
        changed = true
      }

      // 2. Pontos no diagrama para avaria externa (JSON array de { id, x, y, zona, descricao })
      if (!usageLogsCol.fields.getByName('avarias_pontos_json')) {
        usageLogsCol.fields.add(
          new JSONField({
            name: 'avarias_pontos_json',
            required: false,
          }),
        )
        changed = true
      }

      if (changed) {
        app.save(usageLogsCol)
      }
    } catch (e) {
      console.log(
        'Erro ao adicionar campos de avaria (tipo_avaria e avarias_pontos_json) em vehicle_usage_logs:',
        e,
      )
      throw e
    }
  },
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      usageLogsCol.fields.removeByName('tipo_avaria')
      usageLogsCol.fields.removeByName('avarias_pontos_json')
      app.save(usageLogsCol)
    } catch (_) {}
  },
)
