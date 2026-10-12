migrate(
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      let changed = false

      // 1. Tipo do destino conhecido selecionado (empresa, cliente, fornecedor, residencia_funcionario, outro)
      if (!usageLogsCol.fields.getByName('destino_conhecido_tipo')) {
        usageLogsCol.fields.add(new TextField({ name: 'destino_conhecido_tipo', required: false }))
        changed = true
      }

      // 2. ID do destino conhecido selecionado (ex: id do cliente, do fornecedor, etc.)
      if (!usageLogsCol.fields.getByName('destino_conhecido_id')) {
        usageLogsCol.fields.add(new TextField({ name: 'destino_conhecido_id', required: false }))
        changed = true
      }

      // 3. Texto livre / declarado do destino (quando outro ou complemento)
      if (!usageLogsCol.fields.getByName('destino_texto')) {
        usageLogsCol.fields.add(new TextField({ name: 'destino_texto', required: false }))
        changed = true
      }

      // 4. Relação com ordem de serviço (service_orders)
      if (!usageLogsCol.fields.getByName('os_vinculada')) {
        const soCol = app.findCollectionByNameOrId('service_orders')
        usageLogsCol.fields.add(
          new RelationField({
            name: 'os_vinculada',
            required: false,
            collectionId: soCol.id,
            maxSelect: 1,
            cascadeDelete: false,
          }),
        )
        changed = true
      }

      // 5. Número amigável da OS gravado para busca rápida e histórico
      if (!usageLogsCol.fields.getByName('os_numero')) {
        usageLogsCol.fields.add(new TextField({ name: 'os_numero', required: false }))
        changed = true
      }

      // 6. Km rodados no segmento específico (entre log anterior ou partida e esta chegada)
      if (!usageLogsCol.fields.getByName('km_rodado_segmento')) {
        usageLogsCol.fields.add(new NumberField({ name: 'km_rodado_segmento', required: false }))
        changed = true
      }

      // 7. Custo de deslocamento computado em R$
      if (!usageLogsCol.fields.getByName('custo_deslocamento')) {
        usageLogsCol.fields.add(new NumberField({ name: 'custo_deslocamento', required: false }))
        changed = true
      }

      // 8. Classificação de custo: 'projeto' ou 'operacional'
      if (!usageLogsCol.fields.getByName('tipo_custo_deslocamento')) {
        usageLogsCol.fields.add(new TextField({ name: 'tipo_custo_deslocamento', required: false }))
        changed = true
      }

      // 9. ID do lançamento em project_cost_entries ou expenses (para evitar duplicações)
      if (!usageLogsCol.fields.getByName('custo_lancamento_id')) {
        usageLogsCol.fields.add(new TextField({ name: 'custo_lancamento_id', required: false }))
        changed = true
      }

      if (changed) {
        app.save(usageLogsCol)
      }
    } catch (e) {
      console.log(
        'Erro ao adicionar campos de destino conhecido e custos em vehicle_usage_logs:',
        e,
      )
      throw e
    }
  },
  (app) => {
    try {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      usageLogsCol.fields.removeByName('destino_conhecido_tipo')
      usageLogsCol.fields.removeByName('destino_conhecido_id')
      usageLogsCol.fields.removeByName('destino_texto')
      usageLogsCol.fields.removeByName('os_vinculada')
      usageLogsCol.fields.removeByName('os_numero')
      usageLogsCol.fields.removeByName('km_rodado_segmento')
      usageLogsCol.fields.removeByName('custo_deslocamento')
      usageLogsCol.fields.removeByName('tipo_custo_deslocamento')
      usageLogsCol.fields.removeByName('custo_lancamento_id')
      app.save(usageLogsCol)
    } catch (_) {}
  },
)
