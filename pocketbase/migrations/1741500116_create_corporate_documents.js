migrate(
  (app) => {
    // Criação da coleção corporate_documents para atender o requisito:
    // Categorias: CREA (ARTs, registro responsável técnico, anuidades...),
    // Empresa (contrato social, CNPJ, IE...),
    // Seguranca do Trabalho (laudos, fichas de EPI, atestados, NRs/CAT/PCMSO/PGR...),
    // Certidoes (CNDs: Federal, Estadual, Municipal, FGTS, CNDT...)
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const collection = new Collection({
      name: 'corporate_documents',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'titulo',
          type: 'text',
          required: true,
        },
        {
          name: 'categoria',
          type: 'select',
          required: true,
          values: ['crea', 'empresa', 'seguranca_trabalho', 'certidoes'],
          maxSelect: 1,
        },
        {
          name: 'subtipo',
          type: 'text',
          required: false,
        },
        {
          name: 'data_emissao',
          type: 'date',
          required: false,
        },
        {
          name: 'data_validade',
          type: 'date',
          required: false,
        },
        {
          name: 'orgao_emissor',
          type: 'text',
          required: false,
        },
        {
          name: 'numero_registro',
          type: 'text',
          required: false,
        },
        {
          name: 'observacoes',
          type: 'text',
          required: false,
        },
        {
          name: 'arquivo',
          type: 'file',
          required: false,
          maxSelect: 1,
          maxSize: 20971520, // 20 MB
        },
        {
          name: 'criado_por',
          type: 'relation',
          required: false,
          collectionId: usersCol.id,
          maxSelect: 1,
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
      ],
    })

    app.save(collection)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('corporate_documents')
      if (col) {
        app.delete(col)
      }
    } catch (err) {
      // ignora se não existir
    }
  },
)
