migrate(
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('ocultar_valores_servicos')) {
      colProposals.fields.add(new BoolField({ name: 'ocultar_valores_servicos' }))
    }
    app.save(colProposals)
  },
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (colProposals.fields.getByName('ocultar_valores_servicos')) {
      colProposals.fields.removeByName('ocultar_valores_servicos')
    }
    app.save(colProposals)
  },
)
