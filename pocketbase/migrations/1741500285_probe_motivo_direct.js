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
      hist = [{ raw: rawHist }]
    }

    const last = hist.length > 0 ? hist[0] : {} // unshift puts newest at [0]!

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        // Dump newest item, specifically motivo
        const motivo = last.motivo || JSON.stringify(last)
        settings.set('texto_padrao_observacoes', 'MOTIVO_REC020: ' + motivo)
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
