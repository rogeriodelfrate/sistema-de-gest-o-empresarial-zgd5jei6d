/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('proposals')
      let hasAprovadoEm = false
      let hasMotivoRecusa = false
      let hasClienteIp = false

      try {
        col.fields.getByName('respondido_em')
        hasAprovadoEm = true
      } catch (_) {}

      try {
        col.fields.getByName('motivo_recusa')
        hasMotivoRecusa = true
      } catch (_) {}

      try {
        col.fields.getByName('cliente_ip')
        hasClienteIp = true
      } catch (_) {}

      if (!hasAprovadoEm) {
        col.fields.add(new DateField({ name: 'respondido_em', required: false }))
      }
      if (!hasMotivoRecusa) {
        col.fields.add(new TextField({ name: 'motivo_recusa', required: false }))
      }
      if (!hasClienteIp) {
        col.fields.add(new TextField({ name: 'cliente_ip', required: false }))
      }

      app.save(col)
      console.log(
        '[0033] Campos respondido_em, motivo_recusa e cliente_ip adicionados a proposals.',
      )
    } catch (err) {
      console.error('[0033] Erro na migration:', err)
      throw err
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('proposals')
      col.fields.removeByName('respondido_em')
      col.fields.removeByName('motivo_recusa')
      col.fields.removeByName('cliente_ip')
      app.save(col)
    } catch (_) {}
  },
)
