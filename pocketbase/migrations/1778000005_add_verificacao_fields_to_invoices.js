/**
 * Migração 1778000005 — Campos de verificação pós-emissão na coleção invoices.
 *
 * Contexto: processo automático de verificação pós-emissão (lib_post_emit_verification.js)
 * grava na própria fatura o resultado estruturado da conferência do documento autorizado.
 *
 * Campos adicionados:
 *  - verificacao_status: text ('Ok' | 'Divergências')
 *  - verificacao_json: text (JSON estruturado com divergências: regra, campo,
 *    esperado, encontrado, item)
 *
 * Idempotente: só adiciona se os campos não existirem.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const fieldNames = collection.fields.map((f) => f.name)

    if (!fieldNames.includes('verificacao_status')) {
      collection.fields.add(
        new Field({
          type: 'text',
          name: 'verificacao_status',
        }),
      )
    }

    if (!fieldNames.includes('verificacao_json')) {
      collection.fields.add(
        new Field({
          type: 'text',
          name: 'verificacao_json',
        }),
      )
    }

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const fieldNames = collection.fields.map((f) => f.name)

    for (const fieldName of ['verificacao_status', 'verificacao_json']) {
      if (fieldNames.includes(fieldName)) {
        collection.fields.removeByName(fieldName)
      }
    }

    app.save(collection)
  },
)
