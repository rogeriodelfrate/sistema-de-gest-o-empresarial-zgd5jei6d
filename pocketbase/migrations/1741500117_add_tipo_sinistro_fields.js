/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir campo tipo_sinistro em vehicle_usage_logs de forma idempotente
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      if (usageLogsCol) {
        if (!usageLogsCol.fields.getByName('tipo_sinistro')) {
          usageLogsCol.fields.add(
            new TextField({
              name: 'tipo_sinistro',
              required: false,
            }),
          )
        }
        app.save(usageLogsCol)
      }
    } catch (e) {
      console.log('Aviso ao adicionar tipo_sinistro em vehicle_usage_logs:', e)
    }

    // 2. Garantir campo tipo_sinistro em vehicle_sinistro_procedures de forma idempotente
    try {
      const sinistroCol = app.findCollectionByNameOrId('vehicle_sinistro_procedures')
      if (sinistroCol) {
        if (!sinistroCol.fields.getByName('tipo_sinistro')) {
          sinistroCol.fields.add(
            new TextField({
              name: 'tipo_sinistro',
              required: false,
            }),
          )
        }
        app.save(sinistroCol)
      }
    } catch (e) {
      console.log('Aviso ao adicionar tipo_sinistro em vehicle_sinistro_procedures:', e)
    }
  },
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      if (usageLogsCol && usageLogsCol.fields.getByName('tipo_sinistro')) {
        usageLogsCol.fields.removeByName('tipo_sinistro')
        app.save(usageLogsCol)
      }
    } catch (_) {}

    try {
      const sinistroCol = app.findCollectionByNameOrId('vehicle_sinistro_procedures')
      if (sinistroCol && sinistroCol.fields.getByName('tipo_sinistro')) {
        sinistroCol.fields.removeByName('tipo_sinistro')
        app.save(sinistroCol)
      }
    } catch (_) {}
  },
)
