migrate(
  (app) => {
    // 1. Coleção: departments (Departamentos da empresa)
    if (!app.hasTable('departments')) {
      const departmentsCol = new Collection({
        name: 'departments',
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
            name: 'responsavel',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'cor', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_departments_nome ON departments (nome)'],
      })
      app.save(departmentsCol)

      // Seed de departamentos padrão da RD Engenharia
      const depts = [
        { nome: 'Operacional / Técnico', codigo: 'OPER', cor: '#0284c7' },
        { nome: 'Comercial / Vendas', codigo: 'COM', cor: '#10b981' },
        { nome: 'Administrativo / Financeiro', codigo: 'ADM', cor: '#8b5cf6' },
        { nome: 'Diretoria / Gestão', codigo: 'DIR', cor: '#f59e0b' },
      ]
      depts.forEach((d) => {
        try {
          const rec = new Record(departmentsCol, {
            nome: d.nome,
            codigo: d.codigo,
            cor: d.cor,
            ativo: true,
          })
          app.save(rec)
        } catch (_) {}
      })
    }

    const deptColId = app.findCollectionByNameOrId('departments').id

    // 2. Campo 'departamento' em employees e rh_job_positions (se não existir relation)
    const empCol = app.findCollectionByNameOrId('employees')
    if (!empCol.fields.getByName('departamento')) {
      empCol.fields.add(
        new RelationField({
          name: 'departamento',
          collectionId: deptColId,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(empCol)
    }

    // 3. Coleção: sales_goals (Metas de Faturamento - Geral e por Consultor)
    if (!app.hasTable('sales_goals')) {
      const salesGoalsCol = new Collection({
        name: 'sales_goals',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number' }, // 0 = ano todo, 1..12 = mês específico
          {
            name: 'consultor',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'meta_valor', type: 'number', required: true },
          { name: 'meta_quantidade', type: 'number' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_sales_goals_ano_mes ON sales_goals (ano, mes)'],
      })
      app.save(salesGoalsCol)
    }

    // 4. Coleção: sales_commissions (Políticas e percentuais de comissão por consultor)
    if (!app.hasTable('sales_commissions')) {
      const salesCommissionsCol = new Collection({
        name: 'sales_commissions',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'consultor',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
            required: true,
          },
          { name: 'percentual_padrao', type: 'number', required: true },
          { name: 'percentual_servicos', type: 'number' },
          { name: 'percentual_produtos', type: 'number' },
          { name: 'percentual_recorrente', type: 'number' },
          { name: 'ativo', type: 'bool' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_sales_comm_consultor ON sales_commissions (consultor)'],
      })
      app.save(salesCommissionsCol)
    }

    // 5. Coleção: purchase_orders (Pedidos de Compra)
    if (!app.hasTable('purchase_orders')) {
      const purchaseOrdersCol = new Collection({
        name: 'purchase_orders',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'numero', type: 'text', required: true },
          { name: 'titulo', type: 'text', required: true },
          {
            name: 'solicitante',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
            required: true,
          },
          {
            name: 'fornecedor',
            type: 'relation',
            collectionId: app.findCollectionByNameOrId('suppliers').id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'fornecedor_nome', type: 'text' },
          { name: 'valor_total', type: 'number', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: [
              'Rascunho',
              'Aguardando Aprovação',
              'Aprovado',
              'Aprovado com Ressalva',
              'Reprovado',
              'Recebido',
              'Cancelado',
            ],
            maxSelect: 1,
          },
          { name: 'itens_json', type: 'json' },
          { name: 'justificativa_solicitacao', type: 'text' },
          { name: 'parecer_gestor', type: 'text' },
          {
            name: 'aprovado_por',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'data_aprovacao', type: 'date' },
          { name: 'previsao_entrega', type: 'date' },
          {
            name: 'ordem_servico',
            type: 'relation',
            collectionId: app.findCollectionByNameOrId('service_orders').id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'proposta',
            type: 'relation',
            collectionId: app.findCollectionByNameOrId('proposals').id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_po_numero ON purchase_orders (numero)',
          'CREATE INDEX idx_po_status ON purchase_orders (status)',
          'CREATE INDEX idx_po_solicitante ON purchase_orders (solicitante)',
        ],
      })
      app.save(purchaseOrdersCol)
    }

    // 6. Campo 'modalidade_recorrente' em contracts e proposals (Locação, Manutenção, Monitoramento, Portaria Remota)
    const contractsCol = app.findCollectionByNameOrId('contracts')
    if (!contractsCol.fields.getByName('modalidade_recorrente')) {
      contractsCol.fields.add(
        new SelectField({
          name: 'modalidade_recorrente',
          values: ['Locação', 'Manutenção', 'Monitoramento', 'Portaria Remota', 'Outra'],
          maxSelect: 1,
        }),
      )
      app.save(contractsCol)
    }

    const proposalsCol = app.findCollectionByNameOrId('proposals')
    if (!proposalsCol.fields.getByName('modalidade_recorrente')) {
      proposalsCol.fields.add(
        new SelectField({
          name: 'modalidade_recorrente',
          values: ['Locação', 'Manutenção', 'Monitoramento', 'Portaria Remota', 'Outra'],
          maxSelect: 1,
        }),
      )
      app.save(proposalsCol)
    }

    // 7. Campos em inbound_invoices: status_conferencia ('pendente' | 'em_conferencia' | 'conferida' | 'com_divergencia')
    const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
    if (!inboundCol.fields.getByName('status_conferencia')) {
      inboundCol.fields.add(
        new SelectField({
          name: 'status_conferencia',
          values: ['pendente', 'em_conferencia', 'conferida', 'com_divergencia'],
          maxSelect: 1,
        }),
      )
      app.save(inboundCol)
    }
    if (!inboundCol.fields.getByName('conferido_por')) {
      inboundCol.fields.add(
        new RelationField({
          name: 'conferido_por',
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(inboundCol)
    }
    if (!inboundCol.fields.getByName('data_conferencia')) {
      inboundCol.fields.add(
        new DateField({
          name: 'data_conferencia',
        }),
      )
      app.save(inboundCol)
    }

    // 8. Atualizar tipos de notificação in_app_notifications para incluir avisos de sanção, avaria e compras
    const notifCol = app.findCollectionByNameOrId('in_app_notifications')
    const tipoNotifField = notifCol.fields.getByName('tipo')
    if (tipoNotifField && tipoNotifField.values) {
      const cur = tipoNotifField.values
      const toAdd = [
        'sancao_pendente_aprovacao',
        'sancao_aprovada',
        'sancao_reprovada',
        'sancao_publicada',
        'frota_avaria',
        'pedido_compra_aprovacao',
      ]
      let changed = false
      toAdd.forEach((t) => {
        if (cur.indexOf(t) === -1) {
          cur.push(t)
          changed = true
        }
      })
      if (changed) {
        tipoNotifField.values = cur
        tipoNotifField.maxSelect = 1
        app.save(notifCol)
      }
    }
  },
  (app) => {
    // Reversões defensivas
    try {
      const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
      if (inboundCol.fields.getByName('status_conferencia')) {
        inboundCol.fields.removeByName('status_conferencia')
        app.save(inboundCol)
      }
    } catch (_) {}
  },
)
