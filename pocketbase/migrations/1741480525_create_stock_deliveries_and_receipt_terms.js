migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId('_pb_users_auth_')
    const stockLocationsCol = app.findCollectionByNameOrId('stock_locations')
    const proposalsCollection = app.findCollectionByNameOrId('proposals')
    const soCollection = app.findCollectionByNameOrId('service_orders')

    // 1. Criar coleção stock_deliveries (Entregas de Materiais, Ferramentas, Uniformes e EPIs ao Técnico)
    let stockDeliveriesCol
    try {
      stockDeliveriesCol = app.findCollectionByNameOrId('stock_deliveries')
    } catch (_) {
      stockDeliveriesCol = new Collection({
        name: 'stock_deliveries',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'numero', type: 'text', required: false },
          {
            name: 'tecnico',
            type: 'relation',
            required: true,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'localizacao_origem',
            type: 'relation',
            required: true,
            collectionId: stockLocationsCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'localizacao_destino',
            type: 'relation',
            required: true,
            collectionId: stockLocationsCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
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
            name: 'tipo_origem',
            type: 'select',
            required: false,
            values: ['proposta_os', 'transferencia_manual', 'avulso'],
            maxSelect: 1,
          },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['pendente', 'confirmado_parcial', 'confirmado_total', 'cancelado'],
            maxSelect: 1,
          },
          // Array de itens:
          // [
          //   {
          //     id: string,
          //     produtoId: string,
          //     codigo?: string,
          //     nome: string,
          //     unidade: string,
          //     categoria?: 'Material' | 'Ferramenta' | 'Uniforme' | 'EPI',
          //     quantidade_enviada: number,
          //     quantidade_recebida: number,
          //     confirmado: boolean,
          //     divergencia: boolean,
          //     divergencia_motivo?: string,
          //     data_confirmacao?: string,
          //     movimento_saida_id?: string,
          //     movimento_entrada_id?: string
          //   }
          // ]
          { name: 'itens', type: 'json', required: false },
          { name: 'observacoes', type: 'text', required: false },
          {
            name: 'enviado_por',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'data_envio', type: 'date', required: false },
          { name: 'data_conclusao_termo', type: 'date', required: false },
          { name: 'termo_assinado_por_nome', type: 'text', required: false },
          { name: 'termo_hash', type: 'text', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_stock_deliv_tec ON stock_deliveries (tecnico)',
          'CREATE INDEX idx_stock_deliv_status ON stock_deliveries (status)',
          'CREATE INDEX idx_stock_deliv_os ON stock_deliveries (ordem_servico)',
          'CREATE INDEX idx_stock_deliv_prop ON stock_deliveries (proposta)',
        ],
      })
      app.save(stockDeliveriesCol)
    }

    // 2. Adicionar campo de vínculo opcional em stock_movements apontando para entrega
    const smCol = app.findCollectionByNameOrId('stock_movements')
    if (!smCol.fields.getByName('entrega')) {
      smCol.fields.add(
        new RelationField({
          name: 'entrega',
          collectionId: stockDeliveriesCol.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      app.save(smCol)
    }
  },
  (app) => {
    try {
      const smCol = app.findCollectionByNameOrId('stock_movements')
      const field = smCol.fields.getByName('entrega')
      if (field) {
        smCol.fields.remove(field)
        app.save(smCol)
      }
    } catch (_) {}

    try {
      const delivCol = app.findCollectionByNameOrId('stock_deliveries')
      app.delete(delivCol)
    } catch (_) {}
  },
)
