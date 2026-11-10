/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    if (!collection) return

    const validValues = [
      'Pendente',
      'Autorizada',
      'Pago',
      'Vencido',
      'Cancelado',
      'Erro',
      'NaoEmitida',
    ]

    const statusProdutoField = collection.fields.getByName('status_produto')
    if (statusProdutoField) {
      statusProdutoField.values = validValues
    }

    const statusServicoField = collection.fields.getByName('status_servico')
    if (statusServicoField) {
      statusServicoField.values = validValues
    }

    app.save(collection)
  },
  (app) => {
    // no-op down
  },
)
