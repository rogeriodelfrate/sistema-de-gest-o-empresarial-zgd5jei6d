/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')

    const statusProdutoField = collection.fields.getByName('status_produto')
    if (statusProdutoField) {
      statusProdutoField.values = [
        'Pendente',
        'Autorizada',
        'Pago',
        'Vencido',
        'Cancelado',
        'Erro',
        'NaoEmitida',
      ]
    }

    const statusServicoField = collection.fields.getByName('status_servico')
    if (statusServicoField) {
      statusServicoField.values = [
        'Pendente',
        'Autorizada',
        'Pago',
        'Vencido',
        'Cancelado',
        'Erro',
        'NaoEmitida',
      ]
    }

    app.save(collection)
  },
  (app) => {
    // no-op down
  },
)
