migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('vehicle_usage_logs')

    // divergencia_detectada: bool informando se houve divergência de local ou km ao iniciar trajeto
    if (!col.fields.getByName('divergencia_detectada')) {
      col.fields.add(
        new BoolField({
          name: 'divergencia_detectada',
        }),
      )
    }

    // divergencia_tipo: text ('local', 'km', 'local_e_km')
    if (!col.fields.getByName('divergencia_tipo')) {
      col.fields.add(
        new TextField({
          name: 'divergencia_tipo',
        }),
      )
    }

    // divergencia_km_anterior: number (km do último registro de parada)
    if (!col.fields.getByName('divergencia_km_anterior')) {
      col.fields.add(
        new NumberField({
          name: 'divergencia_km_anterior',
        }),
      )
    }

    // divergencia_km_informado: number (km digitado no momento do início)
    if (!col.fields.getByName('divergencia_km_informado')) {
      col.fields.add(
        new NumberField({
          name: 'divergencia_km_informado',
        }),
      )
    }

    // divergencia_local_anterior: text (descrição do local da última parada)
    if (!col.fields.getByName('divergencia_local_anterior')) {
      col.fields.add(
        new TextField({
          name: 'divergencia_local_anterior',
        }),
      )
    }

    // divergencia_local_informado: text (descrição do local capturado no momento do início)
    if (!col.fields.getByName('divergencia_local_informado')) {
      col.fields.add(
        new TextField({
          name: 'divergencia_local_informado',
        }),
      )
    }

    // divergencia_distancia_metros: number (distância calculada em metros se ambos tinham GPS)
    if (!col.fields.getByName('divergencia_distancia_metros')) {
      col.fields.add(
        new NumberField({
          name: 'divergencia_distancia_metros',
        }),
      )
    }

    // divergencia_motivo_codigo: select com as opções exigidas
    if (!col.fields.getByName('divergencia_motivo_codigo')) {
      col.fields.add(
        new SelectField({
          name: 'divergencia_motivo_codigo',
          values: [
            'USO POR OUTRA EQUIPE',
            'USO PARTICULAR',
            'REMOÇÃO POR GUINCHO',
            'ERRO DE APONTAMENTO',
            'OUTRO - INDICAR:',
          ],
          maxSelect: 1,
        }),
      )
    }

    // divergencia_motivo_outro: text (livre digitação obrigatória quando OUTRO)
    if (!col.fields.getByName('divergencia_motivo_outro')) {
      col.fields.add(
        new TextField({
          name: 'divergencia_motivo_outro',
        }),
      )
    }

    // divergencia_respondida_em: date/timestamp de registro
    if (!col.fields.getByName('divergencia_respondida_em')) {
      col.fields.add(
        new DateField({
          name: 'divergencia_respondida_em',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('vehicle_usage_logs')
    const fieldsToRemove = [
      'divergencia_detectada',
      'divergencia_tipo',
      'divergencia_km_anterior',
      'divergencia_km_informado',
      'divergencia_local_anterior',
      'divergencia_local_informado',
      'divergencia_distancia_metros',
      'divergencia_motivo_codigo',
      'divergencia_motivo_outro',
      'divergencia_respondida_em',
    ]
    for (let i = 0; i < fieldsToRemove.length; i++) {
      const f = col.fields.getByName(fieldsToRemove[i])
      if (f) col.fields.remove(f)
    }
    app.save(col)
  },
)
