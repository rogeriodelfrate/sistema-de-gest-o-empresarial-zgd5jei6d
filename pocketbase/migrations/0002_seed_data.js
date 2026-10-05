migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    const userRoles = app.findCollectionByNameOrId('user_roles')
    const productGroups = app.findCollectionByNameOrId('product_groups')
    const products = app.findCollectionByNameOrId('products')
    const customers = app.findCollectionByNameOrId('customers')
    const quotes = app.findCollectionByNameOrId('quotes')
    const quoteItems = app.findCollectionByNameOrId('quote_items')
    const contracts = app.findCollectionByNameOrId('contracts')
    const expenses = app.findCollectionByNameOrId('expenses')
    const fiscalSettings = app.findCollectionByNameOrId('fiscal_settings')
    const companySettings = app.findCollectionByNameOrId('company_settings')

    // 1. Admin user
    let adminUserId = ''
    try {
      const existing = app.findAuthRecordByEmail('_pb_users_auth_', 'rogeriodelfrate@gmail.com')
      adminUserId = existing.id
    } catch (_) {
      const adminUser = new Record(users)
      adminUser.setEmail('rogeriodelfrate@gmail.com')
      adminUser.setPassword('Skip@Pass')
      adminUser.setVerified(true)
      adminUser.set('name', 'Rogério Del Frate')
      app.save(adminUser)
      adminUserId = adminUser.id
    }

    // 1.1 User role for admin
    try {
      app.findFirstRecordByData('user_roles', 'user', adminUserId)
    } catch (_) {
      const roleRec = new Record(userRoles)
      roleRec.set('user', adminUserId)
      roleRec.set('role', 'Admin')
      app.save(roleRec)
    }

    // 2. Product Groups (Painéis, Sistemas de Refrigeração, Serviços de Instalação)
    let grpPaineisId = ''
    let grpRefrigId = ''
    let grpInstalId = ''

    try {
      const r = app.findFirstRecordByData('product_groups', 'nome', 'Painéis Elétricos')
      grpPaineisId = r.id
    } catch (_) {
      const r = new Record(productGroups)
      r.set('nome', 'Painéis Elétricos')
      r.set('cor', '#0F766E')
      app.save(r)
      grpPaineisId = r.id
    }

    try {
      const r = app.findFirstRecordByData('product_groups', 'nome', 'Sistemas de Refrigeração')
      grpRefrigId = r.id
    } catch (_) {
      const r = new Record(productGroups)
      r.set('nome', 'Sistemas de Refrigeração')
      r.set('cor', '#3B82F6')
      app.save(r)
      grpRefrigId = r.id
    }

    try {
      const r = app.findFirstRecordByData('product_groups', 'nome', 'Serviços de Instalação')
      grpInstalId = r.id
    } catch (_) {
      const r = new Record(productGroups)
      r.set('nome', 'Serviços de Instalação')
      r.set('cor', '#F59E0B')
      app.save(r)
      grpInstalId = r.id
    }

    // 3. Products / Services (4 items: 2 products, 2 services)
    let prodQuadroId = ''
    let prodChillerId = ''
    let servMontagemId = ''
    let servManutencaoId = ''

    try {
      const r = app.findFirstRecordByData('products', 'codigo', 'PRO-0001')
      prodQuadroId = r.id
    } catch (_) {
      const r = new Record(products)
      r.set('codigo', 'PRO-0001')
      r.set('nome', 'Quadro de Distribuição 380V Trifásico')
      r.set('tipo', 'Produto')
      r.set('grupo', grpPaineisId)
      r.set('descricao', 'Painel metálico IP65 com barramento de cobre e disjuntores caixa moldada')
      r.set('unidade_medida', 'UN')
      r.set('preco_venda', 4850.0)
      r.set('custo_unitario', 2950.0)
      r.set('estoque_minimo', 2)
      r.set('status', 'Ativo')
      r.set('ncm', '85371090')
      r.set('cfop', '5.102')
      r.set('codigo_emissao', '2100')
      r.set('aliquota_icms', 18.0)
      r.set('aliquota_ipi', 5.0)
      app.save(r)
      prodQuadroId = r.id
    }

    try {
      const r = app.findFirstRecordByData('products', 'codigo', 'PRO-0002')
      prodChillerId = r.id
    } catch (_) {
      const r = new Record(products)
      r.set('codigo', 'PRO-0002')
      r.set('nome', 'Compressor Scroll Refrigeração 5HP')
      r.set('tipo', 'Produto')
      r.set('grupo', grpRefrigId)
      r.set('descricao', 'Compressor hermético para gás R-410A de alto rendimento')
      r.set('unidade_medida', 'UN')
      r.set('preco_venda', 6200.0)
      r.set('custo_unitario', 3900.0)
      r.set('estoque_minimo', 1)
      r.set('status', 'Ativo')
      r.set('ncm', '84143091')
      r.set('cfop', '5.102')
      r.set('codigo_emissao', '2100')
      r.set('aliquota_icms', 12.0)
      r.set('aliquota_ipi', 0.0)
      app.save(r)
      prodChillerId = r.id
    }

    try {
      const r = app.findFirstRecordByData('products', 'codigo', 'SVC-0001')
      servMontagemId = r.id
    } catch (_) {
      const r = new Record(products)
      r.set('codigo', 'SVC-0001')
      r.set('nome', 'Serviço de Montagem e Teste de Quadro')
      r.set('tipo', 'Serviço')
      r.set('grupo', grpInstalId)
      r.set(
        'descricao',
        'Mão de obra técnica especializada em montagem de barramento e testes a frio',
      )
      r.set('unidade_medida', 'H')
      r.set('preco_venda', 180.0)
      r.set('custo_unitario', 75.0)
      r.set('estoque_minimo', 0)
      r.set('status', 'Ativo')
      r.set('ncm', '')
      r.set('cfop', '5.933')
      r.set('codigo_emissao', '14.01')
      r.set('aliquota_icms', 0.0)
      r.set('aliquota_ipi', 0.0)
      app.save(r)
      servMontagemId = r.id
    }

    try {
      const r = app.findFirstRecordByData('products', 'codigo', 'SVC-0002')
      servManutencaoId = r.id
    } catch (_) {
      const r = new Record(products)
      r.set('codigo', 'SVC-0002')
      r.set('nome', 'Manutenção Preventiva Mensal Climatização')
      r.set('tipo', 'Serviço')
      r.set('grupo', grpInstalId)
      r.set(
        'descricao',
        'Inspeção mensal de pressores, carga de gás, reaperto elétrico e higienização',
      )
      r.set('unidade_medida', 'MÊS')
      r.set('preco_venda', 1250.0)
      r.set('custo_unitario', 450.0)
      r.set('estoque_minimo', 0)
      r.set('status', 'Ativo')
      r.set('ncm', '')
      r.set('cfop', '5.933')
      r.set('codigo_emissao', '14.02')
      r.set('aliquota_icms', 0.0)
      r.set('aliquota_ipi', 0.0)
      app.save(r)
      servManutencaoId = r.id
    }

    // 4. Customers (1 PJ, 1 PF)
    let custPjId = ''
    let custPfId = ''

    try {
      const r = app.findFirstRecordByData('customers', 'documento', '12.345.678/0001-90')
      custPjId = r.id
    } catch (_) {
      const r = new Record(customers)
      r.set('nome_razao', 'TecnoLog Indústria e Comércio Ltda')
      r.set('nome_fantasia', 'TecnoLog Industrial')
      r.set('tipo', 'PJ')
      r.set('documento', '12.345.678/0001-90')
      r.set('inscricao_estadual', '123.456.789.110')
      r.set('inscricao_municipal', '987654')
      r.set('email', 'financeiro@tecnolog.com.br')
      r.set('telefone', '(11) 3456-7890')
      r.set('telefone_secundario', '(11) 98765-4321')
      r.set('website', 'https://tecnolog.com.br')
      r.set('cep', '04571-010')
      r.set('logradouro', 'Avenida Engenheiro Luís Carlos Berrini')
      r.set('numero', '1500')
      r.set('complemento', 'Andar 8')
      r.set('bairro', 'Brooklin')
      r.set('cidade', 'São Paulo')
      r.set('uf', 'SP')
      r.set('pais', 'Brasil')
      r.set('nota_email', 'nfe@tecnolog.com.br')
      r.set('sem_ie', false)
      r.set('status', 'Ativo')
      app.save(r)
      custPjId = r.id
    }

    try {
      const r = app.findFirstRecordByData('customers', 'documento', '234.567.890-12')
      custPfId = r.id
    } catch (_) {
      const r = new Record(customers)
      r.set('nome_razao', 'Carlos Alberto Silveira')
      r.set('nome_fantasia', '')
      r.set('tipo', 'PF')
      r.set('documento', '234.567.890-12')
      r.set('email', 'carlos.silveira@email.com')
      r.set('telefone', '(19) 99123-4567')
      r.set('cep', '13010-111')
      r.set('logradouro', 'Rua Barão de Jaguara')
      r.set('numero', '720')
      r.set('bairro', 'Centro')
      r.set('cidade', 'Campinas')
      r.set('uf', 'SP')
      r.set('pais', 'Brasil')
      r.set('sem_ie', true)
      r.set('status', 'Ativo')
      app.save(r)
      custPfId = r.id
    }

    // 5. Stock seed movements
    const stockMovements = app.findCollectionByNameOrId('stock_movements')
    try {
      app.findFirstRecordByData('stock_movements', 'produto', prodQuadroId)
    } catch (_) {
      const m = new Record(stockMovements)
      m.set('produto', prodQuadroId)
      m.set('tipo', 'entrada')
      m.set('quantidade', 5)
      m.set('motivo', 'compra')
      m.set('data', '2025-01-10 10:00:00.000Z')
      m.set('observacoes', 'Entrada de estoque inicial fornecedor Metalúrgica Sul')
      m.set('usuario', adminUserId)
      app.save(m)
    }

    try {
      app.findFirstRecordByData('stock_movements', 'produto', prodChillerId)
    } catch (_) {
      const m = new Record(stockMovements)
      m.set('produto', prodChillerId)
      m.set('tipo', 'entrada')
      m.set('quantidade', 3)
      m.set('motivo', 'compra')
      m.set('data', '2025-01-12 11:30:00.000Z')
      m.set('observacoes', 'Estoque inicial lote Chillers Brasil')
      m.set('usuario', adminUserId)
      app.save(m)
    }

    // 6. Quote with environment and items
    let quoteId = ''
    try {
      const r = app.findFirstRecordByData('quotes', 'numero', 'ORC-0001')
      quoteId = r.id
    } catch (_) {
      const r = new Record(quotes)
      r.set('numero', 'ORC-0001')
      r.set('cliente', custPjId)
      r.set('ambiente', 'Sala de Máquinas & Climatização Central')
      r.set('data_emissao', '2025-02-01 09:00:00.000Z')
      r.set('validade', '2025-03-03 00:00:00.000Z')
      r.set('status', 'Aprovado')
      r.set('observacoes', 'Projeto executivo aprovado pela diretoria técnica da TecnoLog.')
      app.save(r)
      quoteId = r.id

      // Item 1
      const it1 = new Record(quoteItems)
      it1.set('orcamento', quoteId)
      it1.set('ambiente', 'Sala de Máquinas Principal')
      it1.set('grupo_nome', 'Painéis Elétricos')
      it1.set('produto', prodQuadroId)
      it1.set('nome_item', 'Quadro de Distribuição 380V Trifásico')
      it1.set('quantidade', 1)
      it1.set('preco_unitario', 4850.0)
      it1.set('desconto_percentual', 0)
      it1.set('subtotal', 4850.0)
      it1.set('tipo_item', 'produto')
      app.save(it1)

      // Item 2
      const it2 = new Record(quoteItems)
      it2.set('orcamento', quoteId)
      it2.set('ambiente', 'Sala de Máquinas Principal')
      it2.set('grupo_nome', 'Serviços de Instalação')
      it2.set('produto', servMontagemId)
      it2.set('nome_item', 'Serviço de Montagem e Teste de Quadro')
      it2.set('quantidade', 16)
      it2.set('preco_unitario', 180.0)
      it2.set('desconto_percentual', 5)
      it2.set('subtotal', 2736.0)
      it2.set('tipo_item', 'servico')
      app.save(it2)
    }

    // 7. Contract (recurring)
    try {
      app.findFirstRecordByData('contracts', 'numero', 'CON-0001')
    } catch (_) {
      const c = new Record(contracts)
      c.set('numero', 'CON-0001')
      c.set('nome', 'Contrato de Manutenção Preventiva e Suporte Climatização')
      c.set('cliente', custPjId)
      c.set('valor_mensal', 2500.0)
      c.set('data_inicio', '2025-01-01 00:00:00.000Z')
      c.set('recorrente', true)
      c.set('automatico', false)
      c.set('intervalo', 'Mensal')
      c.set('dia_referencia', 5)
      c.set('status', 'Ativo')
      c.set(
        'descricao',
        'Atendimento preventivo quinzenal com 2 visitas técnicas mensais inclusas.',
      )
      app.save(c)
    }

    // 8. Expenses (2 items)
    try {
      app.findFirstRecordByData('expenses', 'descricao', 'Aluguel Galpão e Escritório Central')
    } catch (_) {
      const e = new Record(expenses)
      e.set('descricao', 'Aluguel Galpão e Escritório Central')
      e.set('categoria', 'Aluguel')
      e.set('valor', 4200.0)
      e.set('data', '2025-02-05 00:00:00.000Z')
      e.set('status', 'Paga')
      e.set('forma_pagamento', 'Boleto')
      e.set('observacoes', 'Competência 01/2025 - Imobiliária Alpha')
      app.save(e)
    }

    try {
      app.findFirstRecordByData('expenses', 'descricao', 'Licença Software CAD e ERP Cloud')
    } catch (_) {
      const e = new Record(expenses)
      e.set('descricao', 'Licença Software CAD e ERP Cloud')
      e.set('categoria', 'Software')
      e.set('valor', 650.0)
      e.set('data', '2025-02-10 00:00:00.000Z')
      e.set('status', 'Pendente')
      e.set('forma_pagamento', 'Cartao')
      e.set('observacoes', 'Assinatura mensal ferramentas de engenharia')
      app.save(e)
    }

    // 9. Fiscal Settings (singleton)
    try {
      app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {
      const fs = new Record(fiscalSettings)
      fs.set('singleton_key', 'only')
      fs.set('empresa_razao_social', 'Engenharia & Sistemas Industriais Ltda')
      fs.set('empresa_cnpj', '00.000.000/0001-00')
      fs.set('empresa_ie', '111.222.333.444')
      fs.set('empresa_im', '554433')
      fs.set('regime_tributario', 'Simples Nacional')
      fs.set('aliquota_padrao_icms', 18.0)
      fs.set('aliquota_padrao_ipi', 0.0)
      fs.set('provedor', 'nenhum')
      fs.set('ambiente', 'homologacao')
      fs.set('token_nuvem_fiscal', '')
      fs.set('client_id_focus', '')
      fs.set('client_secret_focus', '')
      fs.set('token_enotas', '')
      fs.set('conectado', false)
      fs.set('motivo_conexao', 'Integração inativa. Configure as credenciais na tela Fiscal.')
      app.save(fs)
    }

    // 10. Company Settings (singleton)
    try {
      app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {
      const cs = new Record(companySettings)
      cs.set('singleton_key', 'only')
      cs.set('nome', 'Sistema de Gestão Empresarial')
      cs.set('cnpj', '00.000.000/0001-00')
      cs.set('ie', '111.222.333.444')
      cs.set('endereco', 'Av. Paulista, 1000, Bela Vista, São Paulo - SP')
      cs.set('email_contato', 'contato@sistemagestao.com.br')
      cs.set('telefone', '(11) 4000-1234')
      app.save(cs)
    }
  },
  (app) => {
    // down: optionally clean seed records if desired
  },
)
