migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId('_pb_users_auth_')
    const productsCollection = app.findCollectionByNameOrId('products')
    const customersCollection = app.findCollectionByNameOrId('customers')
    const proposalsCollection = app.findCollectionByNameOrId('proposals')
    const soCollection = app.findCollectionByNameOrId('service_orders')

    // 1. Criar coleção stock_locations
    let stockLocationsCol
    try {
      stockLocationsCol = app.findCollectionByNameOrId('stock_locations')
    } catch (_) {
      stockLocationsCol = new Collection({
        name: 'stock_locations',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          {
            name: 'tipo',
            type: 'select',
            required: true,
            values: ['central', 'veiculo', 'tecnico', 'outro'],
            maxSelect: 1,
          },
          {
            name: 'responsavel_tecnico',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'veiculo_placa', type: 'text', required: false },
          { name: 'descricao', type: 'text', required: false },
          { name: 'ativo', type: 'bool', required: false },
          { name: 'minimos_config', type: 'json', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_stock_loc_tipo ON stock_locations (tipo)',
          'CREATE INDEX idx_stock_loc_resp ON stock_locations (responsavel_tecnico)',
        ],
      })
      app.save(stockLocationsCol)
    }

    // 2. Criar coleção material_requests (Solicitações de Materiais)
    let matReqCol
    try {
      matReqCol = app.findCollectionByNameOrId('material_requests')
    } catch (_) {
      matReqCol = new Collection({
        name: 'material_requests',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'numero', type: 'text', required: false },
          {
            name: 'ordem_servico',
            type: 'relation',
            required: false,
            collectionId: soCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'proposta',
            type: 'relation',
            required: false,
            collectionId: proposalsCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'tecnico',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'localizacao_destino',
            type: 'relation',
            required: false,
            collectionId: stockLocationsCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['Pendente', 'Atendida', 'Cancelada', 'Atendida Parcial'],
            maxSelect: 1,
          },
          { name: 'itens_solicitados', type: 'json', required: false },
          { name: 'observacoes', type: 'text', required: false },
          {
            name: 'atendido_por',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'data_atendimento', type: 'date', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_mat_req_os ON material_requests (ordem_servico)',
          'CREATE INDEX idx_mat_req_prop ON material_requests (proposta)',
          'CREATE INDEX idx_mat_req_tec ON material_requests (tecnico)',
          'CREATE INDEX idx_mat_req_status ON material_requests (status)',
        ],
      })
      app.save(matReqCol)
    }

    // 3. Estender stock_movements com localizacao_origem e localizacao_destino
    const smCol = app.findCollectionByNameOrId('stock_movements')
    if (!smCol.fields.getByName('localizacao_origem')) {
      smCol.fields.add(
        new RelationField({
          name: 'localizacao_origem',
          collectionId: stockLocationsCol.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
    }
    if (!smCol.fields.getByName('localizacao_destino')) {
      smCol.fields.add(
        new RelationField({
          name: 'localizacao_destino',
          collectionId: stockLocationsCol.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
    }
    app.save(smCol)

    // 4. Estender service_orders com proposta_origem se ainda não tiver
    if (!soCollection.fields.getByName('proposta_origem')) {
      soCollection.fields.add(
        new RelationField({
          name: 'proposta_origem',
          collectionId: proposalsCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      app.save(soCollection)
    }

    // 5. Seed: Garantir existência do "Estoque Central"
    let centralLoc
    try {
      centralLoc = app.findFirstRecordByData('stock_locations', 'tipo', 'central')
    } catch (_) {
      centralLoc = new Record(stockLocationsCol)
      centralLoc.set('nome', 'Estoque Central')
      centralLoc.set('tipo', 'central')
      centralLoc.set('ativo', true)
      centralLoc.set('descricao', 'Estoque principal e matriz de materiais da RD')
      app.save(centralLoc)
    }

    // 6. Atualizar movimentos existentes de estoque para terem origem/destino apontando para o Central
    app
      .db()
      .newQuery(`
      UPDATE stock_movements 
      SET localizacao_destino = {:centralId} 
      WHERE tipo = 'entrada' AND (localizacao_destino IS NULL OR localizacao_destino = '')
    `)
      .bind({ centralId: centralLoc.id })
      .execute()

    app
      .db()
      .newQuery(`
      UPDATE stock_movements 
      SET localizacao_origem = {:centralId} 
      WHERE tipo = 'saida' AND (localizacao_origem IS NULL OR localizacao_origem = '')
    `)
      .bind({ centralId: centralLoc.id })
      .execute()

    // 7. Seed: Criar localizações para técnicos conhecidos ou veículos
    const users = app.findRecordsByFilter('users', "email != ''", '-created', 50, 0)
    for (let i = 0; i < users.length; i++) {
      const u = users[i]
      // Verificar se o usuário é Técnico ou se já tem localização criada
      try {
        app.findFirstRecordByData('stock_locations', 'responsavel_tecnico', u.id)
      } catch (_) {
        // Criar localização de carro/técnico
        const loc = new Record(stockLocationsCol)
        const uName = u.getString('name') || u.getString('email').split('@')[0]
        loc.set('nome', `Carro / Estoque — ${uName}`)
        loc.set('tipo', 'veiculo')
        loc.set('responsavel_tecnico', u.id)
        loc.set('ativo', true)
        loc.set('descricao', `Estoque móvel sob responsabilidade de ${uName}`)
        loc.set('minimos_config', JSON.stringify({}))
        app.save(loc)
      }
    }
  },
  (app) => {
    try {
      const mr = app.findCollectionByNameOrId('material_requests')
      app.delete(mr)
    } catch (_) {}
    try {
      const sl = app.findCollectionByNameOrId('stock_locations')
      app.delete(sl)
    } catch (_) {}
  },
)
