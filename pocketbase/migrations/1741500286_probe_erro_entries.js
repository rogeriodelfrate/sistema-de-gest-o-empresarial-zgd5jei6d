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

    // Find any entry with erro or erro_autorizacao or situacao_provedor
    const erroEntries = hist.filter(
      (h) =>
        h.situacao_provedor === 'erro_autorizacao' ||
        (h.motivo && h.motivo.includes('Rejeição')) ||
        (h.motivo && h.motivo.includes('erro')),
    )

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set(
          'texto_padrao_observacoes',
          'ERROS_REC020: ' + JSON.stringify(erroEntries).substring(0, 3000),
        )
        app.save(settings)
      }
    } catch (err) {
      console.log('Erro probe: ' + err)
    }
  },
  (app) => {},
)
