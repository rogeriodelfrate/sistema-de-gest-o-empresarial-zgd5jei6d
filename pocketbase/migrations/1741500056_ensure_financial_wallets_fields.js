/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir campos e regras na coleção financial_wallets
    try {
      const walletColl = app.findCollectionByNameOrId('financial_wallets')
      if (walletColl) {
        walletColl.listRule = '@request.auth.id != ""'
        walletColl.viewRule = '@request.auth.id != ""'
        walletColl.createRule = '@request.auth.id != ""'
        walletColl.updateRule = '@request.auth.id != ""'
        walletColl.deleteRule = '@request.auth.id != ""'

        if (!walletColl.fields.getByName('nome')) {
          walletColl.fields.addAt(99, new TextField({ name: 'nome', required: true }))
        }
        if (!walletColl.fields.getByName('tipo')) {
          walletColl.fields.addAt(
            99,
            new SelectField({
              name: 'tipo',
              values: ['Conta Bancária', 'Caixa Físico', 'PIX', 'Outro'],
              maxSelect: 1,
            }),
          )
        }
        if (!walletColl.fields.getByName('banco')) {
          walletColl.fields.addAt(99, new TextField({ name: 'banco' }))
        }
        if (!walletColl.fields.getByName('agencia')) {
          walletColl.fields.addAt(99, new TextField({ name: 'agencia' }))
        }
        if (!walletColl.fields.getByName('conta')) {
          walletColl.fields.addAt(99, new TextField({ name: 'conta' }))
        }
        if (!walletColl.fields.getByName('saldo_inicial')) {
          walletColl.fields.addAt(99, new NumberField({ name: 'saldo_inicial' }))
        }
        if (!walletColl.fields.getByName('ativo')) {
          walletColl.fields.addAt(99, new BoolField({ name: 'ativo' }))
        }
        if (!walletColl.fields.getByName('observacoes')) {
          walletColl.fields.addAt(99, new TextField({ name: 'observacoes' }))
        }

        app.save(walletColl)
      }
    } catch (err) {
      console.error('Erro ao ajustar financial_wallets:', err)
    }
  },
  (app) => {
    // rollback opcional
  },
)
