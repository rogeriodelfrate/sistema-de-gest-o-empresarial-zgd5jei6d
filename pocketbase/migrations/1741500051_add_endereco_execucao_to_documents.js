migrate(
  (app) => {
    const clientAddressesCol = app.findCollectionByNameOrId('client_addresses')

    // 1. Adicionar endereco_execucao em proposals
    const proposalsCol = app.findCollectionByNameOrId('proposals')
    if (!proposalsCol.fields.getByName('endereco_execucao')) {
      proposalsCol.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: clientAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(proposalsCol)
    }

    // 2. Adicionar endereco_execucao em quotes
    const quotesCol = app.findCollectionByNameOrId('quotes')
    if (!quotesCol.fields.getByName('endereco_execucao')) {
      quotesCol.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: clientAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(quotesCol)
    }

    // 3. Adicionar endereco_execucao em contracts
    const contractsCol = app.findCollectionByNameOrId('contracts')
    if (!contractsCol.fields.getByName('endereco_execucao')) {
      contractsCol.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: clientAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(contractsCol)
    }

    // 4. Adicionar endereco_execucao em invoices
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    if (!invoicesCol.fields.getByName('endereco_execucao')) {
      invoicesCol.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: clientAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(invoicesCol)
    }

    // 5. Adicionar endereco_execucao em projects
    const projectsCol = app.findCollectionByNameOrId('projects')
    if (!projectsCol.fields.getByName('endereco_execucao')) {
      projectsCol.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: clientAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(projectsCol)
    }
  },
  (app) => {
    const collections = ['proposals', 'quotes', 'contracts', 'invoices', 'projects']
    for (const colName of collections) {
      try {
        const col = app.findCollectionByNameOrId(colName)
        if (col.fields.getByName('endereco_execucao')) {
          col.fields.removeByName('endereco_execucao')
          app.save(col)
        }
      } catch (_) {}
    }
  },
)
