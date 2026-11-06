/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const record = app.findFirstRecordByFilter('company_settings', 'singleton_key = "only"')
      if (record) {
        const currentObs = record.getString('texto_padrao_observacoes')
        if (
          currentObs &&
          (currentObs.startsWith('SCAN_') ||
            currentObs.startsWith('CRON_') ||
            currentObs.startsWith('DRIVE_FILES_') ||
            currentObs.startsWith('DIRECT_SCAN_') ||
            currentObs.startsWith('FOLDERS:'))
        ) {
          record.set('texto_padrao_observacoes', '')
          app.save(record)
        }
      }
    } catch (err) {
      console.log('[cleanup_migration] Erro ao limpar company_settings:', err)
    }
  },
  (app) => {
    // no-op down
  },
)
