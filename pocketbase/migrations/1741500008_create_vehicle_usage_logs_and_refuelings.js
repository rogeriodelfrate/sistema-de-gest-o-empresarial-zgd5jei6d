migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId('_pb_users_auth_')
    const vehiclesCollection = app.findCollectionByNameOrId('vehicles')

    // 1. vehicle_usage_logs (diário de bordo / registros de trajeto e avarias)
    const usageLogsCollection = new Collection({
      name: 'vehicle_usage_logs',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'veiculo',
          type: 'relation',
          required: true,
          collectionId: vehiclesCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'usuario',
          type: 'relation',
          required: true,
          collectionId: usersCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'tipo_registro',
          type: 'select',
          required: true,
          values: ['Início de Trajeto', 'Chegada a Destino', 'Fim de Trajeto'],
          maxSelect: 1,
        },
        {
          name: 'km',
          type: 'number',
          required: true,
          min: 0,
        },
        {
          name: 'destino',
          type: 'text',
        },
        {
          name: 'houve_avaria',
          type: 'bool',
        },
        {
          name: 'observacoes_avarias',
          type: 'text',
        },
        {
          name: 'fotos_avarias',
          type: 'file',
          maxSelect: 10,
          maxSize: 10485760, // 10MB
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        {
          name: 'data_hora',
          type: 'date',
          required: true,
        },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        {
          name: 'updated',
          type: 'autodate',
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        'CREATE INDEX idx_usage_veiculo ON vehicle_usage_logs (veiculo)',
        'CREATE INDEX idx_usage_usuario ON vehicle_usage_logs (usuario)',
        'CREATE INDEX idx_usage_data ON vehicle_usage_logs (data_hora)',
      ],
    })
    app.save(usageLogsCollection)

    // 2. vehicle_refuelings (abastecimentos de veículos)
    const refuelingsCollection = new Collection({
      name: 'vehicle_refuelings',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'veiculo',
          type: 'relation',
          required: true,
          collectionId: vehiclesCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'usuario',
          type: 'relation',
          required: true,
          collectionId: usersCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'km',
          type: 'number',
          required: true,
          min: 0,
        },
        {
          name: 'tipo_combustivel',
          type: 'select',
          required: true,
          values: ['Gasolina', 'Etanol', 'Diesel', 'GNV', 'Outro'],
          maxSelect: 1,
        },
        {
          name: 'valor_total',
          type: 'number',
          required: true,
          min: 0,
        },
        {
          name: 'litros',
          type: 'number',
          required: true,
          min: 0,
        },
        {
          name: 'foto_recibo',
          type: 'file',
          maxSelect: 1,
          maxSize: 10485760, // 10MB
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        },
        {
          name: 'data_hora',
          type: 'date',
          required: true,
        },
        {
          name: 'posto_combustivel',
          type: 'text',
        },
        {
          name: 'observacoes',
          type: 'text',
        },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        {
          name: 'updated',
          type: 'autodate',
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        'CREATE INDEX idx_refuel_veiculo ON vehicle_refuelings (veiculo)',
        'CREATE INDEX idx_refuel_usuario ON vehicle_refuelings (usuario)',
        'CREATE INDEX idx_refuel_data ON vehicle_refuelings (data_hora)',
      ],
    })
    app.save(refuelingsCollection)
  },
  (app) => {
    try {
      const colLogs = app.findCollectionByNameOrId('vehicle_usage_logs')
      app.delete(colLogs)
    } catch (_) {}
    try {
      const colRefuel = app.findCollectionByNameOrId('vehicle_refuelings')
      app.delete(colRefuel)
    } catch (_) {}
  },
)
