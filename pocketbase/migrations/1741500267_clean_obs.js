migrate(
  (app) => {
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    const hist = JSON.parse(inv.getString('historico_status'))
    const first = hist[0]
    const d = first.detalhes || []
    const lines = d
      .map((x) => `Ref ${x.ref}: status "${x.status}" (${x.mensagem || 'sem mensagem'})`)
      .join('; ')
    inv.set(
      'observacoes',
      'Referente à Proposta Comercial 264/26 — Instalação Catracas Speed Gate. Consulta Focus: ' +
        lines,
    )
    app.save(inv)
  },
  (app) => {},
)
