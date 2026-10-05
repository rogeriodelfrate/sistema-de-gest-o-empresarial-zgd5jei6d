migrate(
  (app) => {
    // 1. Atualizar campo status em proposals para incluir 'Em Andamento' e 'Concluída'
    const colProposals = app.findCollectionByNameOrId('proposals')
    const statusField = colProposals.fields.getByName('status')
    if (statusField) {
      statusField.values = [
        'Rascunho',
        'Enviada',
        'Aceita',
        'Em Andamento',
        'Concluída',
        'Rejeitada',
        'Contrato Gerado',
      ]
      statusField.maxSelect = 1
      app.save(colProposals)
    }

    // 2. Garantir campo link_proposta na tabela invoices para rastreabilidade direta e idempotência
    const colInvoices = app.findCollectionByNameOrId('invoices')
    if (!colInvoices.fields.getByName('link_proposta')) {
      colInvoices.fields.add(
        new RelationField({
          name: 'link_proposta',
          collectionId: colProposals.id,
          maxSelect: 1,
          required: false,
        }),
      )
      colInvoices.addIndex('idx_invoices_link_proposta', false, 'link_proposta', '')
      app.save(colInvoices)
    }

    // 3. Garantir campos link_nota_entrada e fornecedor_nota na tabela expenses para rastreabilidade de compras
    const colExpenses = app.findCollectionByNameOrId('expenses')
    if (!colExpenses.fields.getByName('link_nota_entrada')) {
      const colInbound = app.findCollectionByNameOrId('inbound_invoices')
      colExpenses.fields.add(
        new RelationField({
          name: 'link_nota_entrada',
          collectionId: colInbound.id,
          maxSelect: 1,
          required: false,
        }),
      )
    }
    if (!colExpenses.fields.getByName('numero_nota')) {
      colExpenses.fields.add(
        new TextField({
          name: 'numero_nota',
          required: false,
        }),
      )
    }
    if (!colExpenses.fields.getByName('fornecedor')) {
      colExpenses.fields.add(
        new TextField({
          name: 'fornecedor',
          required: false,
        }),
      )
    }
    app.save(colExpenses)
  },
  (app) => {
    // Reversão
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      const statusField = colProposals.fields.getByName('status')
      if (statusField) {
        statusField.values = ['Rascunho', 'Enviada', 'Aceita', 'Rejeitada', 'Contrato Gerado']
        app.save(colProposals)
      }
    } catch (_) {}
  },
)
