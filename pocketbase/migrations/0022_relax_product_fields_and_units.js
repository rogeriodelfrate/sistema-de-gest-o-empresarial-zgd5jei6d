migrate(
  (app) => {
    const colProd = app.findCollectionByNameOrId('products')

    // 1. Substituir o campo select 'unidade_medida' por um TextField flexível
    // PocketBase v0.36 não permite mudar tipo direto; removemos o campo antigo e adicionamos como TextField
    if (colProd.fields.getByName('unidade_medida')) {
      colProd.fields.removeByName('unidade_medida')
    }
    colProd.fields.add(new TextField({ name: 'unidade_medida', required: false }))

    // 2. Garantir que os campos auxiliares existam e sejam opcionais
    if (!colProd.fields.getByName('unidade_comercial')) {
      colProd.fields.add(new TextField({ name: 'unidade_comercial', required: false }))
    }
    if (!colProd.fields.getByName('grupos_secundarios')) {
      colProd.fields.add(new JSONField({ name: 'grupos_secundarios', required: false }))
    }

    app.save(colProd)
  },
  (app) => {
    // Reverter para o select original se necessário
    const colProd = app.findCollectionByNameOrId('products')
    if (colProd.fields.getByName('unidade_medida')) {
      colProd.fields.removeByName('unidade_medida')
    }
    colProd.fields.add(
      new SelectField({
        name: 'unidade_medida',
        values: ['UN', 'CX', 'KG', 'M', 'M²', 'H', 'DIA', 'MÊS', 'SERVIÇO'],
        maxSelect: 1,
        required: false,
      }),
    )
    app.save(colProd)
  },
)
