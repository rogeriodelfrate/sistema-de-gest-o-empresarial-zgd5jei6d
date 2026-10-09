migrate(
  (app) => {
    try {
      const so = app.findCollectionByNameOrId('service_orders')

      // 1. Datas e horários previstos da OS
      // data_abertura já existe na collection
      if (!so.fields.getByName('data_inicio_prevista')) {
        so.fields.add(new DateField({ name: 'data_inicio_prevista' }))
      }
      if (!so.fields.getByName('horario_inicio_previsto')) {
        so.fields.add(new TextField({ name: 'horario_inicio_previsto' }))
      }
      if (!so.fields.getByName('data_conclusao_prevista')) {
        so.fields.add(new DateField({ name: 'data_conclusao_prevista' }))
      }
      if (!so.fields.getByName('horario_conclusao_previsto')) {
        so.fields.add(new TextField({ name: 'horario_conclusao_previsto' }))
      }

      // 2. Execução real com registro automático de data e hora
      if (!so.fields.getByName('data_inicio_real')) {
        so.fields.add(new TextField({ name: 'data_inicio_real' }))
      }
      if (!so.fields.getByName('hora_inicio_real')) {
        so.fields.add(new TextField({ name: 'hora_inicio_real' }))
      }
      if (!so.fields.getByName('data_fim_real')) {
        so.fields.add(new TextField({ name: 'data_fim_real' }))
      }
      if (!so.fields.getByName('hora_fim_real')) {
        so.fields.add(new TextField({ name: 'hora_fim_real' }))
      }

      // 3. Motivo da Abertura, Outro motivo, Observações e Relatório da Atividade
      if (!so.fields.getByName('motivo_abertura')) {
        so.fields.add(
          new SelectField({
            name: 'motivo_abertura',
            values: [
              'Manutenção Corretiva',
              'Manutenção Preventiva',
              'Instalação',
              'Vistoria',
              'Outro',
            ],
            maxSelect: 1,
          }),
        )
      }
      if (!so.fields.getByName('motivo_abertura_outro')) {
        so.fields.add(new TextField({ name: 'motivo_abertura_outro' }))
      }
      if (!so.fields.getByName('observacoes_motivo')) {
        so.fields.add(new TextField({ name: 'observacoes_motivo' }))
      }
      if (!so.fields.getByName('relatorio_atividade')) {
        so.fields.add(new TextField({ name: 'relatorio_atividade' }))
      }

      // 4. Retirada e Instalação de itens com número de série (entradas/saídas dinâmicas)
      if (!so.fields.getByName('itens_serie_json')) {
        so.fields.add(new JSONField({ name: 'itens_serie_json' }))
      }

      // 5. Materiais utilizados (armazena lista estruturada ou complementa service_order_items)
      if (!so.fields.getByName('materiais_utilizados_json')) {
        so.fields.add(new JSONField({ name: 'materiais_utilizados_json' }))
      }

      // 6. Conclusão da atividade: "Concluído sem pendências" ou "Concluído com pendências" + quais são as pendências
      if (!so.fields.getByName('status_conclusao')) {
        so.fields.add(
          new SelectField({
            name: 'status_conclusao',
            values: ['Concluído sem pendências', 'Concluído com pendências'],
            maxSelect: 1,
          }),
        )
      }
      if (!so.fields.getByName('pendencias_descricao')) {
        so.fields.add(new TextField({ name: 'pendencias_descricao' }))
      }

      app.save(so)
    } catch (err) {
      console.log('Erro ao estender service_orders:', err)
      throw err
    }
  },
  (app) => {
    try {
      const so = app.findCollectionByNameOrId('service_orders')
      const fieldsToRemove = [
        'data_inicio_prevista',
        'horario_inicio_previsto',
        'data_conclusao_prevista',
        'horario_conclusao_previsto',
        'data_inicio_real',
        'hora_inicio_real',
        'data_fim_real',
        'hora_fim_real',
        'motivo_abertura',
        'motivo_abertura_outro',
        'observacoes_motivo',
        'relatorio_atividade',
        'itens_serie_json',
        'materiais_utilizados_json',
        'status_conclusao',
        'pendencias_descricao',
      ]
      fieldsToRemove.forEach((name) => {
        try {
          so.fields.removeByName(name)
        } catch (_) {}
      })
      app.save(so)
    } catch (_) {}
  },
)
