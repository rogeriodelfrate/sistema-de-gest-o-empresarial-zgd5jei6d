/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.860 — Peça única: "Tipo de pagamento" no lançamento de abastecimento.
// Opções: 'cartao' (cartão de abastecimento), 'direto' (pagamento direto),
// 'particular' (pagamento particular).
//   - 'cartao' e 'particular': só alimentam o custo de deslocamento (como hoje).
//   - 'direto': o frontend cria automaticamente uma DESPESA OPERACIONAL em
//     expense_entries (status 'lancada' = pendente de aprovação do gestor,
//     campo 'reembolso' existente indicando reembolsável ou não). A despesa
//     referencia o abastecimento de origem em despesa_origem (abaixo) para
//     não ser criada em duplicidade ao re-salvar/editar.
// Nada fiscal é tocado. Sem hooks.
migrate(
  (app) => {
    const TAG = 'REFUELING-TIPO-PAGAMENTO'
    const col = app.findCollectionByNameOrId('vehicle_refuelings')

    // 1. tipo_pagamento: select com os 3 valores exatos, default preenchido no app
    if (!col.fields.getByName('tipo_pagamento')) {
      col.fields.add(
        new SelectField({
          name: 'tipo_pagamento',
          values: ['cartao', 'direto', 'particular'],
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo select 'tipo_pagamento' adicionado.")
    }

    // 2. despesa_origem: relation 1:1 para expense_entries (rastreabilidade +
    //    dedupe de despesa em re-salvamentos)
    if (!col.fields.getByName('despesa_origem')) {
      const expCol = app.findCollectionByNameOrId('expense_entries')
      col.fields.add(
        new RelationField({
          name: 'despesa_origem',
          collectionId: expCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo relation 'despesa_origem' adicionado.")
    }

    app.save(col)
    console.log(TAG + ' concluído (idempotente).')
  },
  (app) => {
    // down: nada — o contrato final é o vigente
  },
)
