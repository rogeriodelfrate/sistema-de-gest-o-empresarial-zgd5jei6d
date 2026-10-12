migrate(
  (app) => {
    const customersCollection = app.findCollectionByNameOrId('customers')
    const serviceOrdersCollection = app.findCollectionByNameOrId('service_orders')

    // 1. Criar collection client_addresses
    let addressesCol
    try {
      addressesCol = app.findCollectionByNameOrId('client_addresses')
    } catch (_) {
      addressesCol = new Collection({
        name: 'client_addresses',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'cliente',
            type: 'relation',
            required: true,
            collectionId: customersCollection.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome_unidade', type: 'text', required: true },
          { name: 'cep', type: 'text' },
          { name: 'logradouro', type: 'text' },
          { name: 'numero', type: 'text' },
          { name: 'complemento', type: 'text' },
          { name: 'bairro', type: 'text' },
          { name: 'cidade', type: 'text' },
          { name: 'uf', type: 'text' },
          { name: 'codigo_municipio_ibge', type: 'text' },
          { name: 'latitude', type: 'number' },
          { name: 'longitude', type: 'number' },
          { name: 'e_principal', type: 'bool' },
          { name: 'observacoes', type: 'text' },
          { name: 'contato_nome', type: 'text' },
          { name: 'contato_telefone', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_client_addresses_cliente ON client_addresses (cliente)',
          'CREATE INDEX idx_client_addresses_principal ON client_addresses (cliente, e_principal)',
        ],
      })
      app.save(addressesCol)
    }

    // 2. Adicionar relation endereco_execucao na collection service_orders
    const updatedAddressesCol = app.findCollectionByNameOrId('client_addresses')
    if (!serviceOrdersCollection.fields.getByName('endereco_execucao')) {
      serviceOrdersCollection.fields.add(
        new RelationField({
          name: 'endereco_execucao',
          collectionId: updatedAddressesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(serviceOrdersCollection)
    }

    // 3. Backfill: copiar endereço atual de cada cliente para a collection client_addresses como "Matriz / Principal"
    const existingCustomers = app.findRecordsByFilter('customers', "id != ''", 'created', 5000, 0)
    for (const c of existingCustomers) {
      const cId = c.getString('id')

      // Verificar se o cliente já possui algum endereço cadastrado
      const existingAddrs = app.findRecordsByFilter(
        'client_addresses',
        `cliente = "${cId}"`,
        '-created',
        1,
        0,
      )

      if (existingAddrs.length === 0) {
        const rec = new Record(updatedAddressesCol)
        rec.set('cliente', cId)
        rec.set('nome_unidade', 'Matriz / Principal')
        rec.set('cep', c.getString('cep'))
        rec.set('logradouro', c.getString('logradouro'))
        rec.set('numero', c.getString('numero'))
        rec.set('complemento', c.getString('complemento'))
        rec.set('bairro', c.getString('bairro'))
        rec.set('cidade', c.getString('cidade'))
        rec.set('uf', c.getString('uf'))
        rec.set('codigo_municipio_ibge', c.getString('codigo_municipio_ibge'))
        rec.set('latitude', c.getFloat('latitude'))
        rec.set('longitude', c.getFloat('longitude'))
        rec.set('e_principal', true)
        rec.set('contato_nome', c.getString('contato_nome'))
        rec.set('contato_telefone', c.getString('telefone'))
        app.save(rec)
      }
    }
  },
  (app) => {
    try {
      const serviceOrders = app.findCollectionByNameOrId('service_orders')
      const field = serviceOrders.fields.getByName('endereco_execucao')
      if (field) {
        serviceOrders.fields.removeByName('endereco_execucao')
        app.save(serviceOrders)
      }
    } catch (_) {}

    try {
      const addressesCol = app.findCollectionByNameOrId('client_addresses')
      if (addressesCol) {
        app.delete(addressesCol)
      }
    } catch (_) {}
  },
)
