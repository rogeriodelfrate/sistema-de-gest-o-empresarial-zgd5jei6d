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

    // Find any entry in hist where motivo does NOT say "Nota autorizada e ativa"
    const nonAuth = hist.filter((h) => !h.motivo || !h.motivo.includes('Nota autorizada e ativa'))

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set(
          'slogan',
          (
            'NON_AUTH count=' +
            nonAuth.length +
            ': ' +
            JSON.stringify(nonAuth.slice(0, 3))
          ).substring(0, 500),
        )
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
