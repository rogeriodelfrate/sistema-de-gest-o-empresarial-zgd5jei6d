migrate(
  (app) => {
    // 1. Atualizar a coleção in_app_notifications para incluir os tipos 'proposta_aprovada' e 'proposta_recusada'
    const col = app.findCollectionByNameOrId('in_app_notifications')
    const tipoField = col.fields.getByName('tipo')
    if (tipoField) {
      // Manter os tipos anteriores e adicionar os novos
      const currentValues = tipoField.values || [
        'orcamento_servico',
        'os',
        'estoque',
        'aviso_geral',
      ]
      const newValues = [...currentValues]
      if (newValues.indexOf('proposta_aprovada') === -1) {
        newValues.push('proposta_aprovada')
      }
      if (newValues.indexOf('proposta_recusada') === -1) {
        newValues.push('proposta_recusada')
      }
      tipoField.values = newValues
      tipoField.maxSelect = 1
      app.save(col)
    }

    // 2. Verificar/Garantir coleção proposal_history caso queiramos ou garantir que o histórico na proposta exista
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('in_app_notifications')
      const tipoField = col.fields.getByName('tipo')
      if (tipoField && tipoField.values) {
        tipoField.values = tipoField.values.filter(
          (v) => v !== 'proposta_aprovada' && v !== 'proposta_recusada',
        )
        app.save(col)
      }
    } catch (_) {}
  },
)
