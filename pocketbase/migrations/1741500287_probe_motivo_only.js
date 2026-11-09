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

    const errEntry = hist.find((h) => h.situacao_provedor === 'erro_autorizacao') || hist[0]

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set(
          'texto_padrao_observacoes',
          (errEntry.motivo || 'sem motivo').substring(0, 1000),
        )
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
