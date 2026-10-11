migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const customersCol = app.findCollectionByNameOrId('customers')
    const proposalsCol = app.findCollectionByNameOrId('proposals')
    const serviceOrdersCol = app.findCollectionByNameOrId('service_orders')
    const inboundInvoicesCol = app.findCollectionByNameOrId('inbound_invoices')
    const employeesCol = app.findCollectionByNameOrId('employees')

    // 1. Coleção: projects
    const projects = new Collection({
      name: 'projects',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'codigo', type: 'text' },
        { name: 'descricao', type: 'text' },
        {
          name: 'cliente',
          type: 'relation',
          collectionId: customersCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['planejamento', 'em_andamento', 'concluido', 'cancelado'],
          maxSelect: 1,
        },
        { name: 'data_inicio_prevista', type: 'date' },
        { name: 'data_fim_prevista', type: 'date' },
        { name: 'data_inicio_real', type: 'date' },
        { name: 'data_fim_real', type: 'date' },
        { name: 'orcamento_previsto', type: 'number' },
        { name: 'valor_contratado', type: 'number' },
        {
          name: 'proposta',
          type: 'relation',
          collectionId: proposalsCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'ordem_servico',
          type: 'relation',
          collectionId: serviceOrdersCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'responsavel',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_projects_status ON projects (status)',
        'CREATE INDEX idx_projects_cliente ON projects (cliente)',
        'CREATE INDEX idx_projects_proposta ON projects (proposta)',
        'CREATE INDEX idx_projects_created ON projects (created DESC)',
      ],
    })
    app.save(projects)

    const savedProjectsCol = app.findCollectionByNameOrId('projects')

    // 2. Coleção: project_cost_entries
    const costEntries = new Collection({
      name: 'project_cost_entries',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'projeto',
          type: 'relation',
          required: true,
          collectionId: savedProjectsCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['material_nf', 'mao_de_obra', 'outro_direto'],
          maxSelect: 1,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'data', type: 'date', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'categoria', type: 'text' }, // Frete, Materiais extras, Serviços terceirizados, Locação, Mão de Obra, Insumos NF, etc.

        // Vínculos específicos para materiais de Nota Fiscal (Inbound Invoice)
        {
          name: 'nota_fiscal',
          type: 'relation',
          collectionId: inboundInvoicesCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'item_nf_codigo', type: 'text' },
        { name: 'item_nf_descricao', type: 'text' },
        { name: 'quantidade_alocada', type: 'number' },
        { name: 'unidade_medida', type: 'text' },
        { name: 'valor_unitario', type: 'number' },

        // Vínculos específicos para Mão de Obra
        {
          name: 'funcionario',
          type: 'relation',
          collectionId: employeesCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'unidade_tempo',
          type: 'select',
          values: ['horas', 'dias'],
          maxSelect: 1,
        },
        { name: 'quantidade_tempo', type: 'number' },
        { name: 'valor_taxa_tempo', type: 'number' },

        // Metadados adicionais
        {
          name: 'registrado_por',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_pce_projeto ON project_cost_entries (projeto)',
        'CREATE INDEX idx_pce_tipo ON project_cost_entries (tipo)',
        'CREATE INDEX idx_pce_data ON project_cost_entries (data DESC)',
        'CREATE INDEX idx_pce_nf ON project_cost_entries (nota_fiscal)',
        'CREATE INDEX idx_pce_func ON project_cost_entries (funcionario)',
      ],
    })
    app.save(costEntries)
  },
  (app) => {
    try {
      const costEntries = app.findCollectionByNameOrId('project_cost_entries')
      app.delete(costEntries)
    } catch (_) {}

    try {
      const projects = app.findCollectionByNameOrId('projects')
      app.delete(projects)
    } catch (_) {}
  },
)
