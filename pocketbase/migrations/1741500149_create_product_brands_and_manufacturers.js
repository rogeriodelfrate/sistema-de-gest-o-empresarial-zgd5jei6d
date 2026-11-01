/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Criar coleção product_brands (Marcas)
    let brandsCol = null
    try {
      brandsCol = app.findCollectionByNameOrId('product_brands')
    } catch (_) {
      brandsCol = null
    }

    if (!brandsCol) {
      brandsCol = new Collection({
        name: 'product_brands',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          new TextField({ name: 'nome', required: true }),
          new TextField({ name: 'descricao' }),
          new BoolField({ name: 'ativo' }),
        ],
      })
      app.save(brandsCol)

      // Seed inicial de marcas comuns do setor
      const defaultBrands = [
        'Intelbras',
        'Hikvision',
        'Dahua',
        'Linear-HCS',
        'Control iD',
        'PPA',
        'Garen',
        'Nice',
        'Furukawa',
        'Condutti',
        'Schneider Electric',
        'Siemens',
        'Legrand',
        'Tigre',
        'Western Digital (WD)',
        'Seagate',
      ]

      for (const b of defaultBrands) {
        const record = new Record(brandsCol)
        record.set('nome', b)
        record.set('ativo', true)
        app.save(record)
      }
    }

    // 2. Criar coleção product_manufacturers (Fabricantes)
    let mfsCol = null
    try {
      mfsCol = app.findCollectionByNameOrId('product_manufacturers')
    } catch (_) {
      mfsCol = null
    }

    if (!mfsCol) {
      mfsCol = new Collection({
        name: 'product_manufacturers',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          new TextField({ name: 'nome', required: true }),
          new TextField({ name: 'descricao' }),
          new BoolField({ name: 'ativo' }),
        ],
      })
      app.save(mfsCol)

      const defaultMfs = [
        'Intelbras S.A.',
        'Hangzhou Hikvision Digital Technology',
        'Zhejiang Dahua Technology',
        'Nice Brasil Indústria e Comércio',
        'Control iD Indústria e Comércio',
        'Motores PPA',
        'Garen Automação S.A.',
        'Furukawa Electric LatAm',
        'Condutti Fios e Cabos Especiais',
        'Schneider Electric Brasil',
        'Siemens Brasil',
      ]

      for (const m of defaultMfs) {
        const record = new Record(mfsCol)
        record.set('nome', m)
        record.set('ativo', true)
        app.save(record)
      }
    }

    // 3. Adicionar campo "marca" na coleção products se não existir
    const productsCol = app.findCollectionByNameOrId('products')
    if (!productsCol.fields.getByName('marca')) {
      productsCol.fields.add(new TextField({ name: 'marca' }))
      app.save(productsCol)
    }
  },
  (app) => {
    try {
      const bCol = app.findCollectionByNameOrId('product_brands')
      if (bCol) app.delete(bCol)
    } catch (_) {}

    try {
      const mCol = app.findCollectionByNameOrId('product_manufacturers')
      if (mCol) app.delete(mCol)
    } catch (_) {}

    try {
      const pCol = app.findCollectionByNameOrId('products')
      const field = pCol.fields.getByName('marca')
      if (field) {
        pCol.fields.removeByName('marca')
        app.save(pCol)
      }
    } catch (_) {}
  },
)
