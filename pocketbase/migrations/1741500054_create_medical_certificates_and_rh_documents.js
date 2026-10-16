/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Garantir coleção 'medical_certificates' (solicitada na tarefa E)
    if (!app.hasTable('medical_certificates')) {
      const empCol = app.findCollectionByNameOrId('employees')
      const userCol = app.findCollectionByNameOrId('users')

      const medCol = new Collection({
        name: 'medical_certificates',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'funcionario',
            type: 'relation',
            required: true,
            collectionId: empCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'data', type: 'date', required: true },
          { name: 'dias', type: 'number', required: false },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760, // 10MB
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'observacao', type: 'text', required: false },
          { name: 'cid', type: 'text', required: false },
          { name: 'medico_crm', type: 'text', required: false },
          {
            name: 'registrado_por',
            type: 'relation',
            collectionId: userCol.id,
            maxSelect: 1,
            required: false,
          },
          { name: 'data_registro', type: 'date', required: false },
          { name: 'visto', type: 'bool', required: false },
          { name: 'visto_por', type: 'text', required: false },
          { name: 'visto_em', type: 'date', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_med_cert_func ON medical_certificates (funcionario)',
          'CREATE INDEX idx_med_cert_data ON medical_certificates (data)',
          'CREATE INDEX idx_med_cert_visto ON medical_certificates (visto)',
        ],
      })
      app.save(medCol)
    }

    // 2. Garantir coleção 'rh_documents' (solicitada na tarefa G/H)
    if (!app.hasTable('rh_documents')) {
      const rhDocsCol = new Collection({
        name: 'rh_documents',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'titulo', type: 'text', required: true },
          { name: 'tipo', type: 'text', required: true }, // Contrato de Trabalho, Termo de Conduta, Manual de Procedimentos, etc.
          { name: 'versao', type: 'text', required: false },
          { name: 'conteudo', type: 'text', required: false }, // Editor de texto simples / Markdown / texto formatado
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 15728640, // 15MB
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'ativo', type: 'bool', required: false },
          { name: 'documento_hash', type: 'text', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_rh_docs_tipo ON rh_documents (tipo)',
          'CREATE INDEX idx_rh_docs_ativo ON rh_documents (ativo)',
        ],
      })
      app.save(rhDocsCol)
    }

    // 3. Garantir coleção 'rh_document_assignments' (solicitada na tarefa G/H)
    if (!app.hasTable('rh_document_assignments')) {
      const empCol = app.findCollectionByNameOrId('employees')
      const rhDocsCol = app.findCollectionByNameOrId('rh_documents')
      const userCol = app.findCollectionByNameOrId('users')

      const assignCol = new Collection({
        name: 'rh_document_assignments',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'documento',
            type: 'relation',
            required: true,
            collectionId: rhDocsCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'funcionario',
            type: 'relation',
            required: true,
            collectionId: empCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'enviado_em', type: 'date', required: false },
          { name: 'aceito_em', type: 'date', required: false },
          { name: 'assinatura_url', type: 'text', required: false }, // data URL do canvas ou imagem salva
          {
            name: 'assinatura_arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/png', 'image/jpeg', 'application/pdf'],
          },
          { name: 'progresso_leitura', type: 'number', required: false }, // 0 a 100 (%)
          { name: 'status', type: 'text', required: false }, // 'pendente' | 'aceito' | 'fisico_digitalizado'
          { name: 'versao_aceita', type: 'text', required: false },
          { name: 'documento_hash_aceito', type: 'text', required: false },
          { name: 'ip_aceite', type: 'text', required: false },
          { name: 'observacoes_dp', type: 'text', required: false },
          {
            name: 'atribuido_por',
            type: 'relation',
            collectionId: userCol.id,
            maxSelect: 1,
            required: false,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_rh_assign_doc ON rh_document_assignments (documento)',
          'CREATE INDEX idx_rh_assign_func ON rh_document_assignments (funcionario)',
          'CREATE INDEX idx_rh_assign_status ON rh_document_assignments (status)',
        ],
      })
      app.save(assignCol)
    }

    // 4. Sincronizar/Adicionar campos em employee_atestados se faltarem
    try {
      const atestadosCol = app.findCollectionByNameOrId('employee_atestados')
      if (atestadosCol) {
        let changed = false
        if (!atestadosCol.fields.getByName('visto')) {
          atestadosCol.fields.add(new BoolField({ name: 'visto', required: false }))
          changed = true
        }
        if (!atestadosCol.fields.getByName('visto_por')) {
          atestadosCol.fields.add(new TextField({ name: 'visto_por', required: false }))
          changed = true
        }
        if (!atestadosCol.fields.getByName('visto_em')) {
          atestadosCol.fields.add(new DateField({ name: 'visto_em', required: false }))
          changed = true
        }
        if (changed) {
          app.save(atestadosCol)
        }
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const assign = app.findCollectionByNameOrId('rh_document_assignments')
      if (assign) app.delete(assign)
    } catch (_) {}
    try {
      const docs = app.findCollectionByNameOrId('rh_documents')
      if (docs) app.delete(docs)
    } catch (_) {}
    try {
      const med = app.findCollectionByNameOrId('medical_certificates')
      if (med) app.delete(med)
    } catch (_) {}
  },
)
