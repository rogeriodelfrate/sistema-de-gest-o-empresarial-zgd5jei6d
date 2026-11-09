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

    // Look at item 1 (which was emitted at 01:59:38Z) or query Focus directly for REC020_SRV_mw8jsjls
    const item1 = hist[1] || {}

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', 'ITEM1: ' + JSON.stringify(item1))
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
