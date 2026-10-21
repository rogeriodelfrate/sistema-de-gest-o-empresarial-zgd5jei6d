migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const newRules = [
      {
        slug: 'frota-tolerancia-distancia-500m',
        titulo: 'Tolerância de 500 metros no registro de início de trajeto da frota',
        descricao:
          'No registro de início de trajeto em veículo da empresa, a distância entre a localização atual/estacionamento e o local da última parada considera até 500 metros como raio aceitável de tolerância. Dentro deste limite de 500 metros, não é exigida justificativa de divergência de localização ao condutor.',
        categoria: 'Operacional & Frota',
        status: 'ativo',
        ordem: 19,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Regra atualizada de 150m para 500m conforme decisão do proprietário Rogério Delfrate para atender estacionamentos em vias públicas e vagas distantes.',
      },
      {
        slug: 'frota-motivo-estacionamento-distante',
        titulo: 'Motivo fixo "Estacionamento distante" para divergência de endereço',
        descricao:
          'Inclusão da opção "Estacionamento distante" na lista de motivos obrigatórios de divergência de localização ao iniciar trajeto fora do raio de tolerância (ao lado de Uso por outra equipe, Uso particular, Remoção por guincho, Erro de apontamento, Falha do aplicativo e Outro).',
        categoria: 'Operacional & Frota',
        status: 'ativo',
        ordem: 20,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Mantido o padrão de histórico e rastreabilidade com justificativa estrita no diário de bordo.',
      },
      {
        slug: 'dashboard-operacional-relatorio-enderecos-fora',
        titulo: 'Relatório de Endereços Fora do Previsto por Viatura no Dashboard Operacional',
        descricao:
          'Disponibilização de widget e relatório consolidado no Dashboard Operacional para auditoria de eventos com localização divergente (início fora do raio de 500m ou chegada com divergência), agrupado por viatura com contagem de ocorrências e filtro por período selecionável (datas de início e fim).',
        categoria: 'Operacional & Frota',
        status: 'ativo',
        ordem: 21,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Visível aos perfis com acesso ao Dashboard Operacional / Frota (Admin, Gestor, Coordenador, Supervisor).',
      },
      {
        slug: 'frota-registro-avaria-sinistro-terceiros',
        titulo: 'Registro de Avaria com Motivo Sinistro, Pessoas e Veículos Envolvidos',
        descricao:
          'Ampliação do checklist de avaria com o motivo/tipo "Sinistro / Acidente" e campos estruturados para cadastro dinâmico de múltiplas pessoas envolvidas (nome, número de documento, CNH e telefone) e múltiplos veículos envolvidos de terceiros (modelo e placa), preservando fotos e descrições.',
        categoria: 'Operacional & Frota',
        status: 'ativo',
        ordem: 22,
        data_registro: new Date().toISOString().slice(0, 10),
        data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
        observacao_pendente:
          'Garante subsídio completo para acionamento de seguradoras, boletins de ocorrência e ressarcimentos.',
      },
    ]

    for (const rule of newRules) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${rule.slug}"`)
        if (existing) {
          existing.set('titulo', rule.titulo)
          existing.set('descricao', rule.descricao)
          existing.set('categoria', rule.categoria)
          existing.set('status', rule.status)
          existing.set('ordem', rule.ordem)
          existing.set('observacao_pendente', rule.observacao_pendente)
          existing.set('data_ultima_atualizacao', rule.data_ultima_atualizacao)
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
    const slugs = [
      'frota-tolerancia-distancia-500m',
      'frota-motivo-estacionamento-distante',
      'dashboard-operacional-relatorio-enderecos-fora',
      'frota-registro-avaria-sinistro-terceiros',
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
