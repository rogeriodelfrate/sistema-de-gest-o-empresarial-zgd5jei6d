migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')

    // 1. dia_vencimento (number)
    if (!col.fields.getByName('dia_vencimento')) {
      col.fields.add(
        new NumberField({
          name: 'dia_vencimento',
        }),
      )
    }

    // 2. valor_visita_improdutiva (number)
    if (!col.fields.getByName('valor_visita_improdutiva')) {
      col.fields.add(
        new NumberField({
          name: 'valor_visita_improdutiva',
        }),
      )
    }

    // 3. prazo_chamado_ordinario (text)
    if (!col.fields.getByName('prazo_chamado_ordinario')) {
      col.fields.add(
        new TextField({
          name: 'prazo_chamado_ordinario',
        }),
      )
    }

    // 4. prazo_chamado_urgente (text)
    if (!col.fields.getByName('prazo_chamado_urgente')) {
      col.fields.add(
        new TextField({
          name: 'prazo_chamado_urgente',
        }),
      )
    }

    // 5. tipo_pagamento (select)
    if (!col.fields.getByName('tipo_pagamento')) {
      col.fields.add(
        new SelectField({
          name: 'tipo_pagamento',
          values: ['Boleto Bancário', 'Pix', 'Transferência Bancária', 'Outro'],
          maxSelect: 1,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    const fieldNames = [
      'dia_vencimento',
      'valor_visita_improdutiva',
      'prazo_chamado_ordinario',
      'prazo_chamado_urgente',
      'tipo_pagamento',
    ]
    for (const fn of fieldNames) {
      if (col.fields.getByName(fn)) {
        col.fields.removeByName(fn)
      }
    }
    app.save(col)
  },
)
