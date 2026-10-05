migrate(
  (app) => {
    // 1. suppliers (Fornecedores de produtos e serviços - Item 15)
    const suppliers = new Collection({
      name: 'suppliers',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome_razao', type: 'text', required: true },
        { name: 'nome_fantasia', type: 'text' },
        { name: 'tipo', type: 'select', values: ['PJ', 'PF'], maxSelect: 1 },
        {
          name: 'categoria',
          type: 'select',
          values: ['Produtos', 'Serviços', 'Ambos'],
          maxSelect: 1,
        },
        { name: 'documento', type: 'text' },
        { name: 'inscricao_estadual', type: 'text' },
        { name: 'email', type: 'text' },
        { name: 'telefone', type: 'text' },
        { name: 'contato_nome', type: 'text' },
        { name: 'cidade', type: 'text' },
        { name: 'uf', type: 'text' },
        { name: 'cep', type: 'text' },
        { name: 'logradouro', type: 'text' },
        { name: 'numero', type: 'text' },
        { name: 'bairro', type: 'text' },
        { name: 'observacoes', type: 'text' },
        { name: 'status', type: 'select', values: ['Ativo', 'Inativo'], maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_suppliers_doc ON suppliers (documento)',
        'CREATE INDEX idx_suppliers_nome ON suppliers (nome_razao)',
      ],
    })
    app.save(suppliers)

    // 2. product_subgroups (Subgrupos de produtos configuráveis - Item 13)
    const productGroups = app.findCollectionByNameOrId('product_groups')
    const productSubgroups = new Collection({
      name: 'product_subgroups',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'grupo', type: 'relation', collectionId: productGroups.id, maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        { name: 'cor', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_subgroups_nome ON product_subgroups (nome)',
        'CREATE INDEX idx_subgroups_grupo ON product_subgroups (grupo)',
      ],
    })
    app.save(productSubgroups)

    // 3. cost_centers (Centros de custo para receitas e despesas - Item 11)
    const costCenters = new Collection({
      name: 'cost_centers',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'codigo', type: 'text', required: true },
        { name: 'nome', type: 'text', required: true },
        { name: 'tipo', type: 'select', values: ['Receita', 'Despesa', 'Misto'], maxSelect: 1 },
        { name: 'descricao', type: 'text' },
        { name: 'orcamento_mensal', type: 'number' },
        { name: 'status', type: 'select', values: ['Ativo', 'Inativo'], maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_cost_centers_cod ON cost_centers (codigo)',
        'CREATE INDEX idx_cost_centers_nome ON cost_centers (nome)',
      ],
    })
    app.save(costCenters)

    // 4. price_tables (Tabelas de preço - Item 22)
    const priceTables = new Collection({
      name: 'price_tables',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'descricao', type: 'text' },
        {
          name: 'tipo_ajuste',
          type: 'select',
          values: ['Acrescimo', 'Desconto', 'Fixo'],
          maxSelect: 1,
        },
        { name: 'percentual_ajuste', type: 'number' },
        { name: 'padrao', type: 'bool' },
        { name: 'itens_custom', type: 'json' }, // { [productId]: customPrice }
        { name: 'status', type: 'select', values: ['Ativa', 'Inativa'], maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_price_tables_nome ON price_tables (nome)'],
    })
    app.save(priceTables)

    // 5. vehicles (Controle de Frota: Veículos - Item 19)
    const vehicles = new Collection({
      name: 'vehicles',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'placa', type: 'text', required: true },
        { name: 'marca_modelo', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          values: ['Moto', 'Carro', 'Utilitário', 'Van', 'Caminhão', 'Outro'],
          maxSelect: 1,
        },
        { name: 'ano', type: 'number' },
        {
          name: 'combustivel_padrao',
          type: 'select',
          values: ['Gasolina', 'Etanol', 'Diesel', 'Flex', 'Elétrico', 'GNV'],
          maxSelect: 1,
        },
        { name: 'km_atual', type: 'number' },
        {
          name: 'status',
          type: 'select',
          values: ['Disponível', 'Em Uso', 'Em Manutenção', 'Inativo'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_vehicles_placa ON vehicles (placa)'],
    })
    app.save(vehicles)

    // 6. vehicle_expenses (Gastos com combustível, manutenção, sinistros de frota - Item 19)
    const vehicleExpenses = new Collection({
      name: 'vehicle_expenses',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'veiculo',
          type: 'relation',
          required: true,
          collectionId: vehicles.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'tipo',
          type: 'select',
          values: [
            'Combustível',
            'Manutenção Preventiva',
            'Manutenção Corretiva',
            'Sinistro / Acidente',
            'Pedágio',
            'IPVA / Seguro / Taxas',
            'Outro',
          ],
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'km_registro', type: 'number' },
        { name: 'litros', type: 'number' },
        { name: 'descricao', type: 'text', required: true },
        { name: 'fornecedor', type: 'text' },
        { name: 'motorista_responsavel', type: 'text' },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_veh_exp_veic ON vehicle_expenses (veiculo)',
        'CREATE INDEX idx_veh_exp_data ON vehicle_expenses (data)',
        'CREATE INDEX idx_veh_exp_tipo ON vehicle_expenses (tipo)',
      ],
    })
    app.save(vehicleExpenses)

    // 7. employees (Cadastro de funcionários - Item 20)
    const employees = new Collection({
      name: 'employees',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'cargo', type: 'text', required: true },
        { name: 'cpf', type: 'text' },
        { name: 'rg', type: 'text' },
        { name: 'email', type: 'text' },
        { name: 'telefone', type: 'text' },
        {
          name: 'tipo_contrato',
          type: 'select',
          values: ['CLT', 'PJ', 'Estágio', 'Terceirizado'],
          maxSelect: 1,
        },
        { name: 'salario_base', type: 'number' },
        { name: 'jornada_semanal', type: 'number' }, // ex: 44 horas
        { name: 'horario_trabalho', type: 'text' }, // ex: 08:00 às 17:48 seg a sex
        { name: 'banco_horas_saldo', type: 'number' }, // horas extras acumuladas
        { name: 'folgas_trabalhadas', type: 'number' }, // contagem de dias/folgas trabalhadas
        { name: 'data_admissao', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Ativo', 'Férias', 'Afastado', 'Desligado'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_employees_nome ON employees (nome)',
        'CREATE INDEX idx_employees_cpf ON employees (cpf)',
      ],
    })
    app.save(employees)

    // 8. employee_courses (Cursos, certificações e treinamentos com validade - Item 20)
    const employeeCourses = new Collection({
      name: 'employee_courses',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'funcionario',
          type: 'relation',
          required: true,
          collectionId: employees.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'nome_curso', type: 'text', required: true },
        { name: 'instituicao', type: 'text' },
        { name: 'data_conclusao', type: 'date', required: true },
        { name: 'data_validade', type: 'date' },
        { name: 'carga_horaria', type: 'number' },
        { name: 'numero_certificado', type: 'text' },
        {
          name: 'status',
          type: 'select',
          values: ['Válido', 'Vencido', 'Reciclagem Pendente'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_emp_courses_func ON employee_courses (funcionario)',
        'CREATE INDEX idx_emp_courses_val ON employee_courses (data_validade)',
      ],
    })
    app.save(employeeCourses)

    // 9. serial_numbers (Número de série, instalação e controle de garantia - Item 17)
    const products = app.findCollectionByNameOrId('products')
    const customers = app.findCollectionByNameOrId('customers')
    const serviceOrders = app.findCollectionByNameOrId('service_orders')

    const serialNumbers = new Collection({
      name: 'serial_numbers',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'numero_serie', type: 'text', required: true },
        {
          name: 'produto',
          type: 'relation',
          required: true,
          collectionId: products.id,
          maxSelect: 1,
        },
        { name: 'cliente', type: 'relation', collectionId: customers.id, maxSelect: 1 },
        { name: 'ordem_servico', type: 'relation', collectionId: serviceOrders.id, maxSelect: 1 },
        { name: 'local_instalacao', type: 'text' }, // ex: Entrada Principal / Guarita / Rack Central
        { name: 'data_instalacao', type: 'date' },
        { name: 'garantia_meses', type: 'number' },
        { name: 'data_fim_garantia', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: [
            'Estoque',
            'Instalado',
            'Em Garantia',
            'Garantia Expirada',
            'Em Manutenção',
            'Descartado',
          ],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_serial_num ON serial_numbers (numero_serie)',
        'CREATE INDEX idx_serial_prod ON serial_numbers (produto)',
        'CREATE INDEX idx_serial_cli ON serial_numbers (cliente)',
      ],
    })
    app.save(serialNumbers)

    // 10. inbound_invoices (Notas de compra / XML importado e emitidas contra a empresa - Items 9 & 10)
    const inboundInvoices = new Collection({
      name: 'inbound_invoices',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'chave_acesso', type: 'text', required: true },
        { name: 'numero_nota', type: 'text', required: true },
        { name: 'serie', type: 'text' },
        { name: 'emitente_nome', type: 'text', required: true },
        { name: 'emitente_cnpj', type: 'text', required: true },
        { name: 'destinatario_cnpj', type: 'text' },
        { name: 'data_emissao', type: 'date' },
        { name: 'data_entrada', type: 'date' },
        { name: 'valor_total', type: 'number', required: true },
        { name: 'valor_produtos', type: 'number' },
        {
          name: 'status',
          type: 'select',
          values: [
            'Importada',
            'Manifestada',
            'Processada com Estoque',
            'Processada sem Estoque',
            'Cancelada',
          ],
          maxSelect: 1,
        },
        {
          name: 'origem',
          type: 'select',
          values: ['Upload XML Manual', 'DF-e Automático Contra Empresa', 'Digitação Manual'],
          maxSelect: 1,
        },
        { name: 'xml_raw', type: 'text' },
        { name: 'itens_json', type: 'json' },
        { name: 'nao_movimentar_estoque', type: 'bool' }, // Item 16
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_inbound_chave ON inbound_invoices (chave_acesso)',
        'CREATE INDEX idx_inbound_emit_cnpj ON inbound_invoices (emitente_cnpj)',
      ],
    })
    app.save(inboundInvoices)

    // 11. doc_templates (Modelos de capa e textos prévios para Propostas e Contratos - Items 1 & 2)
    const docTemplates = new Collection({
      name: 'doc_templates',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          values: [
            'Capa',
            'Proposta RD',
            'Contrato',
            'Garantia',
            'Pagamento',
            'Observações Padrão',
          ],
          maxSelect: 1,
        },
        {
          name: 'modelo_capa',
          type: 'select',
          values: [
            'Classica RD Azul',
            'Moderna Minimalista',
            'Corporativa Escura',
            'Clean Simples',
          ],
          maxSelect: 1,
        },
        { name: 'titulo_padrao', type: 'text' },
        { name: 'subtitulo_padrao', type: 'text' },
        { name: 'conteudo_texto', type: 'text' },
        { name: 'condicoes_garantia', type: 'text' },
        { name: 'formas_pagamento', type: 'text' },
        { name: 'observacoes_gerais', type: 'text' },
        { name: 'responsavel_nome', type: 'text' },
        { name: 'responsavel_crea', type: 'text' },
        { name: 'ativo_padrao', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_doc_templates_tipo ON doc_templates (tipo)'],
    })
    app.save(docTemplates)

    // 12. Adicionar novos campos às coleções existentes com col.fields.add()
    // 12.1 customers: contato_nome (Item 3), codigo_municipio_ibge (Item 5)
    const colCust = app.findCollectionByNameOrId('customers')
    if (!colCust.fields.getByName('contato_nome')) {
      colCust.fields.add(new TextField({ name: 'contato_nome' }))
    }
    if (!colCust.fields.getByName('codigo_municipio_ibge')) {
      colCust.fields.add(new TextField({ name: 'codigo_municipio_ibge' }))
    }
    app.save(colCust)

    // 12.2 products: markup, custo_base, fabricante, fornecedor, ultimo_preco_pago, foto_url, subgrupos, grupos_adicionais, desconto_maximo, tabela_preco
    const colProd = app.findCollectionByNameOrId('products')
    if (!colProd.fields.getByName('markup')) {
      colProd.fields.add(new NumberField({ name: 'markup' }))
    }
    if (!colProd.fields.getByName('fabricante')) {
      colProd.fields.add(new TextField({ name: 'fabricante' }))
    }
    if (!colProd.fields.getByName('fornecedor_padrao')) {
      colProd.fields.add(new TextField({ name: 'fornecedor_padrao' }))
    }
    if (!colProd.fields.getByName('ultimo_preco_pago')) {
      colProd.fields.add(new NumberField({ name: 'ultimo_preco_pago' }))
    }
    if (!colProd.fields.getByName('foto_url')) {
      colProd.fields.add(new TextField({ name: 'foto_url' }))
    }
    if (!colProd.fields.getByName('subgrupo')) {
      colProd.fields.add(new TextField({ name: 'subgrupo' }))
    }
    if (!colProd.fields.getByName('grupos_secundarios')) {
      colProd.fields.add(new JSONField({ name: 'grupos_secundarios' })) // múltiplos grupos (Item 14)
    }
    if (!colProd.fields.getByName('desconto_maximo')) {
      colProd.fields.add(new NumberField({ name: 'desconto_maximo' }))
    }
    if (!colProd.fields.getByName('unidade_comercial')) {
      colProd.fields.add(new TextField({ name: 'unidade_comercial' })) // ex: /Pç, /m, /br, /CX, /UN
    }
    app.save(colProd)

    // 12.3 service_orders: hora_inicio, hora_fim, foto_url, pausas_json, veiculo_utilizado, numero_serie_instalado
    const colSO = app.findCollectionByNameOrId('service_orders')
    if (!colSO.fields.getByName('hora_inicio')) {
      colSO.fields.add(new TextField({ name: 'hora_inicio' }))
    }
    if (!colSO.fields.getByName('hora_fim')) {
      colSO.fields.add(new TextField({ name: 'hora_fim' }))
    }
    if (!colSO.fields.getByName('foto_url')) {
      colSO.fields.add(new TextField({ name: 'foto_url' }))
    }
    if (!colSO.fields.getByName('pausas_json')) {
      colSO.fields.add(new JSONField({ name: 'pausas_json' })) // registros de pausas (início, fim, motivo)
    }
    if (!colSO.fields.getByName('veiculo_utilizado')) {
      colSO.fields.add(new TextField({ name: 'veiculo_utilizado' }))
    }
    if (!colSO.fields.getByName('numero_serie_instalado')) {
      colSO.fields.add(new TextField({ name: 'numero_serie_instalado' }))
    }
    app.save(colSO)

    // 12.4 contracts: modalidade (venda | locacao), meses_locacao, taxa_implantacao, indice_reajuste, periodo_reajuste, centro_custo
    const colContracts = app.findCollectionByNameOrId('contracts')
    if (!colContracts.fields.getByName('modalidade')) {
      colContracts.fields.add(
        new SelectField({ name: 'modalidade', values: ['Venda', 'Locação'], maxSelect: 1 }),
      )
    }
    if (!colContracts.fields.getByName('meses_locacao')) {
      colContracts.fields.add(new NumberField({ name: 'meses_locacao' })) // 12, 24, 36, 48, 60
    }
    if (!colContracts.fields.getByName('taxa_implantacao')) {
      colContracts.fields.add(new NumberField({ name: 'taxa_implantacao' }))
    }
    if (!colContracts.fields.getByName('indice_reajuste')) {
      colContracts.fields.add(
        new SelectField({
          name: 'indice_reajuste',
          values: ['IPCA', 'IGP-M', 'INPC', 'Fixo', 'Outro'],
          maxSelect: 1,
        }),
      )
    }
    if (!colContracts.fields.getByName('periodo_reajuste')) {
      colContracts.fields.add(
        new SelectField({
          name: 'periodo_reajuste',
          values: ['Anual', 'Semestral', 'Bienal', 'Nenhum'],
          maxSelect: 1,
        }),
      )
    }
    if (!colContracts.fields.getByName('centro_custo')) {
      colContracts.fields.add(new TextField({ name: 'centro_custo' }))
    }
    app.save(colContracts)

    // 12.5 proposals: modalidade (venda | locacao), meses_locacao, taxa_implantacao, indice_reajuste, modelo_capa, condicoes_pagamento_texto, condicoes_garantia_texto, descritivo_ambientes_texto
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('modalidade')) {
      colProposals.fields.add(
        new SelectField({ name: 'modalidade', values: ['Venda', 'Locação'], maxSelect: 1 }),
      )
    }
    if (!colProposals.fields.getByName('meses_locacao')) {
      colProposals.fields.add(new NumberField({ name: 'meses_locacao' }))
    }
    if (!colProposals.fields.getByName('taxa_implantacao')) {
      colProposals.fields.add(new NumberField({ name: 'taxa_implantacao' }))
    }
    if (!colProposals.fields.getByName('indice_reajuste')) {
      colProposals.fields.add(new TextField({ name: 'indice_reajuste' }))
    }
    if (!colProposals.fields.getByName('modelo_capa')) {
      colProposals.fields.add(new TextField({ name: 'modelo_capa' }))
    }
    if (!colProposals.fields.getByName('condicoes_pagamento_texto')) {
      colProposals.fields.add(new TextField({ name: 'condicoes_pagamento_texto' }))
    }
    if (!colProposals.fields.getByName('condicoes_garantia_texto')) {
      colProposals.fields.add(new TextField({ name: 'condicoes_garantia_texto' }))
    }
    if (!colProposals.fields.getByName('observacoes_padrao_texto')) {
      colProposals.fields.add(new TextField({ name: 'observacoes_padrao_texto' }))
    }
    app.save(colProposals)

    // 12.6 quotes: modalidade (venda | locacao), meses_locacao, taxa_implantacao, desconto_geral
    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (!colQuotes.fields.getByName('modalidade')) {
      colQuotes.fields.add(
        new SelectField({ name: 'modalidade', values: ['Venda', 'Locação'], maxSelect: 1 }),
      )
    }
    if (!colQuotes.fields.getByName('meses_locacao')) {
      colQuotes.fields.add(new NumberField({ name: 'meses_locacao' }))
    }
    if (!colQuotes.fields.getByName('taxa_implantacao')) {
      colQuotes.fields.add(new NumberField({ name: 'taxa_implantacao' }))
    }
    if (!colQuotes.fields.getByName('desconto_geral')) {
      colQuotes.fields.add(new NumberField({ name: 'desconto_geral' }))
    }
    app.save(colQuotes)

    // 12.7 fiscal_settings & company_settings: Simples Nacional anexo e faixa, CREA e dados RD
    const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
    if (!colFiscal.fields.getByName('simples_anexo')) {
      colFiscal.fields.add(
        new SelectField({
          name: 'simples_anexo',
          values: [
            'Anexo I (Comércio)',
            'Anexo II (Indústria)',
            'Anexo III (Serviços)',
            'Anexo IV (Construção/Vigilância)',
            'Anexo V (Tecnologia/Engenharia)',
          ],
          maxSelect: 1,
        }),
      )
    }
    if (!colFiscal.fields.getByName('simples_aliquota_efetiva')) {
      colFiscal.fields.add(new NumberField({ name: 'simples_aliquota_efetiva' }))
    }
    if (!colFiscal.fields.getByName('simples_faixa_rbt12')) {
      colFiscal.fields.add(new NumberField({ name: 'simples_faixa_rbt12' }))
    }
    app.save(colFiscal)

    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (!colCompany.fields.getByName('slogan')) {
      colCompany.fields.add(new TextField({ name: 'slogan' }))
    }
    if (!colCompany.fields.getByName('responsavel_tecnico')) {
      colCompany.fields.add(new TextField({ name: 'responsavel_tecnico' }))
    }
    if (!colCompany.fields.getByName('crea_responsavel')) {
      colCompany.fields.add(new TextField({ name: 'crea_responsavel' }))
    }
    if (!colCompany.fields.getByName('chave_pix')) {
      colCompany.fields.add(new TextField({ name: 'chave_pix' }))
    }
    if (!colCompany.fields.getByName('dados_bancarios')) {
      colCompany.fields.add(new TextField({ name: 'dados_bancarios' }))
    }
    if (!colCompany.fields.getByName('texto_padrao_proposta')) {
      colCompany.fields.add(new TextField({ name: 'texto_padrao_proposta' }))
    }
    if (!colCompany.fields.getByName('texto_padrao_garantia')) {
      colCompany.fields.add(new TextField({ name: 'texto_padrao_garantia' }))
    }
    if (!colCompany.fields.getByName('texto_padrao_pagamento')) {
      colCompany.fields.add(new TextField({ name: 'texto_padrao_pagamento' }))
    }
    if (!colCompany.fields.getByName('texto_padrao_observacoes')) {
      colCompany.fields.add(new TextField({ name: 'texto_padrao_observacoes' }))
    }
    app.save(colCompany)

    // 12.8 expenses: centro_custo (Item 11)
    const colExp = app.findCollectionByNameOrId('expenses')
    if (!colExp.fields.getByName('centro_custo')) {
      colExp.fields.add(new TextField({ name: 'centro_custo' }))
    }
    app.save(colExp)
  },
  (app) => {
    // down: delete collections created in 0003
    const names = [
      'doc_templates',
      'inbound_invoices',
      'serial_numbers',
      'employee_courses',
      'employees',
      'vehicle_expenses',
      'vehicles',
      'price_tables',
      'cost_centers',
      'product_subgroups',
      'suppliers',
    ]
    for (let i = 0; i < names.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(names[i])
        app.delete(col)
      } catch (_) {}
    }
  },
)
