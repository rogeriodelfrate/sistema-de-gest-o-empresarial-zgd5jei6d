/// <reference path="../pb_data/types.d.ts" />
// Campos para alocação de custos de notas recebidas (compras) a projetos/obras:
// - status: 'ativo' | 'anulado' — anulação em cascata quando a nota é cancelada
//   (linhas antigas ficam com status vazio = tratadas como 'ativo' em todos os filtros)
// - consumo_direto: gasto que vai direto ao projeto, sem passagem por estoque
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('project_cost_entries')

    const statusField = new Field({
      type: 'select',
      name: 'status',
      values: ['ativo', 'anulado'],
      maxSelect: 1,
      required: false,
    })
    collection.fields.add(statusField)

    const consumoField = new Field({
      type: 'bool',
      name: 'consumo_direto',
      required: false,
    })
    collection.fields.add(consumoField)

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('project_cost_entries')
    collection.fields.removeByName('status')
    collection.fields.removeByName('consumo_direto')
    app.save(collection)
  },
)
