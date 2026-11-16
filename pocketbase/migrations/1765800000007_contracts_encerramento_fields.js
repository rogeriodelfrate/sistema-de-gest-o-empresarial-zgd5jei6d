// pocketbase/migrations/1765800000007_contracts_encerramento_fields.js
// v0.0.651 — Encerramento de contrato (Rodada A): campos do encerramento em contracts
//
// - data_fim (date, opcional): data final escolhida pelo usuário no encerramento.
//   Vazio = contrato ativo (ainda não encerrado). Já existia no schema — a escrita
//   é idempotente (só cria quando ausente).
// - observacao_encerramento (text, opcional): texto LITERAL do rateio gravado no
//   encerramento, ex.: "Rateio referente ao período de 01/11/2026 a 20/11/2026 (encerramento do contrato)".
//
// Nada é alterado nem removido dos campos existentes.

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')

    // 1. data_fim (date, opcional)
    if (!col.fields.getByName('data_fim')) {
      col.fields.add(
        new DateField({
          name: 'data_fim',
          required: false,
        }),
      )
    }

    // 2. observacao_encerramento (text, opcional)
    if (!col.fields.getByName('observacao_encerramento')) {
      col.fields.add(
        new TextField({
          name: 'observacao_encerramento',
          required: false,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    if (col.fields.getByName('data_fim')) {
      col.fields.removeByName('data_fim')
      app.save(col)
    }
    if (col.fields.getByName('observacao_encerramento')) {
      col.fields.removeByName('observacao_encerramento')
      app.save(col)
    }
  },
)
