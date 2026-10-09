migrate(
  (app) => {
    const productsCollection = app.findCollectionByNameOrId('products')

    const collection = new Collection({
      name: 'nfe_item_links',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'supplier_cnpj', type: 'text', required: false },
        { name: 'supplier_product_code', type: 'text', required: false },
        { name: 'supplier_description', type: 'text', required: false },
        { name: 'supplier_description_normalized', type: 'text', required: false },
        { name: 'ncm', type: 'text', required: false },
        {
          name: 'product',
          type: 'relation',
          required: true,
          collectionId: productsCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'custom_name', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_nfe_links_cnpj_code ON nfe_item_links (supplier_cnpj, supplier_product_code)',
        'CREATE INDEX idx_nfe_links_prod ON nfe_item_links (product)',
        'CREATE INDEX idx_nfe_links_desc ON nfe_item_links (supplier_description_normalized)',
      ],
    })

    app.save(collection)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('nfe_item_links')
      app.delete(col)
    } catch (_) {}
  },
)
