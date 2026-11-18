/// <reference path="../pb_data/types.d.ts" />
// v0.0.675 — Proposta de Cobertura (espelho para empresa parceira)
migrate(
  (app) => {
    if (!app.hasTable('proposal_coberturas')) {
      const proposalsCollection = app.findCollectionByNameOrId('proposals')
      const usersCollection = app.findCollectionByNameOrId('users')

      const fields = [
        {
          name: 'proposta',
          type: 'relation',
          required: true,
          collectionId: proposalsCollection.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'parceiro',
          type: 'select',
          required: true,
          values: ['protege', 'rsfti', 'ready'],
          maxSelect: 1,
        },
        { name: 'parceiro_nome', type: 'text' },
        { name: 'percentual', type: 'number' },
        { name: 'data_emissao', type: 'text' },
        { name: 'proposta_referencia_numero', type: 'text' },
        { name: 'total_geral', type: 'number' },
        {
          name: 'arquivo',
          type: 'file',
          required: true,
          maxSelect: 1,
          maxSize: 20971520,
          mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        },
        {
          name: 'gerado_por',
          type: 'relation',
          required: false,
          collectionId: usersCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'gerado_por_nome', type: 'text' },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        {
          name: 'updated',
          type: 'autodate',
          onCreate: true,
          onUpdate: true,
        },
      ]

      const col = new Collection({
        name: 'proposal_coberturas',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: fields,
        indexes: [],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('proposal_coberturas')
      app.delete(col)
    } catch (_) {}
  },
)
