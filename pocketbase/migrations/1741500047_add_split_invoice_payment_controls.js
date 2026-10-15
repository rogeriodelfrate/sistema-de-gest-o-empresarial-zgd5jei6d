// pocketbase/migrations/1741500047_add_split_invoice_payment_controls.js
migrate(
  (app) => {
    const colInvoices = app.findCollectionByNameOrId('invoices')

    // 1. Atualizar valores permitidos do campo 'status' para incluir 'Parcialmente Paga'
    const statusField = colInvoices.fields.getByName('status')
    if (statusField) {
      statusField.values = [
        'Rascunho',
        'Emitida',
        'Parcialmente Paga',
        'Paga',
        'Vencida',
        'Cancelada',
      ]
      statusField.maxSelect = 1
    }

    // 2. Status independente por bloco
    if (!colInvoices.fields.getByName('status_produto')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'status_produto',
          values: ['Pendente', 'Pago', 'Vencido', 'Cancelado'],
          maxSelect: 1,
        }),
      )
    }

    if (!colInvoices.fields.getByName('status_servico')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'status_servico',
          values: ['Pendente', 'Pago', 'Vencido', 'Cancelado'],
          maxSelect: 1,
        }),
      )
    }

    // 3. Vencimentos independentes por bloco
    if (!colInvoices.fields.getByName('data_vencimento_produto')) {
      colInvoices.fields.add(
        new DateField({
          name: 'data_vencimento_produto',
        }),
      )
    }

    if (!colInvoices.fields.getByName('data_vencimento_servico')) {
      colInvoices.fields.add(
        new DateField({
          name: 'data_vencimento_servico',
        }),
      )
    }

    // 4. Datas de liquidação/baixa independentes por bloco
    if (!colInvoices.fields.getByName('data_pagamento_produto')) {
      colInvoices.fields.add(
        new DateField({
          name: 'data_pagamento_produto',
        }),
      )
    }

    if (!colInvoices.fields.getByName('data_pagamento_servico')) {
      colInvoices.fields.add(
        new DateField({
          name: 'data_pagamento_servico',
        }),
      )
    }

    app.save(colInvoices)
  },
  (app) => {
    const colInvoices = app.findCollectionByNameOrId('invoices')

    if (colInvoices.fields.getByName('data_pagamento_servico')) {
      colInvoices.fields.removeByName('data_pagamento_servico')
    }
    if (colInvoices.fields.getByName('data_pagamento_produto')) {
      colInvoices.fields.removeByName('data_pagamento_produto')
    }
    if (colInvoices.fields.getByName('data_vencimento_servico')) {
      colInvoices.fields.removeByName('data_vencimento_servico')
    }
    if (colInvoices.fields.getByName('data_vencimento_produto')) {
      colInvoices.fields.removeByName('data_vencimento_produto')
    }
    if (colInvoices.fields.getByName('status_servico')) {
      colInvoices.fields.removeByName('status_servico')
    }
    if (colInvoices.fields.getByName('status_produto')) {
      colInvoices.fields.removeByName('status_produto')
    }

    const statusField = colInvoices.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Rascunho', 'Emitida', 'Paga', 'Vencida', 'Cancelada']
      statusField.maxSelect = 1
    }

    app.save(colInvoices)
  },
)
