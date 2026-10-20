migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const newRules = [
      {
        slug: 'contratos-multa-rescisoria-50',
        titulo:
          'Multa rescisória de contratos fixada em 50% do saldo devedor até o fim da vigência',
        descricao:
          'Na rescisão de contratos, a multa compensatória é calculada em exatamente 50% da soma das parcelas vincendas até o término da vigência. A cobrança pode ser efetuada em parcela única ou parcelada conforme conveniência, com geração opcional de lançamentos no contas a receber.',
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: 16,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Regra prescrita pelo cliente Rogério Delfrate para todos os contratos corporativos e de locação.',
      },
      {
        slug: 'contrato-locacao-vinculo-proposta',
        titulo: 'Fluxo de contrato de locação com vinculação de proposta e custos automáticos',
        descricao:
          'No cadastro de contrato de locação de equipamentos, o formulário pergunta se está atrelado a uma proposta. Se indicado, levanta os custos estimados de materiais preenchendo o custo de materiais e aplica os serviços como taxa de implantação, com opção de incluir serviços na mensalidade ou manter taxa única.',
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: 17,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'A regra de amortização (metade do prazo do contrato) segue inalterada.',
      },
      {
        slug: 'documento-fiscal-vinculado-contrato',
        titulo: 'Vinculação obrigatória do tipo de documento fiscal por tipo de contrato',
        descricao:
          'Cada contrato indica formalmente seu tipo de documento fiscal (NF-e para Locação de bens móveis e venda de produtos; NFS-e para monitoramento, portaria remota, manutenção e alocação de mão de obra) com código LC 116 mapeado.',
        categoria: 'Fiscal',
        status: 'ativo',
        ordem: 18,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Seguimento rigoroso à LC 116/2003 e Súmula Vinculante 31/STF (não incidência de ISS sobre locação pura de móveis).',
      },
    ]

    for (const rule of newRules) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${rule.slug}"`)
        if (!existing) {
          const record = new Record(col, rule)
          app.save(record)
        }
      } catch (e) {
        // se não encontrou, cria
        const record = new Record(col, rule)
        app.save(record)
      }
    }
  },
  (app) => {
    const slugs = [
      'contratos-multa-rescisoria-50',
      'contrato-locacao-vinculo-proposta',
      'documento-fiscal-vinculado-contrato',
    ]
    for (const s of slugs) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${s}"`)
        if (existing) {
          app.delete(existing)
        }
      } catch (e) {
        // ignore
      }
    }
  },
)
