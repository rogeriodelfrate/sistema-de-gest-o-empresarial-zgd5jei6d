migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('vehicle_usage_logs')

    // 1. Atualizar opções de divergencia_motivo_codigo para incluir 'ESTACIONAMENTO DISTANTE'
    const motivoField = col.fields.getByName('divergencia_motivo_codigo')
    if (motivoField) {
      const currentValues = motivoField.values || []
      if (!currentValues.includes('ESTACIONAMENTO DISTANTE')) {
        motivoField.values = [
          'USO POR OUTRA EQUIPE',
          'USO PARTICULAR',
          'REMOÇÃO POR GUINCHO',
          'ERRO DE APONTAMENTO',
          'FALHA DO APLICATIVO',
          'ESTACIONAMENTO DISTANTE',
          'OUTRO - INDICAR:',
        ]
      }
    } else {
      col.fields.add(
        new SelectField({
          name: 'divergencia_motivo_codigo',
          values: [
            'USO POR OUTRA EQUIPE',
            'USO PARTICULAR',
            'REMOÇÃO POR GUINCHO',
            'ERRO DE APONTAMENTO',
            'FALHA DO APLICATIVO',
            'ESTACIONAMENTO DISTANTE',
            'OUTRO - INDICAR:',
          ],
          maxSelect: 1,
        }),
      )
    }

    // 2. Adicionar campo avaria_pessoas_envolvidas (JSON list: nome, documento, cnh, telefone)
    if (!col.fields.getByName('avaria_pessoas_envolvidas')) {
      col.fields.add(
        new JSONField({
          name: 'avaria_pessoas_envolvidas',
          required: false,
        }),
      )
    }

    // 3. Adicionar campo avaria_veiculos_envolvidos (JSON list: modelo, placa)
    if (!col.fields.getByName('avaria_veiculos_envolvidos')) {
      col.fields.add(
        new JSONField({
          name: 'avaria_veiculos_envolvidos',
          required: false,
        }),
      )
    }

    // 4. Adicionar campo is_sinistro (BoolField)
    if (!col.fields.getByName('is_sinistro')) {
      col.fields.add(
        new BoolField({
          name: 'is_sinistro',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('vehicle_usage_logs')
      const fieldsToRemove = [
        'avaria_pessoas_envolvidas',
        'avaria_veiculos_envolvidos',
        'is_sinistro',
      ]
      for (let i = 0; i < fieldsToRemove.length; i++) {
        const f = col.fields.getByName(fieldsToRemove[i])
        if (f) col.fields.remove(f)
      }
      app.save(col)
    } catch (_) {}
  },
)
