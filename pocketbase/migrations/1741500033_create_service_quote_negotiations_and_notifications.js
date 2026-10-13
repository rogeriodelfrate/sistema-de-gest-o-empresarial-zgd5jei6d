migrate(
  (app) => {
    // 1. Coleção service_quote_requests (Solicitações e Negociações de Orçamentos com Técnicos Contratados)
    const quoteRequests = new Collection({
      name: 'service_quote_requests',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        { name: 'descricao_escopo', type: 'text', required: true },
        { name: 'quantidade_equipamentos', type: 'number', required: true, min: 0 },
        { name: 'valor_proposto', type: 'number', required: true, min: 0 },
        { name: 'valor_final', type: 'number', required: false, min: 0 },
        {
          name: 'tecnico_contratado',
          type: 'relation',
          required: true,
          collectionId: 'pbc_3735627160', // employees collection
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'tecnico_user',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'solicitado_por',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          values: ['pendente_tecnico', 'pendente_gestor', 'aceito', 'recusado'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'ultima_acao_por',
          type: 'select',
          values: ['gestor', 'tecnico'],
          maxSelect: 1,
          required: true,
        },
        { name: 'historico_negociacao', type: 'json', required: false },
        {
          name: 'ordem_servico',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('service_orders').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_sqr_numero ON service_quote_requests (numero)',
        'CREATE INDEX idx_sqr_tecnico ON service_quote_requests (tecnico_contratado)',
        'CREATE INDEX idx_sqr_status ON service_quote_requests (status)',
        'CREATE INDEX idx_sqr_solicitante ON service_quote_requests (solicitado_por)',
      ],
    })
    app.save(quoteRequests)

    // 2. Coleção in_app_notifications (Avisos e Notificações in-app em tempo real)
    const inAppNotifications = new Collection({
      name: 'in_app_notifications',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'destinatario_user',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'destinatario_employee',
          type: 'relation',
          required: false,
          collectionId: 'pbc_3735627160', // employees
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'para_gestores',
          type: 'bool',
          required: false,
        },
        { name: 'titulo', type: 'text', required: true },
        { name: 'mensagem', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          values: ['orcamento_servico', 'os', 'estoque', 'aviso_geral'],
          maxSelect: 1,
          required: true,
        },
        { name: 'link_acao', type: 'text', required: false },
        { name: 'referencia_id', type: 'text', required: false },
        { name: 'lida', type: 'bool', required: false },
        { name: 'data_leitura', type: 'text', required: false },
        { name: 'dados_extras', type: 'json', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ian_dest_user ON in_app_notifications (destinatario_user, lida)',
        'CREATE INDEX idx_ian_dest_emp ON in_app_notifications (destinatario_employee, lida)',
        'CREATE INDEX idx_ian_gestores ON in_app_notifications (para_gestores, lida)',
      ],
    })
    app.save(inAppNotifications)
  },
  (app) => {
    try {
      const nCol = app.findCollectionByNameOrId('in_app_notifications')
      app.delete(nCol)
    } catch (_) {}
    try {
      const qCol = app.findCollectionByNameOrId('service_quote_requests')
      app.delete(qCol)
    } catch (_) {}
  },
)
