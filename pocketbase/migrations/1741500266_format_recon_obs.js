migrate(
  (app) => {
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    const hist = JSON.parse(inv.getString('historico_status'))
    const first = hist[0]
    const d = first.detalhes || []
    const lines = d
      .map((x) => `${x.ref} -> http=${x.http}, status=${x.status}, msg=${x.mensagem}`)
      .join(' || ')
    inv.set(
      'observacoes',
      'Referente à Proposta Comercial 264/26 — Instalação Catracas Speed Gate | RECON_CHECK: ' +
        lines,
    )
    app.save(inv)
  },
  (app) => {},
)
