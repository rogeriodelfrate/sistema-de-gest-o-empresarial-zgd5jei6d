migrate(
  (app) => {
    // 1. Apagar as duas transferências equivocadas para o técnico Rafael:
    // ENT-001 (id: z0cq2j9au651h9d) e ENT-002 (id: 6udsw01rguv0pif)
    const delivIds = ['z0cq2j9au651h9d', '6udsw01rguv0pif']
    for (const id of delivIds) {
      try {
        const record = app.findFirstRecordByData('stock_deliveries', 'id', id)
        if (record) {
          app.delete(record)
          console.log(`Entrega ${id} apagada com sucesso.`)
        }
      } catch (err) {
        console.log(`Entrega ${id} já não existia ou erro ao buscar:`, err)
      }
    }

    // 2. Garantir que o campo 'motivo' da coleção stock_movements inclua 'transferencia'
    try {
      const smCol = app.findCollectionByNameOrId('stock_movements')
      const motivoField = smCol.fields.getByName('motivo')
      if (motivoField) {
        const currentVals = motivoField.values || []
        if (!currentVals.includes('transferencia')) {
          motivoField.values = [...currentVals, 'transferencia']
          app.save(smCol)
          console.log('Adicionado "transferencia" aos valores permitidos de stock_movements.motivo')
        }
      }
    } catch (err) {
      console.log('Erro ao atualizar motivo de stock_movements:', err)
    }

    // 3. Garantir que o campo 'status' de stock_deliveries inclua 'negado'
    try {
      const sdCol = app.findCollectionByNameOrId('stock_deliveries')
      const statusField = sdCol.fields.getByName('status')
      if (statusField) {
        const currentVals = statusField.values || []
        if (!currentVals.includes('negado')) {
          statusField.values = [...currentVals, 'negado']
          app.save(sdCol)
          console.log('Adicionado "negado" aos valores permitidos de stock_deliveries.status')
        }
      }
    } catch (err) {
      console.log('Erro ao atualizar status de stock_deliveries:', err)
    }
  },
  (app) => {
    // down migration
  },
)
