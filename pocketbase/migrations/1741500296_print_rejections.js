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

    // Find any entry where motivo contains "Rejeição" or "E0" or "erro" or "Erro" or "Focus"
    const rej = hist.filter(
      (h) =>
        h.motivo &&
        (h.motivo.includes('Rejeição') ||
          h.motivo.includes('SEFAZ') ||
          h.motivo.includes('erro') ||
          h.motivo.includes('Erro') ||
          h.motivo.includes('E0')),
    )

    const text = JSON.stringify(rej, null, 2)

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', ('REJ_LIST: ' + text).substring(0, 3800))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
