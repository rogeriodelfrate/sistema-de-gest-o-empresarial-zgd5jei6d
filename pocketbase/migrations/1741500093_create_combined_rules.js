migrate(
  (app) => {
    // 1. Criar coleção combined_rules de forma idempotente
    let collection
    try {
      collection = app.findCollectionByNameOrId('combined_rules')
    } catch (e) {
      collection = new Collection({
        name: 'combined_rules',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'titulo', type: 'text', required: true },
          { name: 'descricao', type: 'text', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['ativo', 'provisorio', 'suspenso'],
            maxSelect: 1,
          },
          { name: 'data_registro', type: 'date' },
          { name: 'data_ultima_atualizacao', type: 'date' },
          { name: 'observacao_pendente', type: 'text' },
          { name: 'categoria', type: 'text' },
          { name: 'ordem', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_combined_rules_status ON combined_rules (status)',
          'CREATE INDEX idx_combined_rules_ordem ON combined_rules (ordem)',
        ],
      })
      app.save(collection)
    }

    // 2. Semear as 13 regras/combinados conhecidos de forma idempotente (verificando por título)
    const seedRules = [
      {
        ordem: 1,
        titulo: 'Verificação online de numeração SEFAZ/Prefeitura antes de emitir',
        status: 'suspenso',
        descricao:
          'Em contingência; Focus recusa token da empresa com 401 na API de consulta de numeração. O sistema mantém controle sequencial interno para não travar emissões.',
        observacao_pendente:
          'Decisão pendente do usuário: Opção A = token da conta no painel Focus reativa; Opção B = manter contingência e avisar emissões por fora.',
        categoria: 'Fiscal',
        data_registro: '2025-01-15 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 2,
        titulo: 'Faturamento a partir de OS é somente leitura',
        status: 'ativo',
        descricao:
          'Ao gerar faturamento a partir de Ordem de Serviço, nunca alterar lançamentos, itens ou valor total da OS (nem via migrações de backfill). O usuário corrige seus dados na própria OS.',
        observacao_pendente:
          'Cumprimento obrigatório: integridade e imutabilidade dos lançamentos gerados da OS.',
        categoria: 'Faturamento / OS',
        data_registro: '2025-02-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 3,
        titulo:
          'Faturamento com produtos E serviços gera DUAS notas separadas (NF-e + NFS-e), nunca nota mista',
        status: 'ativo',
        descricao:
          'Qualquer orçamento, OS ou faturamento que contenha tanto produtos quanto serviços deve desmembrar em DUAS notas distintas: NF-e de materiais (DANFE) e NFS-e de serviços municipais. Nunca emitir nota mista.',
        observacao_pendente:
          'Módulo fiscal desdobra automaticamente faturas mistas em filhas de produto e serviço com controle financeiro individualizado.',
        categoria: 'Fiscal',
        data_registro: '2025-01-20 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 4,
        titulo: 'Numeração fiscal: rejeição não consome número; avanço atômico após autorização',
        status: 'ativo',
        descricao:
          'A numeração fiscal oficial só avança atomicamente no banco após confirmação de autorização pela SEFAZ ou Prefeitura. Rejeições, erros de schema ou cancelamentos em rascunho não consomem número sequencial.',
        observacao_pendente: 'Evita furos e saltos injustificados na sequência fiscal oficial.',
        categoria: 'Fiscal',
        data_registro: '2025-02-10 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 5,
        titulo:
          'A toda atualização, regras/decisões combinadas são verificadas e qualquer mudança é reportada ANTES de aplicar; nunca desativar um combinado silenciosamente',
        status: 'ativo',
        descricao:
          'Regra permanente do sistema: antes de aplicar qualquer alteração ou entrega, todas as regras e decisões acordadas são checadas. O usuário decide se aceita flexibilizar ou alterar qualquer ponto. Nunca revogar ou desativar combinado silenciosamente.',
        observacao_pendente:
          'Realimentação automática no painel sempre que nova regra for combinada.',
        categoria: 'Governança / Sistema',
        data_registro: '2025-01-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 6,
        titulo:
          'Estoque: contabilizar apenas itens que entraram de fato (NF ou entrada manual), nunca por catálogo',
        status: 'ativo',
        descricao:
          'O saldo de estoque disponível contabiliza exclusivamente itens com entrada física ou fiscal comprovada (XML de NF-e de compra com confirmação ou entrada manual no estoque). Produtos cadastrados em catálogo sem movimentação têm saldo zero.',
        observacao_pendente:
          'Desmembramento de NF-e divide quantidade e valor unitário mantendo o valor total da linha e parcelas.',
        categoria: 'Estoque',
        data_registro: '2025-01-10 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 7,
        titulo:
          'Estoque multi-local: entrada no Estoque Central; transferência a carros/técnicos manual, restrita a Admin/Gestor/Coordenador/Supervisor',
        status: 'ativo',
        descricao:
          'Toda entrada física é realizada prioritariamente no Estoque Central. Transferências para veículos da frota ou técnicos de campo são manuais, com termo de recebimento/entrega, restritas aos perfis Admin, Gestor, Coordenador e Supervisor.',
        observacao_pendente:
          'Baixa realizada por técnico gera alerta automático de estoque mínimo para reposição.',
        categoria: 'Estoque',
        data_registro: '2025-01-25 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 8,
        titulo:
          'Geolocalização automática para todo endereço; no ponto, o sistema mostra ao gestor o endereço conhecido mais próximo',
        status: 'ativo',
        descricao:
          'Endereços cadastrados (clientes, unidades, fornecedores, residências de colaboradores e sede da empresa) são geocodificados automaticamente em coordenadas latitude/longitude. Na batida de ponto e diário de bordo, o sistema calcula a distância e exibe o endereço conhecido mais próximo.',
        observacao_pendente:
          'Precisão do raio configurável e alerta visual para batidas fora do perímetro operacional.',
        categoria: 'Geolocalização / Ponto',
        data_registro: '2025-02-05 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 9,
        titulo:
          'Fluxo de ponto: em jornada → botões de Pausa e Saída habilitados; em pausa → Retorno e Saída habilitados',
        status: 'ativo',
        descricao:
          'A interface de apontamento de jornada (Mobile Punch) valida estritamente a máquina de estados: quando em jornada ativa, os botões permitidos são Iniciar Intervalo (Pausa) e Registrar Saída; quando em intervalo/pausa, os botões disponíveis são Retorno de Intervalo e Registrar Saída.',
        observacao_pendente:
          'Garante coerência cronológica e conformidade com as regras de jornada CLT.',
        categoria: 'Ponto & Jornada',
        data_registro: '2025-02-12 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 10,
        titulo:
          'Rogério Delfrate não entra em provisionamento de férias/13º (via flag no cadastro, não exceção hardcoded)',
        status: 'ativo',
        descricao:
          'O sócio proprietário Rogério Delfrate não deve compor os cálculos e cards de provisionamento de férias e 13º salário no Dashboard Administrativo. A regra é implementada por meio de flag no cadastro de colaboradores (campo nao_provisionar_ferias_13), e não por regra hardcoded por nome ou ID.',
        observacao_pendente:
          'Configurável para qualquer sócio ou cargo não sujeito a encargos CLT.',
        categoria: 'DP / RH & Financeiro',
        data_registro: '2025-02-18 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 11,
        titulo:
          "Menu lateral: Dashboard fixo no topo, Configurações fixo na base, demais em ordem alfabética; 'Sobre o Sistema' ao final com versão do build",
        status: 'ativo',
        descricao:
          "A barra de navegação lateral (desktop e mobile) mantém Dashboard fixo como primeiro item, Configurações fixo na base inferior, e todos os demais módulos intermediários ordenados alfabeticamente em português. 'Sobre o Sistema' fica fixo no rodapé exibindo a versão do build (PWA).",
        observacao_pendente: 'Respeitado estritamente em todas as resoluções de tela.',
        categoria: 'Interface / Navegação',
        data_registro: '2025-02-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 12,
        titulo:
          'Dashboards divididos em 4 (Gestão, Comercial, Operacional, Administrativo) com acesso por perfil; toda mudança estrutural refletida nos dashboards',
        status: 'ativo',
        descricao:
          'A visão analítica é segregada em 4 painéis específicos: Gestão (visão executiva/geral), Comercial (vendas, funil, conversões), Operacional (OS, técnicos, frota, atendimentos) e Administrativo (DP, folha, provisionamentos). O acesso é controlado por permissão e nível de usuário; qualquer alteração estrutural no ERP é refletida nos respectivos dashboards.',
        observacao_pendente: 'Preparado para suporte multi-tenant no futuro modelo SaaS.',
        categoria: 'Dashboards & Gestão',
        data_registro: '2025-02-20 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        ordem: 13,
        titulo:
          'LGPD fase 1 entregue; fase 2 pendente (anonimização, restrição de atestados, log de auditoria) como checklist em Settings > LGPD',
        status: 'provisorio',
        descricao:
          'Fase 1 entregue: termo de política de privacidade com aceite obrigatório no login, canal público do titular em /lgpd e gestão interna em /lgpd-gestao. Fase 2 está planejada e registrada como checklist de pendências em Configurações > LGPD (anonimização pós-desligamento, restrição de visibilidade de atestados médicos por perfil, e log detalhado de auditoria de dados de titulares).',
        observacao_pendente:
          'Fase 2 em planejamento: roadmap visível no sistema até implementação completa.',
        categoria: 'LGPD & Privacidade',
        data_registro: '2025-02-15 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
    ]

    for (const rule of seedRules) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', 'titulo = {:titulo}', {
          titulo: rule.titulo,
        })
        if (existing) {
          // Atualizar se já existir preservando id
          existing.set('descricao', rule.descricao)
          existing.set('status', rule.status)
          existing.set('observacao_pendente', rule.observacao_pendente)
          existing.set('categoria', rule.categoria)
          existing.set('ordem', rule.ordem)
          existing.set('data_registro', rule.data_registro)
          existing.set('data_ultima_atualizacao', rule.data_ultima_atualizacao)
          app.save(existing)
        }
      } catch (e) {
        // Registro não existe ainda, criar novo
        const record = new Record(collection, {
          titulo: rule.titulo,
          descricao: rule.descricao,
          status: rule.status,
          data_registro: rule.data_registro,
          data_ultima_atualizacao: rule.data_ultima_atualizacao,
          observacao_pendente: rule.observacao_pendente,
          categoria: rule.categoria,
          ordem: rule.ordem,
        })
        app.save(record)
      }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      app.delete(col)
    } catch (e) {
      // Se não existir, ignore
    }
  },
)
