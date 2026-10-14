// pocketbase/migrations/1741500046_add_split_invoice_support.js
migrate(
  (app) => {
    const colInvoices = app.findCollectionByNameOrId('invoices')

    // 1. Campo fatura_pai (relação com a própria coleção invoices)
    if (!colInvoices.fields.getByName('fatura_pai')) {
      colInvoices.fields.add(
        new RelationField({
          name: 'fatura_pai',
          collectionId: colInvoices.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
    }

    // 2. Campo nota_divisao_status: indica se a fatura é única, dividida (NF-e de produtos ou NFS-e de serviços) ou mãe
    if (!colInvoices.fields.getByName('nota_divisao')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'nota_divisao',
          values: ['unica', 'desdobrada_produto', 'desdobrada_servico', 'mae'],
          maxSelect: 1,
        }),
      )
    }

    // 3. Campo valor_produtos e valor_servicos na fatura para detalhamento rápido
    if (!colInvoices.fields.getByName('valor_produtos')) {
      colInvoices.fields.add(
        new NumberField({
          name: 'valor_produtos',
        }),
      )
    }

    if (!colInvoices.fields.getByName('valor_servicos')) {
      colInvoices.fields.add(
        new NumberField({
          name: 'valor_servicos',
        }),
      )
    }

    // 4. Adicionar índice em fatura_pai
    colInvoices.addIndex('idx_invoices_fatura_pai', false, 'fatura_pai', '')

    app.save(colInvoices)
  },
  (app) => {
    const colInvoices = app.findCollectionByNameOrId('invoices')
    try {
      colInvoices.removeIndex('idx_invoices_fatura_pai')
    } catch (_) {}
    if (colInvoices.fields.getByName('valor_servicos')) {
      colInvoices.fields.removeByName('valor_servicos')
    }
    if (colInvoices.fields.getByName('valor_produtos')) {
      colInvoices.fields.removeByName('valor_produtos')
    }
    if (colInvoices.fields.getByName('nota_divisao')) {
      colInvoices.fields.removeByName('nota_divisao')
    }
    if (colInvoices.fields.getByName('fatura_pai')) {
      colInvoices.fields.removeByName('fatura_pai')
    }
    app.save(colInvoices)
  },
)
