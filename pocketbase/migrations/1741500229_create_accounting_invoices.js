/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    if (!app.hasTable('accounting_invoices')) {
      const col = new Collection({
        name: 'accounting_invoices',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'data_emissao',
            type: 'date',
            required: true,
          },
          {
            name: 'competencia',
            type: 'text',
            required: true,
          }, // formato YYYY-MM (ex: 2026-01)
          {
            name: 'tipo',
            type: 'select',
            values: ['produto', 'servico'],
            maxSelect: 1,
            required: true,
          },
          {
            name: 'numero_nota',
            type: 'text',
            required: true,
          },
          {
            name: 'valor_total',
            type: 'number',
            min: 0,
            required: false,
          },
          {
            name: 'cliente',
            type: 'text',
          },
          {
            name: 'observacao',
            type: 'text',
          },
          {
            name: 'created',
            type: 'autodate',
            onCreate: true,
            onUpdate: false,
          },
          {
            name: 'updated',
            type: 'autodate',
            onCreate: true,
            onUpdate: true,
          },
        ],
        indexes: [
          'CREATE INDEX idx_acc_inv_comp ON accounting_invoices (competencia)',
          'CREATE INDEX idx_acc_inv_data ON accounting_invoices (data_emissao)',
          'CREATE INDEX idx_acc_inv_tipo ON accounting_invoices (tipo)',
          'CREATE INDEX idx_acc_inv_num ON accounting_invoices (numero_nota)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        app.delete(col)
      }
    } catch (e) {
      // ignore
    }
  },
)
