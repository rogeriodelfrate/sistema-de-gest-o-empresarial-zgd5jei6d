migrate(
  (app) => {
    const logsCol = app.findCollectionByNameOrId('vehicle_usage_logs')

    // Indica que o DESTINO informado no apontamento estava dentro da área de rodízio (dia/horário da placa)
    if (!logsCol.fields.getByName('destino_dentro_rodizio')) {
      logsCol.fields.add(
        new BoolField({
          name: 'destino_dentro_rodizio',
          required: false,
        }),
      )
    }

    // Origem da ciência de rodízio: 'inicio' (local de partida), 'destino' (destino informado),
    // 'destino_manual' (confirmação manual do motorista) ou 'monitoramento' (alerta em curso de trajeto)
    if (!logsCol.fields.getByName('rodizio_origem_ciencia')) {
      logsCol.fields.add(
        new TextField({
          name: 'rodizio_origem_ciencia',
          required: false,
          max: 40,
        }),
      )
    }

    // Data/hora em que a ciência de rodízio foi registrada (inclui ciência via monitoramento)
    if (!logsCol.fields.getByName('rodizio_ciencia_data')) {
      logsCol.fields.add(
        new DateField({
          name: 'rodizio_ciencia_data',
          required: false,
        }),
      )
    }

    app.save(logsCol)
  },
  (app) => {
    const logsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
    const f1 = logsCol.fields.getByName('destino_dentro_rodizio')
    if (f1) logsCol.fields.removeById(f1.id)
    const f2 = logsCol.fields.getByName('rodizio_origem_ciencia')
    if (f2) logsCol.fields.removeById(f2.id)
    const f3 = logsCol.fields.getByName('rodizio_ciencia_data')
    if (f3) logsCol.fields.removeById(f3.id)
    app.save(logsCol)
  },
)
