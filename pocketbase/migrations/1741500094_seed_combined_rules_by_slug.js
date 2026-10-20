migrate(
  (app) => {
    // 1. Obter coleção combined_rules e garantir que o campo 'slug' exista
    let col
    try {
      col = app.findCollectionByNameOrId('combined_rules')
    } catch (e) {
      console.warn('[migration 1741500094] Coleção combined_rules não encontrada:', e)
      return
    }

    if (!col.fields.getByName('slug')) {
      col.fields.add(
        new TextField({
          name: 'slug',
          type: 'text',
        }),
      )
      try {
        col.addIndex('idx_combined_rules_slug', false, 'slug', '')
      } catch (idxErr) {
        // índice já pode existir
      }
      app.save(col)
    }

    // 2. Definição das 15 regras combinadas solicitadas com match por slug
    const rulesToSeed = [
      // PROVISÓRIAS (âmbar)
      {
        slug: 'verificacao-online-numeracao',
        ordem: 1,
        titulo: 'Verificação online de numeração SEFAZ/Prefeitura antes de cada emissão',
        status: 'provisorio',
        descricao:
          'Em CONTINGÊNCIA: a Focus recusa o token da empresa na API de consulta (401), então a emissão segue com numeração local atômica.',
        observacao_pendente:
          'Pendência do usuário: Opção A = token da CONTA no painel Focus reativa a verificação; Opção B = manter contingência e avisar emissões por fora para realinhar contador.',
        categoria: 'Fiscal',
        data_registro: '2025-01-15 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'lgpd-fase-2',
        ordem: 2,
        titulo: 'LGPD Fase 2 (anonimização, restrição de atestados, log de auditoria)',
        status: 'provisorio',
        descricao:
          'Fase 1 entregue (termo de privacidade + aceite no login + GPS no canal público /lgpd e gestão interna /lgpd-gestao); Fase 2 pendente.',
        observacao_pendente:
          'Roadmap em andamento: anonimização de ex-colaboradores, restrição de visualização de atestados médicos por perfil e log detalhado de auditoria de acessos aos titulares.',
        categoria: 'LGPD & Privacidade',
        data_registro: '2025-02-15 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },

      // ATIVAS (verde)
      {
        slug: 'faturamento-os-somente-leitura',
        ordem: 3,
        titulo:
          'Faturamento a partir de OS é SOMENTE LEITURA: nunca alterar lançamentos, itens ou valor total da OS (nem via migração)',
        status: 'ativo',
        descricao:
          'Faturamento a partir de OS é SOMENTE LEITURA: nunca alterar lançamentos, itens ou valor total da OS (nem via migração de backfill); o usuário corrige seus dados na própria OS.',
        observacao_pendente:
          'Cumprimento obrigatório: integridade e imutabilidade dos lançamentos originados de Ordem de Serviço.',
        categoria: 'Faturamento / OS',
        data_registro: '2025-02-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'biparticao-nfe-nfse',
        ordem: 4,
        titulo:
          'Orçamento/fatura com produtos E serviços gera DUAS notas separadas: NF-e de materiais + NFS-e de serviços (nunca nota única mista)',
        status: 'ativo',
        descricao:
          'Orçamento/fatura com produtos E serviços gera DUAS notas separadas: NF-e de materiais (DANFE) + NFS-e de serviços municipais (nunca nota única mista).',
        observacao_pendente:
          'Módulo fiscal desdobra automaticamente faturas mistas em filhas de produto e serviço com controle financeiro individualizado.',
        categoria: 'Fiscal',
        data_registro: '2025-01-20 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'rejeicao-nao-consome-numero',
        ordem: 5,
        titulo:
          'Rejeição da SEFAZ/Prefeitura não consome número da série; número só avança após autorização, de forma atômica',
        status: 'ativo',
        descricao:
          'Rejeição da SEFAZ/Prefeitura não consome número da série; número só avança após autorização oficial, de forma atômica no banco de dados.',
        observacao_pendente:
          'Evita furos e saltos injustificados na sequência fiscal oficial da empresa.',
        categoria: 'Fiscal',
        data_registro: '2025-02-10 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'ordem-emissao-bipartida',
        ordem: 6,
        titulo:
          'No par bipartido, NF-e de materiais é emitida primeiro; se rejeitada, NFS-e não é disparada',
        status: 'ativo',
        descricao:
          'No par bipartido, NF-e de materiais é emitida primeiro; se rejeitada, a NFS-e de serviços não é disparada, resguardando a integridade do faturamento integrado.',
        observacao_pendente:
          'Garante que nenhuma fatura mista fique parcialmente emitida em desacordo com as regras comerciais.',
        categoria: 'Fiscal',
        data_registro: '2025-02-15 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'verificacao-combinados',
        ordem: 7,
        titulo:
          'A cada atualização, as regras combinadas são verificadas e qualquer mudança é reportada ANTES de aplicar; usuário decide aceitar ficar sem uma regra',
        status: 'ativo',
        descricao:
          'A cada atualização, as regras combinadas são verificadas e qualquer mudança é reportada ANTES de aplicar; o usuário decide se aceita ficar sem uma regra — nunca revogar silenciosamente.',
        observacao_pendente:
          'Governança contínua e comunicação transparente de qualquer impacto no escopo.',
        categoria: 'Governança / Sistema',
        data_registro: '2025-01-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'realimentacao-automatica',
        ordem: 8,
        titulo:
          'A cada alteração ou nova regra combinada, este painel é realimentado automaticamente, sem perguntar ao usuário',
        status: 'ativo',
        descricao:
          'A cada alteração ou nova regra combinada, este painel é realimentado automaticamente, sem perguntar ao usuário, garantindo histórico vivo do sistema.',
        observacao_pendente:
          'Regra permanente de engenharia de software e alimentação contínua de combinados.',
        categoria: 'Governança / Sistema',
        data_registro: '2025-01-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'estoque-entradas-reais',
        ordem: 9,
        titulo:
          'Estoque contabiliza apenas itens que entraram de fato (NF ou entrada manual), nunca por catálogo',
        status: 'ativo',
        descricao:
          'Estoque contabiliza apenas itens que entraram de fato (NF ou entrada manual), nunca por catálogo; produtos cadastrados sem movimentação têm saldo zero.',
        observacao_pendente:
          'Desmembramento de NF-e divide quantidade e valor unitário mantendo o valor total da linha e parcelas.',
        categoria: 'Estoque',
        data_registro: '2025-01-10 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'estoque-multi-local',
        ordem: 10,
        titulo:
          "Estoque multi-local: entrada sempre no Estoque Central; transferência a carros/técnicos manual, restrita a perfis com permissão 'Movimentar Estoque'",
        status: 'ativo',
        descricao:
          "Entrada sempre no Estoque Central; transferência a carros/técnicos é manual, restrita a perfis com permissão 'Movimentar Estoque' (Admin, Gestor, Coordenador, Supervisor).",
        observacao_pendente:
          'Baixa efetuada por técnico gera alerta automático de estoque mínimo para reposição.',
        categoria: 'Estoque',
        data_registro: '2025-01-25 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'geolocalizacao-enderecos',
        ordem: 11,
        titulo:
          'Coordenadas automáticas para todo endereço (clientes, fornecedores, residência de funcionários); no ponto, gestor vê endereço conhecido mais próximo',
        status: 'ativo',
        descricao:
          'Coordenadas automáticas para todo endereço (clientes, fornecedores, residência de funcionários); no ponto, gestor vê endereço conhecido mais próximo calculado por distância geodésica.',
        observacao_pendente:
          'Precisão do raio configurável e alerta visual para batidas de ponto fora do perímetro.',
        categoria: 'Geolocalização / Ponto',
        data_registro: '2025-02-05 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'fluxo-ponto-jornada',
        ordem: 12,
        titulo:
          'Fluxo do ponto: Iniciar → Pausa/Retorno → Saída, com botões habilitados conforme estado da jornada e fuso de Brasília',
        status: 'ativo',
        descricao:
          'Fluxo do ponto: Iniciar → Pausa/Retorno → Saída, com botões habilitados conforme estado da jornada e fuso de Brasília (em jornada: Pausa e Saída habilitados; em pausa: Retorno e Saída habilitados).',
        observacao_pendente:
          'Garante conformidade com as regras de jornada e integridade cronológica de marcações.',
        categoria: 'Ponto & Jornada',
        data_registro: '2025-02-12 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'exclusao-rogerio-provisionamento',
        ordem: 13,
        titulo:
          'Rogério Delfrate excluído do provisionamento de férias/13º via flag no cadastro (regra de cadastro, não exceção hardcoded)',
        status: 'ativo',
        descricao:
          'Rogério Delfrate excluído do provisionamento de férias/13º via flag no cadastro (campo nao_provisionar_ferias_13 no cadastro de colaboradores, regra de cadastro, não exceção hardcoded).',
        observacao_pendente:
          'Permite configurar a exclusão para qualquer sócio ou contrato PJ sem regras no código-fonte.',
        categoria: 'DP / RH & Financeiro',
        data_registro: '2025-02-18 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'ordenacao-menu',
        ordem: 14,
        titulo:
          "Menu: Dashboard fixo no topo, Configurações fixo na base, demais em ordem alfabética, 'Sobre o Sistema' por último com versão do build",
        status: 'ativo',
        descricao:
          "Menu: Dashboard fixo no topo, Configurações fixo na base, demais módulos em ordem alfabética em português, 'Sobre o Sistema' por último com versão do build (PWA).",
        observacao_pendente:
          'Respeitado tanto no menu lateral do desktop quanto na gaveta (drawer) do mobile.',
        categoria: 'Interface / Navegação',
        data_registro: '2025-02-01 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
      {
        slug: 'dashboards-quatro',
        ordem: 15,
        titulo:
          'Dashboards divididos em 4 (Gestão, Comercial, Operacional, Administrativo), acesso por perfil, refletindo a estrutura para produto SaaS',
        status: 'ativo',
        descricao:
          'Dashboards divididos em 4 (Gestão, Comercial, Operacional, Administrativo), acesso por perfil, refletindo a estrutura modular para o produto SaaS planejado.',
        observacao_pendente:
          'Qualquer alteração na estrutura e módulos do sistema é refletida imediatamente nos 4 painéis.',
        categoria: 'Dashboards & Gestão',
        data_registro: '2025-02-20 00:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 00:00:00.000Z',
      },
    ]

    // 3. Semear/atualizar as regras com match prioritário por slug e fallback por título
    for (const item of rulesToSeed) {
      let existingRecord = null

      // Busca 1: por slug
      try {
        existingRecord = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', {
          slug: item.slug,
        })
      } catch (e1) {
        existingRecord = null
      }

      // Busca 2: por título se não achou por slug (para registros legados da v0.0.319)
      if (!existingRecord) {
        try {
          // Tentar encontrar registros antigos pelos títulos parciais conhecidos
          if (item.slug === 'verificacao-online-numeracao') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Verificação online de numeração"',
            )
          } else if (item.slug === 'lgpd-fase-2') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "LGPD fase 1" || titulo ~ "LGPD Fase 2"',
            )
          } else if (item.slug === 'faturamento-os-somente-leitura') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Faturamento a partir de OS"',
            )
          } else if (item.slug === 'biparticao-nfe-nfse') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Faturamento com produtos E serviços" || titulo ~ "DUAS notas separadas"',
            )
          } else if (item.slug === 'rejeicao-nao-consome-numero') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "rejeição não consome número"',
            )
          } else if (item.slug === 'verificacao-combinados') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "regras/decisões combinadas são verificadas"',
            )
          } else if (item.slug === 'estoque-entradas-reais') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Estoque: contabilizar apenas itens" || titulo ~ "itens que entraram de fato"',
            )
          } else if (item.slug === 'estoque-multi-local') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Estoque multi-local"',
            )
          } else if (item.slug === 'geolocalizacao-enderecos') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Geolocalização automática" || titulo ~ "Coordenadas automáticas"',
            )
          } else if (item.slug === 'fluxo-ponto-jornada') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Fluxo de ponto" || titulo ~ "Fluxo do ponto"',
            )
          } else if (item.slug === 'exclusao-rogerio-provisionamento') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Rogério Delfrate não entra" || titulo ~ "Rogério Delfrate excluído"',
            )
          } else if (item.slug === 'ordenacao-menu') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Menu lateral" || titulo ~ "Menu: Dashboard fixo"',
            )
          } else if (item.slug === 'dashboards-quatro') {
            existingRecord = app.findFirstRecordByFilter(
              'combined_rules',
              'titulo ~ "Dashboards divididos em 4"',
            )
          }
        } catch (e2) {
          existingRecord = null
        }
      }

      if (existingRecord) {
        existingRecord.set('slug', item.slug)
        existingRecord.set('titulo', item.titulo)
        existingRecord.set('descricao', item.descricao)
        existingRecord.set('status', item.status)
        existingRecord.set('observacao_pendente', item.observacao_pendente)
        existingRecord.set('categoria', item.categoria)
        existingRecord.set('ordem', item.ordem)
        existingRecord.set('data_registro', item.data_registro)
        existingRecord.set('data_ultima_atualizacao', item.data_ultima_atualizacao)
        app.save(existingRecord)
      } else {
        const newRec = new Record(col, {
          slug: item.slug,
          titulo: item.titulo,
          descricao: item.descricao,
          status: item.status,
          observacao_pendente: item.observacao_pendente,
          categoria: item.categoria,
          ordem: item.ordem,
          data_registro: item.data_registro,
          data_ultima_atualizacao: item.data_ultima_atualizacao,
        })
        app.save(newRec)
      }
    }
  },
  (app) => {
    // Reversão segura
  },
)
