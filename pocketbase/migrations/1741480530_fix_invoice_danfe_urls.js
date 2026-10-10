/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      // Garantir atualização de faturas com url_provedor antiga ou inválida
      const invoices = app.findRecordsByFilter(
        'invoices',
        "url_provedor ~ 'focus_nfe.com.br' || url_provedor ~ 'fiscal.'",
        '-created',
        500,
        0,
      )

      for (let i = 0; i < invoices.length; i++) {
        const inv = invoices[i]
        const numProv = (
          inv.getString('numero_provedor') ||
          inv.getString('numero') ||
          inv.id
        ).trim()
        const newUrl = '/backend/v1/fiscal/nfe/' + encodeURIComponent(numProv) + '/danfe'
        inv.set('url_provedor', newUrl)
        app.save(inv)
      }

      // Garantir fatura REC-002
      try {
        const rec002 = app.findRecordById('invoices', 'o9fnxjliwzk7bak')
        if (rec002) {
          const numProv = (rec002.getString('numero_provedor') || 'NFE-159334').trim()
          rec002.set(
            'url_provedor',
            '/backend/v1/fiscal/nfe/' + encodeURIComponent(numProv) + '/danfe',
          )
          app.save(rec002)
        }
      } catch (_) {}
    } catch (err) {
      console.error(
        '[Migration 1741480530_fix_invoice_danfe_urls] Erro ao sincronizar URLs das faturas:',
        err,
      )
    }
  },
  (app) => {
    // Revert opcional
  },
)
