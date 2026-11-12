/**
 * Migração 1778000004 — Campos de confirmação de ICMS-ST na fatura (invoices).
 *
 * Contexto: NF-e interestadual (CFOP 6xxx) com produtos sujeitos à Substituição
 * Tributária (ICMS-ST) exige confirmação operacional antes da transmissão.
 *
 * Campos adicionados na coleção invoices:
 *  - st_confirmado: bool (indica se o recolhimento/isenção foi conferido e aprovado)
 *  - st_data_recolhimento: date (data em que a guia GNRE/DAE foi recolhida)
 *  - st_guia_numero: text (número da guia de recolhimento ou comprovante)
 *  - st_observacoes: text (motivo/isenção/detalhes informados pelo usuário)
 *
 * Idempotente: só adiciona se os campos não existirem.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const fieldNames = collection.fields.map((f) => f.name)

    if (!fieldNames.includes('st_confirmado')) {
      collection.fields.add(
        new Field({
          type: 'bool',
          name: 'st_confirmado',
        }),
      )
    }

    if (!fieldNames.includes('st_data_recolhimento')) {
      collection.fields.add(
        new Field({
          type: 'date',
          name: 'st_data_recolhimento',
        }),
      )
    }

    if (!fieldNames.includes('st_guia_numero')) {
      collection.fields.add(
        new Field({
          type: 'text',
          name: 'st_guia_numero',
        }),
      )
    }

    if (!fieldNames.includes('st_observacoes')) {
      collection.fields.add(
        new Field({
          type: 'text',
          name: 'st_observacoes',
        }),
      )
    }

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const fieldNames = collection.fields.map((f) => f.name)

    for (const fieldName of [
      'st_confirmado',
      'st_data_recolhimento',
      'st_guia_numero',
      'st_observacoes',
    ]) {
      if (fieldNames.includes(fieldName)) {
        collection.fields.removeByName(fieldName)
      }
    }

    app.save(collection)
  },
)
