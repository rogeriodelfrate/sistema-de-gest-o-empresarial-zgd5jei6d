migrate(
  (app) => {
    const stockLocationsCol = app.findCollectionByNameOrId('stock_locations')

    // 1. Atualizar valores do campo select 'tipo' para incluir 'deposito'
    const tipoField = stockLocationsCol.fields.getByName('tipo')
    if (tipoField) {
      tipoField.values = ['central', 'veiculo', 'tecnico', 'deposito', 'outro']
      stockLocationsCol.fields.add(tipoField)
    }

    // Adicionar campo veiculo_modelo se ainda não existir
    if (!stockLocationsCol.fields.getByName('veiculo_modelo')) {
      stockLocationsCol.fields.add(
        new TextField({
          name: 'veiculo_modelo',
          required: false,
        }),
      )
    }

    app.save(stockLocationsCol)
  },
  (app) => {
    try {
      const stockLocationsCol = app.findCollectionByNameOrId('stock_locations')
      const tipoField = stockLocationsCol.fields.getByName('tipo')
      if (tipoField) {
        tipoField.values = ['central', 'veiculo', 'tecnico', 'outro']
        stockLocationsCol.fields.add(tipoField)
      }
      const modeloField = stockLocationsCol.fields.getByName('veiculo_modelo')
      if (modeloField) {
        stockLocationsCol.fields.removeByName('veiculo_modelo')
      }
      app.save(stockLocationsCol)
    } catch (_) {}
  },
)
