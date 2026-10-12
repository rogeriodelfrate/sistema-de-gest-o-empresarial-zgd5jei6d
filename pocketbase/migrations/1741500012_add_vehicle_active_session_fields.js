migrate(
  (app) => {
    const vehiclesCol = app.findCollectionByNameOrId('vehicles')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Campos na coleção vehicles:
    // usuario_em_uso: relação com users (quem está com a posse/sessão ativa do veículo)
    // uso_iniciado_em: data e hora em que o trajeto foi iniciado
    // uso_km_inicial: km informado na partida do trajeto
    // uso_origem_log_id: id do registro vehicle_usage_logs que iniciou o trajeto
    if (!vehiclesCol.fields.getByName('usuario_em_uso')) {
      vehiclesCol.fields.add(
        new RelationField({
          name: 'usuario_em_uso',
          collectionId: usersCol.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
    }

    if (!vehiclesCol.fields.getByName('uso_iniciado_em')) {
      vehiclesCol.fields.add(
        new DateField({
          name: 'uso_iniciado_em',
          required: false,
        }),
      )
    }

    if (!vehiclesCol.fields.getByName('uso_km_inicial')) {
      vehiclesCol.fields.add(
        new NumberField({
          name: 'uso_km_inicial',
          required: false,
          min: 0,
        }),
      )
    }

    if (!vehiclesCol.fields.getByName('uso_origem_log_id')) {
      vehiclesCol.fields.add(
        new TextField({
          name: 'uso_origem_log_id',
          required: false,
        }),
      )
    }

    app.save(vehiclesCol)

    // Índice para busca rápida de veículo por usuário em uso
    try {
      vehiclesCol.addIndex('idx_vehicles_usuario_em_uso', false, 'usuario_em_uso', '')
      app.save(vehiclesCol)
    } catch (_) {}
  },
  (app) => {
    try {
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')
      try {
        vehiclesCol.removeIndex('idx_vehicles_usuario_em_uso')
      } catch (_) {}
      vehiclesCol.fields.removeByName('usuario_em_uso')
      vehiclesCol.fields.removeByName('uso_iniciado_em')
      vehiclesCol.fields.removeByName('uso_km_inicial')
      vehiclesCol.fields.removeByName('uso_origem_log_id')
      app.save(vehiclesCol)
    } catch (_) {}
  },
)
