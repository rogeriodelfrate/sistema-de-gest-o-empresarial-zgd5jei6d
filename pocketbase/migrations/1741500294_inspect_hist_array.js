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

    // Let's inspect hist entries in detail:
    const summaries = hist.map((h) => ({
      d: h.data,
      sit: h.situacao_provedor,
      mot: h.motivo,
      origem: h.origem,
      msg: h.mensagem,
      focus: h.status_focus,
    }))

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('texto_padrao_observacoes', JSON.stringify(summaries).substring(0, 3000))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
