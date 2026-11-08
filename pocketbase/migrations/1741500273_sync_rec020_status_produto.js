/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const rec = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
      if (rec) {
        rec.set('status_produto', 'Autorizada')
        rec.set('numero_nfe_oficial', '246701')
        app.save(rec)
      }

      try {
        const children = app.findRecordsByFilter(
          'invoices',
          'numero_provedor ~ "REC020_PRD"',
          'created',
          10,
          0,
        )
        for (const ch of children) {
          ch.set('status_produto', 'Autorizada')
          ch.set('numero_nfe_oficial', '246701')
          app.save(ch)
        }
      } catch (_) {}
    } catch (err) {
      console.error('[1741500273_sync_rec020_status_produto] Erro:', err)
    }
  },
  (app) => {
    // no-op revert
  },
)
