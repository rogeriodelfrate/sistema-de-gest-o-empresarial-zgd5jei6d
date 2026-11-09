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

    // Find the item with timestamp 2026-11-09T01:59:42.210Z specifically
    const target =
      hist.find((h) => h.data === '2026-11-09T01:59:42.210Z') ||
      hist.find((h) => h.situacao_provedor === 'erro_autorizacao') ||
      {}

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', 'MOTIVO_0159: ' + (target.motivo || 'N/A'))
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
