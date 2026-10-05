migrate(
  (app) => {
    // 1. user_roles
    const userRoles = new Collection({
      name: 'user_roles',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'role',
          type: 'select',
          required: true,
          values: ['Admin', 'Financeiro', 'Operador', 'Consultor'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_user_roles_user ON user_roles (user)'],
    })
    app.save(userRoles)

    // 2. product_groups
    const productGroups = new Collection({
      name: 'product_groups',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'cor', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_product_groups_nome ON product_groups (nome)'],
    })
    app.save(productGroups)

    const productGroupsId = productGroups.id

    // 3. customers
    const customers = new Collection({
      name: 'customers',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome_razao', type: 'text', required: true },
        { name: 'nome_fantasia', type: 'text' },
        { name: 'tipo', type: 'select', required: true, values: ['PF', 'PJ'], maxSelect: 1 },
        { name: 'documento', type: 'text', required: true },
        { name: 'inscricao_estadual', type: 'text' },
        { name: 'inscricao_municipal', type: 'text' },
        { name: 'email', type: 'text' },
        { name: 'telefone', type: 'text' },
        { name: 'telefone_secundario', type: 'text' },
        { name: 'website', type: 'text' },
        { name: 'observacoes', type: 'text' },
        { name: 'cep', type: 'text' },
        { name: 'logradouro', type: 'text' },
        { name: 'numero', type: 'text' },
        { name: 'complemento', type: 'text' },
        { name: 'bairro', type: 'text' },
        { name: 'cidade', type: 'text' },
        {
          name: 'uf',
          type: 'select',
          values: [
            'AC',
            'AL',
            'AP',
            'AM',
            'BA',
            'CE',
            'DF',
            'ES',
            'GO',
            'MA',
            'MT',
            'MS',
            'MG',
            'PA',
            'PB',
            'PR',
            'PE',
            'PI',
            'RJ',
            'RN',
            'RS',
            'RO',
            'RR',
            'SC',
            'SP',
            'SE',
            'TO',
            'Outro',
          ],
          maxSelect: 1,
        },
        { name: 'pais', type: 'text' },
        { name: 'nota_email', type: 'text' },
        { name: 'sem_ie', type: 'bool' },
        { name: 'status', type: 'select', values: ['Ativo', 'Inativo'], maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_customers_documento ON customers (documento)',
        'CREATE INDEX idx_customers_email ON customers (email)',
      ],
    })
    app.save(customers)
    const customersId = customers.id

    // 4. products
    const products = new Collection({
      name: 'products',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'codigo', type: 'text', required: true },
        { name: 'nome', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['Produto', 'Serviço'],
          maxSelect: 1,
        },
        { name: 'grupo', type: 'relation', collectionId: productGroupsId, maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        {
          name: 'unidade_medida',
          type: 'select',
          values: ['UN', 'CX', 'KG', 'M', 'M²', 'H', 'DIA', 'MÊS', 'SERVIÇO'],
          maxSelect: 1,
        },
        { name: 'preco_venda', type: 'number', required: true },
        { name: 'custo_unitario', type: 'number' },
        { name: 'estoque_minimo', type: 'number' },
        { name: 'status', type: 'select', values: ['Ativo', 'Inativo'], maxSelect: 1 },
        { name: 'ncm', type: 'text' },
        { name: 'cfop', type: 'text' },
        { name: 'codigo_emissao', type: 'text' },
        { name: 'aliquota_icms', type: 'number' },
        { name: 'aliquota_ipi', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_products_codigo ON products (codigo)',
        'CREATE INDEX idx_products_grupo ON products (grupo)',
        'CREATE INDEX idx_products_tipo ON products (tipo)',
      ],
    })
    app.save(products)
    const productsId = products.id

    // 5. stock_movements
    const stockMovements = new Collection({
      name: 'stock_movements',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'produto',
          type: 'relation',
          required: true,
          collectionId: productsId,
          maxSelect: 1,
        },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['entrada', 'saida'],
          maxSelect: 1,
        },
        { name: 'quantidade', type: 'number', required: true },
        {
          name: 'motivo',
          type: 'select',
          required: true,
          values: ['venda', 'compra', 'ajuste', 'perda', 'os', 'producao'],
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'observacoes', type: 'text' },
        { name: 'usuario', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_stock_movements_prod_data ON stock_movements (produto, data)',
        'CREATE INDEX idx_stock_movements_tipo ON stock_movements (tipo)',
      ],
    })
    app.save(stockMovements)

    // 6. quotes
    const quotes = new Collection({
      name: 'quotes',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        {
          name: 'cliente',
          type: 'relation',
          required: true,
          collectionId: customersId,
          maxSelect: 1,
        },
        { name: 'ambiente', type: 'text' },
        { name: 'data_emissao', type: 'date' },
        { name: 'validade', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Rascunho', 'Enviado', 'Aprovado', 'Recusado', 'Convertido', 'Expirado'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_quotes_numero ON quotes (numero)',
        'CREATE INDEX idx_quotes_cliente ON quotes (cliente)',
        'CREATE INDEX idx_quotes_status ON quotes (status)',
      ],
    })
    app.save(quotes)
    const quotesId = quotes.id

    // 7. quote_items
    const quoteItems = new Collection({
      name: 'quote_items',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'orcamento',
          type: 'relation',
          required: true,
          collectionId: quotesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'ambiente', type: 'text' },
        { name: 'grupo_nome', type: 'text' },
        { name: 'produto', type: 'relation', collectionId: productsId, maxSelect: 1 },
        { name: 'nome_item', type: 'text' },
        { name: 'quantidade', type: 'number' },
        { name: 'preco_unitario', type: 'number', required: true },
        { name: 'desconto_percentual', type: 'number' },
        { name: 'subtotal', type: 'number' },
        { name: 'tipo_item', type: 'select', values: ['produto', 'servico'], maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_quote_items_orc ON quote_items (orcamento)',
        'CREATE INDEX idx_quote_items_prod ON quote_items (produto)',
      ],
    })
    app.save(quoteItems)

    // 8. proposals
    const proposals = new Collection({
      name: 'proposals',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        { name: 'cliente', type: 'relation', collectionId: customersId, maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        { name: 'valor', type: 'number' },
        { name: 'data', type: 'date' },
        { name: 'validade', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Rascunho', 'Enviada', 'Aceita', 'Rejeitada', 'Contrato Gerado'],
          maxSelect: 1,
        },
        { name: 'orcamento_origem', type: 'relation', collectionId: quotesId, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_proposals_numero ON proposals (numero)',
        'CREATE INDEX idx_proposals_cliente ON proposals (cliente)',
        'CREATE INDEX idx_proposals_status ON proposals (status)',
      ],
    })
    app.save(proposals)
    const proposalsId = proposals.id

    // 9. contracts
    const contracts = new Collection({
      name: 'contracts',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        { name: 'nome', type: 'text' },
        {
          name: 'cliente',
          type: 'relation',
          required: true,
          collectionId: customersId,
          maxSelect: 1,
        },
        { name: 'valor_mensal', type: 'number', required: true },
        { name: 'data_inicio', type: 'date' },
        { name: 'data_fim', type: 'date' },
        { name: 'recorrente', type: 'bool' },
        { name: 'automatico', type: 'bool' },
        {
          name: 'intervalo',
          type: 'select',
          values: ['Mensal', 'Quinzenal', 'Semanal'],
          maxSelect: 1,
        },
        { name: 'dia_referencia', type: 'number' },
        {
          name: 'status',
          type: 'select',
          values: ['Ativo', 'Pausado', 'Encerrado', 'Cancelado'],
          maxSelect: 1,
        },
        { name: 'proposta_id', type: 'relation', collectionId: proposalsId, maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_contracts_numero ON contracts (numero)',
        'CREATE INDEX idx_contracts_cliente ON contracts (cliente)',
        'CREATE INDEX idx_contracts_status ON contracts (status)',
      ],
    })
    app.save(contracts)
    const contractsId = contracts.id

    // 10. service_orders
    const serviceOrders = new Collection({
      name: 'service_orders',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        { name: 'cliente', type: 'relation', collectionId: customersId, maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        { name: 'responsavel', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        {
          name: 'prioridade',
          type: 'select',
          values: ['Baixa', 'Media', 'Alta', 'Urgente'],
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          values: ['Aberta', 'Em Andamento', 'Aguardando Pecas', 'Concluida', 'Cancelada'],
          maxSelect: 1,
        },
        { name: 'data_abertura', type: 'date' },
        { name: 'data_conclusao', type: 'date' },
        { name: 'total', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_so_numero ON service_orders (numero)',
        'CREATE INDEX idx_so_cliente ON service_orders (cliente)',
        'CREATE INDEX idx_so_status ON service_orders (status)',
      ],
    })
    app.save(serviceOrders)
    const serviceOrdersId = serviceOrders.id

    // 11. service_order_items
    const serviceOrderItems = new Collection({
      name: 'service_order_items',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'os',
          type: 'relation',
          required: true,
          collectionId: serviceOrdersId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'produto', type: 'relation', collectionId: productsId, maxSelect: 1 },
        { name: 'tipo_item', type: 'select', values: ['produto', 'servico'], maxSelect: 1 },
        { name: 'nome_item', type: 'text' },
        { name: 'quantidade', type: 'number' },
        { name: 'preco_unitario', type: 'number' },
        { name: 'subtotal', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_so_items_os ON service_order_items (os)'],
    })
    app.save(serviceOrderItems)

    // 12. service_order_notes
    const serviceOrderNotes = new Collection({
      name: 'service_order_notes',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'os',
          type: 'relation',
          required: true,
          collectionId: serviceOrdersId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'texto', type: 'text', required: true },
        { name: 'criado_por', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_so_notes_os ON service_order_notes (os)'],
    })
    app.save(serviceOrderNotes)

    // 13. invoices
    const invoices = new Collection({
      name: 'invoices',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero', type: 'text', required: true },
        {
          name: 'cliente',
          type: 'relation',
          required: true,
          collectionId: customersId,
          maxSelect: 1,
        },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['servico', 'produto'],
          maxSelect: 1,
        },
        { name: 'data_emissao', type: 'date' },
        { name: 'data_vencimento', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Rascunho', 'Emitida', 'Paga', 'Vencida', 'Cancelada'],
          maxSelect: 1,
        },
        { name: 'valor', type: 'number' },
        { name: 'custo_total', type: 'number' },
        { name: 'margem', type: 'number' },
        {
          name: 'provedor',
          type: 'select',
          values: ['nuvem_fiscal', 'focus_nfe', 'enotas', 'manual'],
          maxSelect: 1,
        },
        { name: 'numero_provedor', type: 'text' },
        { name: 'url_provedor', type: 'text' },
        { name: 'contrato_id', type: 'relation', collectionId: contractsId, maxSelect: 1 },
        { name: 'link_os', type: 'relation', collectionId: serviceOrdersId, maxSelect: 1 },
        { name: 'link_orcamento', type: 'relation', collectionId: quotesId, maxSelect: 1 },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_invoices_numero ON invoices (numero)',
        'CREATE INDEX idx_invoices_cliente ON invoices (cliente)',
        'CREATE INDEX idx_invoices_status ON invoices (status)',
      ],
    })
    app.save(invoices)
    const invoicesId = invoices.id

    // 14. invoice_items
    const invoiceItems = new Collection({
      name: 'invoice_items',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'fatura',
          type: 'relation',
          required: true,
          collectionId: invoicesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'produto', type: 'relation', collectionId: productsId, maxSelect: 1 },
        { name: 'nome_item', type: 'text' },
        { name: 'quantidade', type: 'number' },
        { name: 'preco_unitario', type: 'number' },
        { name: 'subtotal', type: 'number' },
        { name: 'custo_unitario', type: 'number' },
        { name: 'ncm', type: 'text' },
        { name: 'cfop', type: 'text' },
        { name: 'codigo_emissao', type: 'text' },
        { name: 'aliquota_icms', type: 'number' },
        { name: 'aliquota_ipi', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_invoice_items_fatura ON invoice_items (fatura)'],
    })
    app.save(invoiceItems)

    // 15. expenses
    const expenses = new Collection({
      name: 'expenses',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'descricao', type: 'text', required: true },
        {
          name: 'categoria',
          type: 'select',
          required: true,
          values: [
            'Compras',
            'Salários',
            'Marketing',
            'Aluguel',
            'Utilidades',
            'Impostos',
            'Transporte',
            'Software',
            'Outros',
          ],
          maxSelect: 1,
        },
        { name: 'valor', type: 'number', required: true },
        { name: 'data', type: 'date' },
        { name: 'status', type: 'select', values: ['Paga', 'Pendente'], maxSelect: 1 },
        {
          name: 'forma_pagamento',
          type: 'select',
          values: ['Pix', 'Cartao', 'Boleto', 'Transferencia', 'Dinheiro'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_expenses_categoria ON expenses (categoria)',
        'CREATE INDEX idx_expenses_data ON expenses (data)',
      ],
    })
    app.save(expenses)

    // 16. fiscal_settings
    const fiscalSettings = new Collection({
      name: 'fiscal_settings',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'singleton_key', type: 'text', required: true },
        { name: 'empresa_razao_social', type: 'text' },
        { name: 'empresa_cnpj', type: 'text' },
        { name: 'empresa_ie', type: 'text' },
        { name: 'empresa_im', type: 'text' },
        {
          name: 'regime_tributario',
          type: 'select',
          values: ['Simples Nacional', 'Lucro Presumido', 'Lucro Real', 'MEI'],
          maxSelect: 1,
        },
        { name: 'aliquota_padrao_icms', type: 'number' },
        { name: 'aliquota_padrao_ipi', type: 'number' },
        {
          name: 'provedor',
          type: 'select',
          values: ['nuvem_fiscal', 'focus_nfe', 'enotas', 'nenhum'],
          maxSelect: 1,
        },
        { name: 'ambiente', type: 'select', values: ['producao', 'homologacao'], maxSelect: 1 },
        { name: 'token_nuvem_fiscal', type: 'text' },
        { name: 'client_id_focus', type: 'text' },
        { name: 'client_secret_focus', type: 'text' },
        { name: 'token_enotas', type: 'text' },
        { name: 'conectado', type: 'bool' },
        { name: 'motivo_conexao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_fiscal_singleton ON fiscal_settings (singleton_key)'],
    })
    app.save(fiscalSettings)

    // 17. company_settings
    const companySettings = new Collection({
      name: 'company_settings',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'singleton_key', type: 'text', required: true },
        { name: 'nome', type: 'text' },
        { name: 'logo', type: 'file', maxSelect: 1, maxSize: 5242880 },
        { name: 'cnpj', type: 'text' },
        { name: 'ie', type: 'text' },
        { name: 'endereco', type: 'text' },
        { name: 'email_contato', type: 'text' },
        { name: 'telefone', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_company_singleton ON company_settings (singleton_key)'],
    })
    app.save(companySettings)
  },
  (app) => {
    const names = [
      'company_settings',
      'fiscal_settings',
      'expenses',
      'invoice_items',
      'invoices',
      'service_order_notes',
      'service_order_items',
      'service_orders',
      'contracts',
      'proposals',
      'quote_items',
      'quotes',
      'stock_movements',
      'products',
      'customers',
      'product_groups',
      'user_roles',
    ]
    for (let i = 0; i < names.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(names[i])
        app.delete(col)
      } catch (_) {}
    }
  },
)
