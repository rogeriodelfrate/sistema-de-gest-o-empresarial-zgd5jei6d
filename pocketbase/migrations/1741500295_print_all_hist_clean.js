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

    // Print all elements of hist, each with index, data, situacao_provedor, and motivo
    let text = ''
    hist.forEach((h, idx) => {
      text += `[${idx}] date=${h.data} sit=${h.situacao_provedor} mot=${h.motivo}\n`
    })

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', text.substring(0, 3800))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
