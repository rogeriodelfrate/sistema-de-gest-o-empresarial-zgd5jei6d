/**
 * Migração 1778000003 — Campos de Substituição Tributária (ST) no produto.
 *
 * Contexto: NF-e interestadual (CFOP 6xxx) de equipamentos de CFTV/segurança —
 * a RD (Simples Nacional, emissor) precisa saber por produto se o item está
 * sujeito a ST no estado de destino (ex.: câmeras, centrais de alarme e CFTV
 * na lista de ST do Paraná), para que a emissão exija confirmação do usuário
 * e grave a indicação de ICMS-ST na nota.
 *
 * Campos:
 *  - sujeito_a_st: bool  (false = não sujeito; default para não quebrar nada)
 *  - estados_st:   json   (array de UFs onde a ST incide; vazio/[] = todos os estados)
 *
 * Idempotente: só aplica se o campo não existir.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('products')
    const fieldNames = collection.fields.map((f) => f.name)

    if (!fieldNames.includes('sujeito_a_st')) {
      collection.fields.add(
        new Field({
          type: 'bool',
          name: 'sujeito_a_st',
        }),
      )
    }

    if (!fieldNames.includes('estados_st')) {
      collection.fields.add(
        new Field({
          type: 'json',
          name: 'estados_st',
        }),
      )
    }

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('products')
    const fieldNames = collection.fields.map((f) => f.name)

    for (const fieldName of ['estados_st', 'sujeito_a_st']) {
      if (fieldNames.includes(fieldName)) {
        collection.fields.removeByName(fieldName)
      }
    }

    app.save(collection)
  },
)
