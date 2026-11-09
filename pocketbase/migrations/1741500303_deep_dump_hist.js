/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    let inv = null
    try {
      inv = app.findFirstRecordByFilter('invoices', "numero = 'REC-020-SRV'")
    } catch (e) {
      return
    }
    if (!inv) return

    const rawHist = inv.getString('historico_status')
    let hist = []
    try {
      hist = JSON.parse(rawHist || '[]')
    } catch (e) {
      hist = []
    }

    // Dump all entries in hist with keys and values
    let dump = ''
    hist.forEach((h, i) => {
      dump += `--- Entry ${i} (${h.data}) ---\n`
      for (const k in h) {
        dump += `  ${k}: ${JSON.stringify(h[k])}\n`
      }
    })

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', dump.substring(0, 3800))
        settings.set(
          'slogan',
          ('TOTAL_ENTRIES: ' + hist.length + ' | E0: ' + JSON.stringify(hist[0])).substring(0, 500),
        )
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
