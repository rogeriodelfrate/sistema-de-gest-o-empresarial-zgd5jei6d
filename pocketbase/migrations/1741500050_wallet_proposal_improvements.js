/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Campos de frete e parcelas_json em proposals
    try {
      const proposalsColl = app.findCollectionByNameOrId('proposals')
      if (proposalsColl) {
        if (!proposalsColl.fields.getByName('frete')) {
          proposalsColl.fields.addAt(
            99,
            new NumberField({
              name: 'frete',
              min: 0,
            }),
          )
        }
        if (!proposalsColl.fields.getByName('parcelas_json')) {
          proposalsColl.fields.addAt(
            99,
            new JSONField({
              name: 'parcelas_json',
            }),
          )
        }
        app.save(proposalsColl)
      }
    } catch (err) {
      console.error('Erro ao atualizar fields de proposals:', err)
    }

    // 2. Campos bancários em company_settings
    try {
      const compColl = app.findCollectionByNameOrId('company_settings')
      if (compColl) {
        const fieldsToAdd = [
          'banco_nome',
          'banco_agencia',
          'banco_conta',
          'banco_chave_pix',
          'banco_favorecido',
        ]
        for (const fName of fieldsToAdd) {
          if (!compColl.fields.getByName(fName)) {
            compColl.fields.addAt(
              99,
              new TextField({
                name: fName,
              }),
            )
          }
        }
        app.save(compColl)
      }
    } catch (err) {
      console.error('Erro ao atualizar company_settings:', err)
    }

    // 3. Coleção financial_wallets (Carteiras financeiras)
    try {
      let walletColl = null
      try {
        walletColl = app.findCollectionByNameOrId('financial_wallets')
      } catch (_) {
        walletColl = null
      }

      if (!walletColl) {
        walletColl = new Collection({
          name: 'financial_wallets',
          type: 'base',
          listRule: '@request.auth.id != ""',
          viewRule: '@request.auth.id != ""',
          createRule: '@request.auth.id != ""',
          updateRule: '@request.auth.id != ""',
          deleteRule: '@request.auth.id != ""',
          fields: [
            new TextField({ name: 'nome', required: true }),
            new SelectField({
              name: 'tipo',
              values: ['Conta Bancária', 'Caixa Físico', 'PIX', 'Outro'],
              maxSelect: 1,
            }),
            new TextField({ name: 'banco' }),
            new TextField({ name: 'agencia' }),
            new TextField({ name: 'conta' }),
            new NumberField({ name: 'saldo_inicial' }),
            new BoolField({ name: 'ativo' }),
            new TextField({ name: 'observacoes' }),
          ],
        })
        app.save(walletColl)
      }
    } catch (err) {
      console.error('Erro ao criar financial_wallets:', err)
    }

    // 4. Campo carteira em invoices e expenses
    try {
      const invoicesColl = app.findCollectionByNameOrId('invoices')
      if (invoicesColl && !invoicesColl.fields.getByName('carteira')) {
        invoicesColl.fields.addAt(
          99,
          new TextField({
            name: 'carteira',
          }),
        )
        app.save(invoicesColl)
      }
    } catch (err) {
      console.error('Erro ao adicionar carteira em invoices:', err)
    }

    // 5. Campo carteira_produto e carteira_servico para baixas bipartidas se necessário
    try {
      const invoicesColl = app.findCollectionByNameOrId('invoices')
      if (invoicesColl) {
        if (!invoicesColl.fields.getByName('carteira_produto')) {
          invoicesColl.fields.addAt(99, new TextField({ name: 'carteira_produto' }))
        }
        if (!invoicesColl.fields.getByName('carteira_servico')) {
          invoicesColl.fields.addAt(99, new TextField({ name: 'carteira_servico' }))
        }
        app.save(invoicesColl)
      }
    } catch (err) {
      console.error('Erro ao adicionar carteiras bipartidas em invoices:', err)
    }

    try {
      const expensesColl = app.findCollectionByNameOrId('expenses')
      if (expensesColl && !expensesColl.fields.getByName('carteira')) {
        expensesColl.fields.addAt(
          99,
          new TextField({
            name: 'carteira',
          }),
        )
        app.save(expensesColl)
      }
    } catch (err) {
      console.error('Erro ao adicionar carteira em expenses:', err)
    }
  },
  (app) => {
    // Rollback opcional
  },
)
