migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const rulesToUpsert = [
      {
        slug: 'contratos-multa-rescisoria-50',
        titulo:
          'Multa rescisória exclusiva para locação/equipamentos (50% do saldo); serviços com aviso prévio',
        descricao:
          'A multa rescisória de 50% do saldo devedor aplica-se exclusivamente aos contratos que envolvam fornecimento de equipamentos (locação de equipamentos). Os contratos puramente de serviços (manutenção preventiva/corretiva, monitoramento de alarmes/imagens, portaria remota e alocação) não possuem multa, exigindo aviso prévio de 30 dias (manutenção, monitoramento e alocação) ou 60 dias (portaria remota), quitado antecipadamente caso o cliente deseje o encerramento imediato.',
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: 16,
        data_registro: '2025-03-09',
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Regra atualizada conforme determinação do usuário: multa restrita a equipamentos; serviços sem multa com aviso prévio.',
      },
      {
        slug: 'contrato-locacao-vinculo-proposta',
        titulo:
          'Cálculo da Locação com valores de venda como custo base, markup e amortização até metade',
        descricao:
          'No contrato de locação de equipamentos vinculado a proposta, a base de cálculo utiliza sempre os valores de VENDA dos produtos e/ou serviços considerados como custo para a locação. Sobre essa base aplica-se o markup, amortizando o valor resultante até a metade do prazo do contrato (meses / 2). Caso não inclua serviços na mensalidade, os serviços são tratados como taxa de implantação única.',
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: 17,
        data_registro: '2025-03-09',
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Regra revisada: valores de venda tratados como custo de locação, markup aplicado e amortização em metade da vigência.',
      },
      {
        slug: 'contrato-locacao-regras-fim-vigencia',
        titulo:
          'Regras de encerramento da locação: desmobilização parcial, prorrogação e opções de compra',
        descricao:
          'Ao término do contrato de locação: 1) no último dia a contratada remove todos os componentes do sistema, exceto cabeamento e infraestrutura física; 2) ao final do prazo mínimo, silenciando as partes, prorroga-se automaticamente; 3) em alternativa, o cliente pode optar por diminuir a mensalidade com mesmos equipamentos mantendo garantia, ou adquirir os equipamentos com parcela adicional (cessando a garantia) e contratar ou não manutenção.',
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: 19,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Cláusulas incorporadas ao PDF formal do contrato e refletidas na política comercial.',
      },
      {
        slug: 'documentos-logo-oficial-obrigatorio',
        titulo:
          'Uso obrigatório do logo oficial da empresa em todo documento do sistema com espaço para logo',
        descricao:
          'Todo documento emitido pelo sistema (contratos, propostas comerciais, ordens de serviço, relatórios e recibos) que contenha área ou espaço para logotipo deve carregar e estampar obrigatoriamente a imagem do logo oficial da empresa (carregada do cadastro da empresa / asset oficial), vedada a substituição por ícone placeholder gerado pelo sistema.',
        categoria: 'Documentos & Identidade',
        status: 'ativo',
        ordem: 20,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente: 'Regra permanente do projeto reforçada no gerador PDF de contratos.',
      },
    ]

    for (const rule of rulesToUpsert) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${rule.slug}"`)
        if (existing) {
          existing.set('titulo', rule.titulo)
          existing.set('descricao', rule.descricao)
          existing.set('categoria', rule.categoria)
          existing.set('status', rule.status)
          existing.set('ordem', rule.ordem)
          existing.set('data_ultima_atualizacao', rule.data_ultima_atualizacao)
          existing.set('observacao_pendente', rule.observacao_pendente)
          app.save(existing)
        } else {
          const record = new Record(col, rule)
          app.save(record)
        }
      } catch (e) {
        const record = new Record(col, rule)
        app.save(record)
      }
    }
  },
  (app) => {
    // down rollback
  },
)
