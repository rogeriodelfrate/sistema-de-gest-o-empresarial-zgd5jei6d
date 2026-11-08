/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const rec = app.findRecordById('invoices', 'ybw94m5ype6pj1m')
      if (rec) {
        rec.set('status_produto', 'Autorizada')
        rec.set('numero_nfe_oficial', '246701')
        app.save(rec)
        console.log(
          '[1741500274_sync_rec020_status_produto] REC-020 mae salva com status_produto=Autorizada',
        )
      }

      try {
        const ch = app.findRecordById('invoices', 'r1skcgnl3iv8box')
        if (ch) {
          ch.set('status_produto', 'Autorizada')
          ch.set('numero_nfe_oficial', '246701')
          app.save(ch)
          console.log(
            '[1741500274_sync_rec020_status_produto] REC-020 filha salva com status_produto=Autorizada',
          )
        }
      } catch (eCh) {
        console.log('[1741500274_sync_rec020_status_produto] Erro filha:', eCh)
      }
    } catch (err) {
      console.error('[1741500274_sync_rec020_status_produto] Erro mae:', err)
    }
  },
  (app) => {
    // no-op revert
  },
)
