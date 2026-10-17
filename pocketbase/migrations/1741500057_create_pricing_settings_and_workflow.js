migrate(
  (app) => {
    // 1. Criar collection pricing_settings (Singleton)
    let pricingCol = null
    try {
      pricingCol = app.findCollectionByNameOrId('pricing_settings')
    } catch (_) {
      pricingCol = null
    }

    if (!pricingCol) {
      pricingCol = new Collection({
        name: 'pricing_settings',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'singleton_key', type: 'text', required: true },
          // Array de componentes da cadeia de formação de preço oficial
          // Cada item: { id: string, nome: string, percentual: number, habilitado: boolean, ordem: number, tipo?: 'imposto' | 'comissao' | 'taxa_adm' | 'margem' | 'outro' }
          { name: 'componentes', type: 'json' },
          // Taxa administrativa oficial da cadeia (%)
          { name: 'taxa_administrativa_oficial', type: 'number' },
          // Estimativa sugerida de taxa administrativa (quadro analítico)
          { name: 'custo_pessoal_anual', type: 'number' },
          { name: 'custo_operacional_anual', type: 'number' },
          { name: 'custo_materiais_anual', type: 'number' },
          { name: 'meta_faturamento_anual', type: 'number' },
          { name: 'taxa_adm_sugerida_calculada', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_pricing_settings_singleton ON pricing_settings (singleton_key)',
        ],
      })
      app.save(pricingCol)

      // Seed registro singleton default
      const rec = new Record(pricingCol, {
        singleton_key: 'default',
        taxa_administrativa_oficial: 15,
        custo_pessoal_anual: 360000,
        custo_operacional_anual: 180000,
        custo_materiais_anual: 120000,
        meta_faturamento_anual: 4400000,
        taxa_adm_sugerida_calculada: 15,
        componentes: [
          {
            id: 'comp-1',
            nome: 'Impostos (Simples / CBS / IBS)',
            percentual: 14.5,
            habilitado: true,
            ordem: 1,
            tipo: 'imposto',
          },
          {
            id: 'comp-2',
            nome: 'Taxa Administrativa (Estrutura / Operação)',
            percentual: 15.0,
            habilitado: true,
            ordem: 2,
            tipo: 'taxa_adm',
          },
          {
            id: 'comp-3',
            nome: 'Comissão Comercial / Vendas',
            percentual: 5.0,
            habilitado: true,
            ordem: 3,
            tipo: 'comissao',
          },
          {
            id: 'comp-4',
            nome: 'Margem de Lucro Líquida Alvo',
            percentual: 20.0,
            habilitado: true,
            ordem: 4,
            tipo: 'margem',
          },
        ],
      })
      app.save(rec)
    }

    // 2. Expandir price_tables com percentuais separados para Serviços e Produtos e vínculo com a classificação
    const priceTablesCol = app.findCollectionByNameOrId('price_tables')
    if (!priceTablesCol.fields.getByName('percentual_servicos')) {
      priceTablesCol.fields.add(new NumberField({ name: 'percentual_servicos' }))
    }
    if (!priceTablesCol.fields.getByName('percentual_produtos')) {
      priceTablesCol.fields.add(new NumberField({ name: 'percentual_produtos' }))
    }
    if (!priceTablesCol.fields.getByName('classificacao_cliente')) {
      priceTablesCol.fields.add(new TextField({ name: 'classificacao_cliente' }))
    }
    if (!priceTablesCol.fields.getByName('ordem')) {
      priceTablesCol.fields.add(new NumberField({ name: 'ordem' }))
    }
    app.save(priceTablesCol)

    // Seed / atualização das tabelas especiais vinculadas às classificações
    const seedTables = [
      {
        nome: 'Tabela Oficial (Geral)',
        classificacao_cliente: 'Oficial',
        percentual_servicos: 0,
        percentual_produtos: 0,
        tipo_ajuste: 'Fixo',
        padrao: true,
        status: 'Ativa',
        descricao:
          'Tabela oficial do sistema com 100% da precificação calculada pela cadeia de componentes',
        ordem: 1,
      },
      {
        nome: 'Comissão Básica',
        classificacao_cliente: 'Comissão Básica',
        percentual_servicos: -5,
        percentual_produtos: 0,
        tipo_ajuste: 'Desconto',
        padrao: false,
        status: 'Ativa',
        descricao: 'Política de comissão básica: -5% em serviços e valor oficial em produtos',
        ordem: 2,
      },
      {
        nome: 'Comissão Especial',
        classificacao_cliente: 'Comissão Especial',
        percentual_servicos: 5,
        percentual_produtos: 10,
        tipo_ajuste: 'Acrescimo',
        padrao: false,
        status: 'Ativa',
        descricao:
          'Política de comissão especial com margem diferenciada: +5% em serviços e +10% em produtos',
        ordem: 3,
      },
      {
        nome: 'Comissão Executivo',
        classificacao_cliente: 'Comissão Executivo',
        percentual_servicos: -8,
        percentual_produtos: -3,
        tipo_ajuste: 'Desconto',
        padrao: false,
        status: 'Ativa',
        descricao:
          'Política de comissão para executivos e grandes contas: -8% em serviços e -3% em produtos',
        ordem: 4,
      },
    ]

    for (const st of seedTables) {
      let existing = null
      try {
        existing = app.findFirstRecordByData('price_tables', 'nome', st.nome)
      } catch (_) {
        existing = null
      }

      if (existing) {
        existing.set('percentual_servicos', st.percentual_servicos)
        existing.set('percentual_produtos', st.percentual_produtos)
        existing.set('classificacao_cliente', st.classificacao_cliente)
        existing.set('descricao', st.descricao)
        existing.set('ordem', st.ordem)
        app.save(existing)
      } else {
        const recTbl = new Record(priceTablesCol, {
          nome: st.nome,
          descricao: st.descricao,
          tipo_ajuste: st.tipo_ajuste,
          percentual_ajuste: Math.abs(st.percentual_servicos),
          percentual_servicos: st.percentual_servicos,
          percentual_produtos: st.percentual_produtos,
          classificacao_cliente: st.classificacao_cliente,
          padrao: st.padrao,
          status: st.status,
          ordem: st.ordem,
        })
        app.save(recTbl)
      }
    }

    // 3. Atualizar collection customers com campo de classificação
    const customersCol = app.findCollectionByNameOrId('customers')
    if (!customersCol.fields.getByName('classificacao')) {
      customersCol.fields.add(new TextField({ name: 'classificacao' }))
      app.save(customersCol)
    }

    // Migração de clientes existentes: PF -> 'Pessoa Física', PJ -> 'Pessoa Jurídica'
    try {
      app
        .db()
        .newQuery(`
      UPDATE customers 
      SET classificacao = CASE 
        WHEN tipo = 'PF' THEN 'Pessoa Física'
        WHEN tipo = 'PJ' THEN 'Pessoa Jurídica'
        WHEN classificacao IS NULL OR classificacao = '' THEN 'Pessoa Jurídica'
        ELSE classificacao
      END
      WHERE classificacao IS NULL OR classificacao = ''
    `)
        .execute()
    } catch (err) {
      console.log('Aviso ao migrar classificacao de customers:', err)
    }

    // 4. Expandir proposals com campos de precificação, override e workflow de aprovação
    const proposalsCol = app.findCollectionByNameOrId('proposals')
    if (!proposalsCol.fields.getByName('tabela_preco_id')) {
      proposalsCol.fields.add(new TextField({ name: 'tabela_preco_id' }))
    }
    if (!proposalsCol.fields.getByName('tabela_preco_nome')) {
      proposalsCol.fields.add(new TextField({ name: 'tabela_preco_nome' }))
    }
    if (!proposalsCol.fields.getByName('ajuste_servicos_percentual')) {
      proposalsCol.fields.add(new NumberField({ name: 'ajuste_servicos_percentual' }))
    }
    if (!proposalsCol.fields.getByName('ajuste_produtos_percentual')) {
      proposalsCol.fields.add(new NumberField({ name: 'ajuste_produtos_percentual' }))
    }
    if (!proposalsCol.fields.getByName('condicoes_override')) {
      proposalsCol.fields.add(new BoolField({ name: 'condicoes_override' }))
    }
    // Workflow de aprovação de condições (Consultores / Executivos)
    // Status: 'nenhuma' | 'pendente' | 'aprovada' | 'reprovada' | 'negociacao'
    if (!proposalsCol.fields.getByName('status_aprovacao_condicoes')) {
      proposalsCol.fields.add(new TextField({ name: 'status_aprovacao_condicoes' }))
    }
    if (!proposalsCol.fields.getByName('solicitante_aprovacao_id')) {
      proposalsCol.fields.add(new TextField({ name: 'solicitante_aprovacao_id' }))
    }
    if (!proposalsCol.fields.getByName('solicitante_aprovacao_nome')) {
      proposalsCol.fields.add(new TextField({ name: 'solicitante_aprovacao_nome' }))
    }
    if (!proposalsCol.fields.getByName('data_solicitacao_aprovacao')) {
      proposalsCol.fields.add(new TextField({ name: 'data_solicitacao_aprovacao' }))
    }
    if (!proposalsCol.fields.getByName('detalhes_solicitacao_condicoes')) {
      proposalsCol.fields.add(new JSONField({ name: 'detalhes_solicitacao_condicoes' }))
    }
    if (!proposalsCol.fields.getByName('aprovador_id')) {
      proposalsCol.fields.add(new TextField({ name: 'aprovador_id' }))
    }
    if (!proposalsCol.fields.getByName('aprovador_nome')) {
      proposalsCol.fields.add(new TextField({ name: 'aprovador_nome' }))
    }
    if (!proposalsCol.fields.getByName('data_decisao_aprovacao')) {
      proposalsCol.fields.add(new TextField({ name: 'data_decisao_aprovacao' }))
    }
    if (!proposalsCol.fields.getByName('parecer_aprovacao')) {
      proposalsCol.fields.add(new TextField({ name: 'parecer_aprovacao' }))
    }
    if (!proposalsCol.fields.getByName('contraproposta_json')) {
      proposalsCol.fields.add(new JSONField({ name: 'contraproposta_json' }))
    }
    app.save(proposalsCol)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('pricing_settings')
      app.delete(col)
    } catch (_) {}
  },
)
