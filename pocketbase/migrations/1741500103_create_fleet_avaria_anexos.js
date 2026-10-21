/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    if (!app.hasTable('fleet_avaria_anexos')) {
      const usageLogsCollection = app.findCollectionByNameOrId('vehicle_usage_logs')
      const vehiclesCollection = app.findCollectionByNameOrId('vehicles')
      const usersCollection = app.findCollectionByNameOrId('users')

      let sinistroProcId = null
      try {
        const spCol = app.findCollectionByNameOrId('vehicle_sinistro_procedures')
        sinistroProcId = spCol?.id || null
      } catch (_) {}

      const fields = [
        {
          name: 'veiculo',
          type: 'relation',
          required: false,
          collectionId: vehiclesCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'usage_log',
          type: 'relation',
          required: false,
          collectionId: usageLogsCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'sinistro_procedure',
          type: 'text', // id do vehicle_sinistro_procedures
        },
        {
          name: 'vinculo_tipo',
          type: 'select',
          values: [
            'avaria_geral',
            'sinistro_geral',
            'sinistro_checklist',
            'sinistro_reparo',
            'sinistro_indenizacao',
          ],
          maxSelect: 1,
        },
        {
          name: 'vinculo_item_id',
          type: 'text',
        },
        {
          name: 'categoria',
          type: 'select',
          values: [
            'boletim_ocorrencia',
            'orcamento',
            'vistoria',
            'laudo_pericia',
            'comprovante_pagamento',
            'outro',
          ],
          maxSelect: 1,
        },
        {
          name: 'titulo',
          type: 'text',
          required: true,
        },
        {
          name: 'arquivo',
          type: 'file',
          required: true,
          maxSelect: 1,
          maxSize: 20971520, // 20MB
          mimeTypes: [
            'application/pdf',
            'image/jpeg',
            'image/png',
            'image/webp',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ],
        },
        {
          name: 'nome_original',
          type: 'text',
        },
        {
          name: 'tamanho_bytes',
          type: 'number',
        },
        {
          name: 'usuario',
          type: 'relation',
          required: false,
          collectionId: usersCollection.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'usuario_nome',
          type: 'text',
        },
        {
          name: 'observacoes',
          type: 'text',
        },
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
        name: 'fleet_avaria_anexos',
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
      const col = app.findCollectionByNameOrId('fleet_avaria_anexos')
      app.delete(col)
    } catch (_) {}
  },
)
