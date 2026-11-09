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

    // Get index 0 and 1
    const item0 = hist[0]
    const item1 = hist[1]

    let out =
      'ITEM0_MOTIVO:\n' +
      (item0 ? item0.motivo : 'null') +
      '\n\nITEM1_MOTIVO:\n' +
      (item1 ? item1.motivo : 'null')

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', out.substring(0, 3800))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
