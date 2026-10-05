migrate(
  (app) => {
    // 1. Atualizar Company Settings com dados reais da RD Engenharia e Segurança
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      cs.set('nome', 'RD ENGENHARIA E SEGURANÇA')
      cs.set('cnpj', '34.324.237/0001-40')
      cs.set('ie', '126.453.909.116')
      cs.set(
        'endereco',
        'Rua Antônio de Souza Campos, 22 - Sala 03, Vila Matilde - São Paulo/SP - CEP: 03511-010',
      )
      cs.set('email_contato', 'contato@rd-engseg.com')
      cs.set('telefone', '(11) 2638-3215')
      cs.set('slogan', 'Engenharia Elétrica, CFTV, Controle de Acesso e Segurança Eletrônica')
      cs.set('responsavel_tecnico', 'Rogério Del Frate')
      cs.set('crea_responsavel', 'CREA-SP 5069874521')
      cs.set('chave_pix', '34.324.237/0001-40 (CNPJ) / financeiro@rd-engseg.com')
      cs.set(
        'dados_bancarios',
        'Banco Santander (033) | Ag: 3412 | CC: 13004521-9 | Titular: RD Engenharia e Segurança Ltda',
      )
      cs.set(
        'texto_padrao_proposta',
        'Apresentamos a presente proposta técnica e comercial para fornecimento e implantação dos sistemas discriminados a seguir, conforme levantamento em campo e necessidades alinhadas.',
      )
      cs.set(
        'texto_padrao_garantia',
        'Garantia total de 12 (doze) meses para equipamentos e serviços prestados contra defeitos de fabricação ou vícios de instalação, contados a partir da entrega técnica da obra.',
      )
      cs.set(
        'texto_padrao_pagamento',
        'Sinal de 50% no aceite e emissão do pedido; saldo restante em 2 (duas) parcelas a 30 e 60 dias via Boleto Bancário ou PIX.',
      )
      cs.set(
        'texto_padrao_observacoes',
        'Condições gerais de fornecimento: \n1. Fornecimento de energia elétrica e ponto de água por conta do cliente.\n2. Períodos improdutivos causados por falta de liberação ou impedimento do local incorrem em diária de equipe técnica de R$ 650,00.\n3. Deslocamentos extraordinários fora da Grande SP calculados à razão de R$ 1,51/km rodado.\n4. Horário padrão de execução: segunda a sexta das 08h00 às 17h30.',
      )
      app.save(cs)
    } catch (_) {}

    // 2. Criar Templates de Capa e Documentos
    const docTemplates = app.findCollectionByNameOrId('doc_templates')

    // Modelo Capa 1: Padrão RD Azul / Engenharia
    try {
      app.findFirstRecordByData('doc_templates', 'nome', 'Capa Padrão RD Engenharia')
    } catch (_) {
      const t = new Record(docTemplates)
      t.set('nome', 'Capa Padrão RD Engenharia')
      t.set('tipo', 'Capa')
      t.set('modelo_capa', 'Classica RD Azul')
      t.set('titulo_padrao', 'PROPOSTA COMERCIAL & PROJETO TÉCNICO')
      t.set('subtitulo_padrao', 'CFTV, Controle de Acesso e Infraestrutura de Segurança')
      t.set('responsavel_nome', 'Rogério Del Frate')
      t.set('responsavel_crea', 'CREA-SP 5069874521')
      t.set('ativo_padrao', true)
      app.save(t)
    }

    // Modelo Capa 2: Moderna Minimalista
    try {
      app.findFirstRecordByData('doc_templates', 'nome', 'Capa Moderna Minimalista')
    } catch (_) {
      const t = new Record(docTemplates)
      t.set('nome', 'Capa Moderna Minimalista')
      t.set('tipo', 'Capa')
      t.set('modelo_capa', 'Moderna Minimalista')
      t.set('titulo_padrao', 'PROPOSTA TÉCNICA COMERCIAL')
      t.set('subtitulo_padrao', 'Soluções Integradas de Engenharia e Tecnologia')
      t.set('responsavel_nome', 'Rogério Del Frate')
      t.set('responsavel_crea', 'CREA-SP 5069874521')
      t.set('ativo_padrao', false)
      app.save(t)
    }

    // Template Proposta Padrão RD
    try {
      app.findFirstRecordByData('doc_templates', 'nome', 'Template Proposta RD Padrão')
    } catch (_) {
      const t = new Record(docTemplates)
      t.set('nome', 'Template Proposta RD Padrão')
      t.set('tipo', 'Proposta RD')
      t.set(
        'condicoes_garantia',
        'Garantia de 12 meses para os equipamentos e serviços executados contra qualquer falha de fabricação ou defeito de instalação.',
      )
      t.set(
        'formas_pagamento',
        'PIX chave CNPJ 34.324.237/0001-40 ou Transferência Santander. Condição: 50% de entrada e saldo em 2 parcelas a 30 e 60 dias.',
      )
      t.set(
        'observacoes_gerais',
        'A RD Engenharia assume a responsabilidade técnica e fornece ART/CREA caso solicitado. Períodos improdutivos sem aviso prévio de 24h: R$ 650,00/dia. Km excedente: R$ 1,51/km.',
      )
      t.set('ativo_padrao', true)
      app.save(t)
    }

    // 3. Centros de Custo Iniciais
    const costCenters = app.findCollectionByNameOrId('cost_centers')
    const initialCenters = [
      {
        codigo: 'CC-01',
        nome: 'Obras de CFTV e Segurança',
        tipo: 'Receita',
        orcamento_mensal: 50000,
      },
      {
        codigo: 'CC-02',
        nome: 'Contratos Mensais de Manutenção',
        tipo: 'Receita',
        orcamento_mensal: 30000,
      },
      { codigo: 'CC-03', nome: 'Operacional & Frota', tipo: 'Despesa', orcamento_mensal: 12000 },
      {
        codigo: 'CC-04',
        nome: 'Despesas Administrativas & Pessoal',
        tipo: 'Despesa',
        orcamento_mensal: 25000,
      },
    ]
    for (const c of initialCenters) {
      try {
        app.findFirstRecordByData('cost_centers', 'codigo', c.codigo)
      } catch (_) {
        const r = new Record(costCenters)
        r.set('codigo', c.codigo)
        r.set('nome', c.nome)
        r.set('tipo', c.tipo)
        r.set('orcamento_mensal', c.orcamento_mensal)
        r.set('status', 'Ativo')
        app.save(r)
      }
    }

    // 4. Veículos Iniciais de Frota
    const vehicles = app.findCollectionByNameOrId('vehicles')
    const initialVehicles = [
      {
        placa: 'RDE-2022',
        marca_modelo: 'Fiat Strada Endurance 1.4',
        tipo: 'Utilitário',
        ano: 2022,
        km_atual: 45200,
        combustivel_padrao: 'Flex',
        status: 'Disponível',
      },
      {
        placa: 'RDS-1010',
        marca_modelo: 'Honda CG 160 Cargo',
        tipo: 'Moto',
        ano: 2023,
        km_atual: 18400,
        combustivel_padrao: 'Flex',
        status: 'Disponível',
      },
      {
        placa: 'RDV-8890',
        marca_modelo: 'Renault Master Furgão L2H2',
        tipo: 'Van',
        ano: 2021,
        km_atual: 72100,
        combustivel_padrao: 'Diesel',
        status: 'Disponível',
      },
    ]
    for (const v of initialVehicles) {
      try {
        app.findFirstRecordByData('vehicles', 'placa', v.placa)
      } catch (_) {
        const r = new Record(vehicles)
        r.set('placa', v.placa)
        r.set('marca_modelo', v.marca_modelo)
        r.set('tipo', v.tipo)
        r.set('ano', v.ano)
        r.set('km_atual', v.km_atual)
        r.set('combustivel_padrao', v.combustivel_padrao)
        r.set('status', v.status)
        app.save(r)
      }
    }

    // 5. Fornecedores Iniciais
    const suppliers = app.findCollectionByNameOrId('suppliers')
    const initialSuppliers = [
      {
        nome_razao: 'Intelbras S/A Indústria de Telecomunicação',
        nome_fantasia: 'Intelbras',
        tipo: 'PJ',
        categoria: 'Produtos',
        documento: '82.901.000/0001-27',
        cidade: 'São José',
        uf: 'SC',
        contato_nome: 'Atendimento Corporativo',
      },
      {
        nome_razao: 'Condutti Cabos Especiais Ltda',
        nome_fantasia: 'Condutti Cabos',
        tipo: 'PJ',
        categoria: 'Produtos',
        documento: '02.433.111/0001-50',
        cidade: 'São Paulo',
        uf: 'SP',
        contato_nome: 'Marcos Vendas',
      },
      {
        nome_razao: 'Eletrocalhas e Perfilados São Paulo',
        nome_fantasia: 'Eletro Tubular',
        tipo: 'PJ',
        categoria: 'Ambos',
        documento: '14.888.777/0001-12',
        cidade: 'Guarulhos',
        uf: 'SP',
        contato_nome: 'Eduardo',
      },
    ]
    for (const s of initialSuppliers) {
      try {
        app.findFirstRecordByData('suppliers', 'nome_razao', s.nome_razao)
      } catch (_) {
        const r = new Record(suppliers)
        r.set('nome_razao', s.nome_razao)
        r.set('nome_fantasia', s.nome_fantasia)
        r.set('tipo', s.tipo)
        r.set('categoria', s.categoria)
        r.set('documento', s.documento)
        r.set('cidade', s.cidade)
        r.set('uf', s.uf)
        r.set('contato_nome', s.contato_nome)
        r.set('status', 'Ativo')
        app.save(r)
      }
    }

    // 6. Subgrupos Iniciais
    const productSubgroups = app.findCollectionByNameOrId('product_subgroups')
    const initialSubgroups = [
      {
        nome: 'Câmeras IP e Analógicas',
        cor: '#0284c7',
        descricao: 'Equipamentos de captura e imagem',
      },
      {
        nome: 'Gravadores e NVR/DVR',
        cor: '#0ea5e9',
        descricao: 'Gravadores digitais stand-alone',
      },
      {
        nome: 'Infraestrutura Tubular e Conexões',
        cor: '#f59e0b',
        descricao: 'Eletrodutos, caixas de passagem e abraçadeiras',
      },
      {
        nome: 'Fontes e Nobreaks',
        cor: '#10b981',
        descricao: 'Alimentação elétrica e redundância',
      },
      {
        nome: 'Cabeamento e Conectores',
        cor: '#6366f1',
        descricao: 'Cabos coaxiais, par trançado UTP e conectores BNC',
      },
    ]
    for (const sg of initialSubgroups) {
      try {
        app.findFirstRecordByData('product_subgroups', 'nome', sg.nome)
      } catch (_) {
        const r = new Record(productSubgroups)
        r.set('nome', sg.nome)
        r.set('cor', sg.cor)
        r.set('descricao', sg.descricao)
        app.save(r)
      }
    }

    // 7. Tabelas de Preço Iniciais
    const priceTables = app.findCollectionByNameOrId('price_tables')
    const initialTables = [
      {
        nome: 'Tabela Padrão (Consumidor)',
        tipo_ajuste: 'Fixo',
        percentual_ajuste: 0,
        padrao: true,
      },
      {
        nome: 'Tabela Condomínios Parceiros (5% desc)',
        tipo_ajuste: 'Desconto',
        percentual_ajuste: 5,
        padrao: false,
      },
      {
        nome: 'Tabela Corporativa / Grandes Contratos (10% desc)',
        tipo_ajuste: 'Desconto',
        percentual_ajuste: 10,
        padrao: false,
      },
      {
        nome: 'Tabela Emergencial / Finais de Semana (+20%)',
        tipo_ajuste: 'Acrescimo',
        percentual_ajuste: 20,
        padrao: false,
      },
    ]
    for (const pt of initialTables) {
      try {
        app.findFirstRecordByData('price_tables', 'nome', pt.nome)
      } catch (_) {
        const r = new Record(priceTables)
        r.set('nome', pt.nome)
        r.set('tipo_ajuste', pt.tipo_ajuste)
        r.set('percentual_ajuste', pt.percentual_ajuste)
        r.set('padrao', pt.padrao)
        r.set('status', 'Ativa')
        app.save(r)
      }
    }

    // 8. Funcionários Iniciais com Cursos (Item 20)
    const employees = app.findCollectionByNameOrId('employees')
    const employeeCourses = app.findCollectionByNameOrId('employee_courses')
    try {
      let emp1 = null
      try {
        emp1 = app.findFirstRecordByData('employees', 'nome', 'Carlos Eduardo da Silva')
      } catch (_) {
        emp1 = new Record(employees)
        emp1.set('nome', 'Carlos Eduardo da Silva')
        emp1.set('cargo', 'Técnico Líder de Segurança Eletrônica')
        emp1.set('cpf', '321.654.987-10')
        emp1.set('telefone', '(11) 98765-1122')
        emp1.set('tipo_contrato', 'CLT')
        emp1.set('salario_base', 3800)
        emp1.set('jornada_semanal', 44)
        emp1.set('horario_trabalho', '08:00 às 17:48 (Seg a Sex)')
        emp1.set('banco_horas_saldo', 8.5)
        emp1.set('folgas_trabalhadas', 1)
        emp1.set('status', 'Ativo')
        app.save(emp1)

        // Adicionar Cursos com data de validade (NR-10, NR-35)
        const c1 = new Record(employeeCourses)
        c1.set('funcionario', emp1.id)
        c1.set('nome_curso', 'NR-10 Segurança em Instalações Elétricas')
        c1.set('instituicao', 'SENAI')
        c1.set('data_conclusao', '2024-03-10')
        c1.set('data_validade', '2026-03-10')
        c1.set('carga_horaria', 40)
        c1.set('status', 'Válido')
        app.save(c1)

        const c2 = new Record(employeeCourses)
        c2.set('funcionario', emp1.id)
        c2.set('nome_curso', 'NR-35 Trabalho em Altura')
        c2.set('instituicao', 'SENAI')
        c2.set('data_conclusao', '2024-04-15')
        c2.set('data_validade', '2026-04-15')
        c2.set('carga_horaria', 16)
        c2.set('status', 'Válido')
        app.save(c2)
      }
    } catch (_) {}

    // 9. Atualizar cliente Condomínio Brás com contato_nome e código IBGE
    try {
      const cond = app.findFirstRecordByData('customers', 'documento', '07.267.617/0001-17')
      cond.set('contato_nome', 'Síndico Sr. Marcelo / Zelador João')
      cond.set('codigo_municipio_ibge', '3550308') // São Paulo - SP
      app.save(cond)
    } catch (_) {}
  },
  (app) => {},
)
