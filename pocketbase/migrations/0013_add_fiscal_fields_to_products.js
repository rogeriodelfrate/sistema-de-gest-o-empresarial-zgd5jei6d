migrate(
  (app) => {
    const colProd = app.findCollectionByNameOrId('products')

    if (!colProd.fields.getByName('lc116')) {
      colProd.fields.add(new TextField({ name: 'lc116' }))
    }
    if (!colProd.fields.getByName('cnae')) {
      colProd.fields.add(new TextField({ name: 'cnae' }))
    }

    // Permitir preco_venda = 0 ou nulo para itens sob consulta/preenchimento caso a caso
    const fPreco = colProd.fields.getByName('preco_venda')
    if (fPreco) {
      fPreco.required = false
    }

    app.save(colProd)
  },
  (app) => {
    const colProd = app.findCollectionByNameOrId('products')
    if (colProd.fields.getByName('lc116')) {
      colProd.fields.removeByName('lc116')
    }
    if (colProd.fields.getByName('cnae')) {
      colProd.fields.removeByName('cnae')
    }
    app.save(colProd)
  },
)
