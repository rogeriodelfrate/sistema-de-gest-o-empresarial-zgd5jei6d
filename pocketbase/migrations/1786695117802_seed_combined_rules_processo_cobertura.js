// Registro de 4 regras no painel Combinados (combined_rules) — fonte canônica das regras de negócio.
// Idempotente: insere SOMENTE se o slug ainda não existir; nunca altera regras existentes.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const agora = new Date().toISOString()

    const regras = [
      {
        slug: 'tarefa-cabe-na-rodada',
        categoria: 'Processo / Gestão',
        titulo: 'Toda tarefa cabe na rodada — nenhuma rodada termina sem concluir',
        descricao:
          'Regra permanente de execução: cada tarefa delegada deve caber inteira dentro da rodada; dividir atividades em pequenas tarefas (uma peça por rodada); nenhuma rodada pode terminar sem ter concluído a tarefa; nunca encerrar com build quebrado. Objetivo: otimizar tempo e dinheiro do usuário. Definida pelo usuário em 19/11/2026.',
        ordem: 40,
      },
      {
        slug: 'prova-obrigatoria-antes-de-pronto',
        categoria: 'Processo / Gestão',
        titulo: 'Prova obrigatória antes de dizer pronto — nunca prometer sem prova',
        descricao:
          "Regra permanente do usuário: NUNCA dizer 'está tudo certo / agora só falta' — status só com prova concreta (simulação de payload com dados reais respondendo valido=true no backend implantado, log ou dado real do banco). Se deu errado, está errado; parar de prometer e provar. Prova obrigatória antes de qualquer 'pronto'.",
        ordem: 41,
      },
      {
        slug: 'cobertura-layouts-nativos-perfis',
        categoria: 'Comercial',
        titulo:
          'Cobertura: layouts Protege e Ready gerados nativamente a partir de perfis de parceira',
        descricao:
          'Os documentos de Cobertura são gerados NATIVAMENTE pelo sistema (nunca a partir de modelos .docx enviados): layouts Protege (coberturaProtegeNativo.ts) e Ready/Redy (cabeçalho vermelho E00041) a partir dos Perfis de Empresa Parceira (coleção parceiro_perfis, card em Configurações → Empresa, um perfil por empresa vinculado ao seu layout via campo layouts multi-select). Dados do perfil (nome, CNPJ, endereço, contato, logomarca, assinatura) + cliente e valores da proposta. Validade fixa 30 dias; número da proposta é o informado no momento de gerar; nome/CNPJ/endereço apenas sob o logo, rodapé só contatos; sem fallback para RD ENGENHARIA.',
        ordem: 42,
      },
      {
        slug: 'rsfti-excluido-definitivo-modelo-substituido-excluido',
        categoria: 'Comercial',
        titulo:
          'RSFTI excluído em definitivo — modelo substituído = arquivo antigo excluído do projeto',
        descricao:
          'O layout RSFTI de Cobertura foi excluído em definitivo a pedido do usuário (20/11/2026): não reimplementar, não recriar, não aparecer no modal — só Protege e Ready. Regra geral permanente: quando o usuário manda um modelo novo para USAR, o modelo antigo é EXCLUÍDO do projeto (nunca deixado ao lado); o gerador não pode nunca voltar a ler modelo descartado.',
        ordem: 43,
      },
    ]

    for (const r of regras) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${r.slug}"`)
        if (existing) {
          // Já existe: não alterar nada (idempotência sem tocar nas regras existentes).
          continue
        }
      } catch (e) {
        // não encontrado — segue para a criação
      }

      const record = new Record(col, {
        slug: r.slug,
        categoria: r.categoria,
        titulo: r.titulo,
        descricao: r.descricao,
        status: 'ativo',
        ordem: r.ordem,
        data_registro: agora,
        data_ultima_atualizacao: agora,
        observacao_pendente: '',
      })
      app.save(record)
    }
  },
  (app) => {
    const slugs = [
      'tarefa-cabe-na-rodada',
      'prova-obrigatoria-antes-de-pronto',
      'cobertura-layouts-nativos-perfis',
      'rsfti-excluido-definitivo-modelo-substituido-excluido',
    ]
    for (const slug of slugs) {
      try {
        const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
        if (existing) {
          app.delete(existing)
        }
      } catch (e) {
        // no-op
      }
    }
  },
)
