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

    // Map each item in hist with its index, data, situacao_provedor and motivo
    const mapped = hist
      .map((h, i) => `${i}|${h.data}|${h.situacao_provedor}|${h.motivo}`)
      .join(' === ')

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', mapped.substring(0, 4000))
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
