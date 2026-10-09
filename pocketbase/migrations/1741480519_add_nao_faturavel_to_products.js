migrate(
  (app) => {
    const colProd = app.findCollectionByNameOrId('products')
    if (!colProd.fields.getByName('nao_faturavel')) {
      // BoolField: never set required=true on boolean fields in PocketBase
      colProd.fields.add(new BoolField({ name: 'nao_faturavel' }))
      app.save(colProd)
    }

    // Opcional: auto-marcar os itens de custo interno conhecidos se ainda não marcados
    try {
      app
        .db()
        .newQuery(`
        UPDATE products 
        SET nao_faturavel = 1 
        WHERE tipo = 'Serviço' AND (
          LOWER(nome) LIKE '%provisao de ferias%' OR
          LOWER(nome) LIKE '%provisão de férias%' OR
          LOWER(nome) LIKE '%salario do funcionario%' OR
          LOWER(nome) LIKE '%salário do funcionário%' OR
          LOWER(nome) LIKE '%vale transporte%' OR
          LOWER(nome) LIKE '%reembolso de valores%' OR
          LOWER(nome) LIKE '%materiais diversos%'
        )
      `)
        .execute()
    } catch (_) {}
  },
  (app) => {
    try {
      const colProd = app.findCollectionByNameOrId('products')
      if (colProd.fields.getByName('nao_faturavel')) {
        colProd.fields.removeByName('nao_faturavel')
        app.save(colProd)
      }
    } catch (_) {}
  },
)
