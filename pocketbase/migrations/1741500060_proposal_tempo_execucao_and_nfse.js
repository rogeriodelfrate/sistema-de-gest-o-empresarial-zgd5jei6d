migrate(
  (app) => {
    // 1. Atualizar estrutura_execucao em products para incluir todas as 8 opções
    const productsCol = app.findCollectionByNameOrId('products')
    if (productsCol) {
      const fieldEstrutura = productsCol.fields.getByName('estrutura_execucao')
      const oitoOpcoes = [
        '1 técnico',
        '1 técnico + 1 auxiliar',
        '2 técnicos',
        '1 técnico + 2 auxiliares',
        '2 técnicos + 2 auxiliares',
        '1 engenheiro',
        '1 engenheiro + 1 técnico',
        '1 engenheiro + 2 técnicos + 2 auxiliares',
      ]
      if (fieldEstrutura) {
        fieldEstrutura.values = oitoOpcoes
      } else {
        productsCol.fields.add(
          new SelectField({
            name: 'estrutura_execucao',
            values: oitoOpcoes,
            maxSelect: 1,
          }),
        )
      }
      if (!productsCol.fields.getByName('tempo_execucao_horas')) {
        productsCol.fields.add(new NumberField({ name: 'tempo_execucao_horas' }))
      }
      app.save(productsCol)
    }

    // 2. Expandir collection proposals com tempo de execução e estrutura de equipe
    const proposalsCol = app.findCollectionByNameOrId('proposals')
    if (proposalsCol) {
      if (!proposalsCol.fields.getByName('tempo_estimado_horas')) {
        proposalsCol.fields.add(new NumberField({ name: 'tempo_estimado_horas' }))
      }
      if (!proposalsCol.fields.getByName('tempo_estimado_editado')) {
        proposalsCol.fields.add(new BoolField({ name: 'tempo_estimado_editado' }))
      }
      if (!proposalsCol.fields.getByName('tempo_estimado_manual_horas')) {
        proposalsCol.fields.add(new NumberField({ name: 'tempo_estimado_manual_horas' }))
      }
      if (!proposalsCol.fields.getByName('estrutura_equipe_sugerida')) {
        proposalsCol.fields.add(new TextField({ name: 'estrutura_equipe_sugerida' }))
      }
      if (!proposalsCol.fields.getByName('estrutura_equipe_manual')) {
        proposalsCol.fields.add(new TextField({ name: 'estrutura_equipe_manual' }))
      }
      app.save(proposalsCol)
    }

    // 3. Expandir quotes para manter sincronizado caso use quote_items
    const quotesCol = app.findCollectionByNameOrId('quotes')
    if (quotesCol) {
      if (!quotesCol.fields.getByName('tempo_estimado_horas')) {
        quotesCol.fields.add(new NumberField({ name: 'tempo_estimado_horas' }))
      }
      if (!quotesCol.fields.getByName('tempo_estimado_editado')) {
        quotesCol.fields.add(new BoolField({ name: 'tempo_estimado_editado' }))
      }
      if (!quotesCol.fields.getByName('estrutura_equipe_sugerida')) {
        quotesCol.fields.add(new TextField({ name: 'estrutura_equipe_sugerida' }))
      }
      app.save(quotesCol)
    }

    // 4. Expandir invoices com lançamento financeiro automático para NFS-e
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    if (invoicesCol) {
      if (!invoicesCol.fields.getByName('lancamento_financeiro_auto')) {
        invoicesCol.fields.add(new BoolField({ name: 'lancamento_financeiro_auto' }))
      }
      if (!invoicesCol.fields.getByName('financeiro_status_detalhe')) {
        invoicesCol.fields.add(new TextField({ name: 'financeiro_status_detalhe' }))
      }
      app.save(invoicesCol)
    }

    // 5. Expandir inbound_invoices com campos de controle financeiro automático
    const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
    if (inboundCol) {
      if (!inboundCol.fields.getByName('financeiro_auto_gerado')) {
        inboundCol.fields.add(new BoolField({ name: 'financeiro_auto_gerado' }))
      }
      if (!inboundCol.fields.getByName('dispensa_estoque_servico')) {
        inboundCol.fields.add(new BoolField({ name: 'dispensa_estoque_servico' }))
      }
      app.save(inboundCol)
    }
  },
  (app) => {
    // rollback safe
  },
)
