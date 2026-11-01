migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')

    // 1. Atualizar o campo tipo_contrato para incluir 'Fornecimento de Software'
    const tipoContratoField = col.fields.getByName('tipo_contrato')
    if (tipoContratoField) {
      const currentValues = tipoContratoField.values || []
      if (!currentValues.includes('Fornecimento de Software')) {
        tipoContratoField.values = [
          'Locação de Equipamentos',
          'Monitoramento de Alarmes e Imagens',
          'Portaria Remota',
          'Manutenção Corretiva e Preventiva',
          'Alocação de Mão de Obra',
          'Fornecimento de Software',
          'Venda com Serviços',
          'Outro',
        ]
      }
    } else {
      col.fields.add(
        new SelectField({
          name: 'tipo_contrato',
          values: [
            'Locação de Equipamentos',
            'Monitoramento de Alarmes e Imagens',
            'Portaria Remota',
            'Manutenção Corretiva e Preventiva',
            'Alocação de Mão de Obra',
            'Fornecimento de Software',
            'Venda com Serviços',
            'Outro',
          ],
          maxSelect: 1,
        }),
      )
    }

    // 2. Adicionar campo tipo_contrato_outro (texto para especificação livre quando tipo_contrato === 'Outro')
    if (!col.fields.getByName('tipo_contrato_outro')) {
      col.fields.add(
        new TextField({
          name: 'tipo_contrato_outro',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    if (col.fields.getByName('tipo_contrato_outro')) {
      col.fields.removeByName('tipo_contrato_outro')
    }
    app.save(col)
  },
)
