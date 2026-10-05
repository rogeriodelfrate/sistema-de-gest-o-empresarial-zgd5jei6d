migrate(
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('prazo_execucao')) {
      colProposals.fields.add(new TextField({ name: 'prazo_execucao' }))
    }
    app.save(colProposals)

    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (!colQuotes.fields.getByName('prazo_execucao')) {
      colQuotes.fields.add(new TextField({ name: 'prazo_execucao' }))
    }
    app.save(colQuotes)
  },
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (colProposals.fields.getByName('prazo_execucao')) {
      colProposals.fields.removeByName('prazo_execucao')
    }
    app.save(colProposals)

    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (colQuotes.fields.getByName('prazo_execucao')) {
      colQuotes.fields.removeByName('prazo_execucao')
    }
    app.save(colQuotes)
  },
)
