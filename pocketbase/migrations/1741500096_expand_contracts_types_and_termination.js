migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')

    // 1. tipo_contrato
    if (!col.fields.getByName('tipo_contrato')) {
      col.fields.add(
        new SelectField({
          name: 'tipo_contrato',
          values: [
            'Locação de Equipamentos',
            'Monitoramento de Alarmes e Imagens',
            'Portaria Remota',
            'Manutenção Corretiva e Preventiva',
            'Alocação de Mão de Obra',
            'Venda com Serviços',
            'Outro',
          ],
          maxSelect: 1,
        }),
      )
    }

    // 2. contrato_atrelado_proposta (bool)
    if (!col.fields.getByName('contrato_atrelado_proposta')) {
      col.fields.add(
        new BoolField({
          name: 'contrato_atrelado_proposta',
        }),
      )
    }

    // 3. custo_materiais (number)
    if (!col.fields.getByName('custo_materiais')) {
      col.fields.add(
        new NumberField({
          name: 'custo_materiais',
        }),
      )
    }

    // 4. incluir_servicos_locacao (bool)
    if (!col.fields.getByName('incluir_servicos_locacao')) {
      col.fields.add(
        new BoolField({
          name: 'incluir_servicos_locacao',
        }),
      )
    }

    // 5. markup (number)
    if (!col.fields.getByName('markup')) {
      col.fields.add(
        new NumberField({
          name: 'markup',
        }),
      )
    }

    // 6. composicao_tipo (select: proposta | manual)
    if (!col.fields.getByName('composicao_tipo')) {
      col.fields.add(
        new SelectField({
          name: 'composicao_tipo',
          values: ['proposta', 'manual'],
          maxSelect: 1,
        }),
      )
    }

    // 7. composicao_campos (json)
    if (!col.fields.getByName('composicao_campos')) {
      col.fields.add(
        new JSONField({
          name: 'composicao_campos',
        }),
      )
    }

    // 8. documento_fiscal_tipo (select: nfe | nfse)
    if (!col.fields.getByName('documento_fiscal_tipo')) {
      col.fields.add(
        new SelectField({
          name: 'documento_fiscal_tipo',
          values: ['nfe', 'nfse'],
          maxSelect: 1,
        }),
      )
    }

    // 9. lc116_codigo (text)
    if (!col.fields.getByName('lc116_codigo')) {
      col.fields.add(
        new TextField({
          name: 'lc116_codigo',
        }),
      )
    }

    // 10. rescisao_dados (json)
    if (!col.fields.getByName('rescisao_dados')) {
      col.fields.add(
        new JSONField({
          name: 'rescisao_dados',
        }),
      )
    }

    // 11. data_rescisao (date)
    if (!col.fields.getByName('data_rescisao')) {
      col.fields.add(
        new DateField({
          name: 'data_rescisao',
        }),
      )
    }

    // 12. multa_rescisoria_valor (number)
    if (!col.fields.getByName('multa_rescisoria_valor')) {
      col.fields.add(
        new NumberField({
          name: 'multa_rescisoria_valor',
        }),
      )
    }

    // 13. clausulas_personalizadas (json)
    if (!col.fields.getByName('clausulas_personalizadas')) {
      col.fields.add(
        new JSONField({
          name: 'clausulas_personalizadas',
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    const fieldNames = [
      'tipo_contrato',
      'contrato_atrelado_proposta',
      'custo_materiais',
      'incluir_servicos_locacao',
      'markup',
      'composicao_tipo',
      'composicao_campos',
      'documento_fiscal_tipo',
      'lc116_codigo',
      'rescisao_dados',
      'data_rescisao',
      'multa_rescisoria_valor',
      'clausulas_personalizadas',
    ]
    for (const fn of fieldNames) {
      if (col.fields.getByName(fn)) {
        col.fields.removeByName(fn)
      }
    }
    app.save(col)
  },
)
