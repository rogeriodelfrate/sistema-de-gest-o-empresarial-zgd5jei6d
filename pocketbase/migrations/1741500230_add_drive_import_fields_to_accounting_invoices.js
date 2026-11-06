/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        // Campos opcionais para rastrear importação e arquivo de origem
        let changed = false
        const hasOrigem = col.fields.some((f) => f.name === 'origem_lancamento')
        if (!hasOrigem) {
          col.fields.add(
            new SelectField({
              name: 'origem_lancamento',
              values: ['manual', 'drive_import', 'sistema'],
              maxSelect: 1,
              required: false,
            }),
          )
          changed = true
        }

        const hasDriveFileId = col.fields.some((f) => f.name === 'drive_file_id')
        if (!hasDriveFileId) {
          col.fields.add(
            new TextField({
              name: 'drive_file_id',
              required: false,
            }),
          )
          changed = true
        }

        const hasDriveFileName = col.fields.some((f) => f.name === 'drive_file_name')
        if (!hasDriveFileName) {
          col.fields.add(
            new TextField({
              name: 'drive_file_name',
              required: false,
            }),
          )
          changed = true
        }

        if (changed) {
          app.save(col)
        }
      }
    } catch (e) {
      console.log('Erro ao atualizar accounting_invoices com campos de drive_import:', e)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        col.fields.removeByName('origem_lancamento')
        col.fields.removeByName('drive_file_id')
        col.fields.removeByName('drive_file_name')
        app.save(col)
      }
    } catch (e) {
      // ignore
    }
  },
)
