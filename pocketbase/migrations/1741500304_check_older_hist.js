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

    // Look at entries from index 2 onwards! (0 was 01:59:42Z, 1 was 01:59:38Z)
    // Let's see what is at index 2, 3, 4, 5...
    const older = hist
      .slice(2, 8)
      .map((h, i) => `[${i + 2}] ${h.data} sit=${h.situacao_provedor} mot=${h.motivo}`)

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', older.join(' \n ').substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
