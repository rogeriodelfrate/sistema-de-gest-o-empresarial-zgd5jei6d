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

    // Find the entry at 2026-11-09T01:59:42.210Z
    const entry = hist.find((h) => h.data === '2026-11-09T01:59:42.210Z')

    // Let's also check all keys of this entry
    const fullEntry = JSON.stringify(entry)

    // And let's check what is in invocies.historico_status before and after that entry
    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', ('FULL_ENTRY: ' + fullEntry).substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
