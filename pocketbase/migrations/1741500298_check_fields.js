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

    // Find index of entry with data 2026-11-09T01:59:42.210Z
    const idx = hist.findIndex((h) => h.data === '2026-11-09T01:59:42.210Z')
    const entry = idx >= 0 ? hist[idx] : null

    // Let's also check invoice fields: mensagem_sefaz, erro_validacao, status, situacao_provedor
    const info = {
      idx: idx,
      entry: entry,
      invoice_situacao_provedor: inv.getString('situacao_provedor'),
      invoice_status_servico: inv.getString('status_servico'),
      invoice_motivo_rejeicao: inv.getString('motivo_rejeicao'),
      invoice_mensagem_sefaz: inv.getString('mensagem_sefaz'),
      invoice_numero_provedor: inv.getString('numero_provedor'),
    }

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', JSON.stringify(info).substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
