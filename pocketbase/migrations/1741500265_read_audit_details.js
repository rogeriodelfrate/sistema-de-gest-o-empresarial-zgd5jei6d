migrate(
  (app) => {
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    const hist = JSON.parse(inv.getString('historico_status'))
    const first = hist[0]
    inv.set('observacoes', 'AUDIT_RESULT:' + JSON.stringify(first.detalhes))
    app.save(inv)
  },
  (app) => {},
)
