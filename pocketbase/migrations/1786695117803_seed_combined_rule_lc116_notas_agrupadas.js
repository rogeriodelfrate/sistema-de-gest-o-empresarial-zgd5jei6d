// Registro de 1 regra no painel Combinados (combined_rules) — fonte canônica das regras de negócio.
// Idempotente: insere SOMENTE se o slug ainda não existir; nunca altera regras existentes.
// Prova inline contra o banco real (throw-on-failure): após inserir, lê o registro de volta
// e valida categoria/título/descrição/status/ordem exatamente como especificado.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const agora = new Date().toISOString()

    const regras = [
      {
        slug: 'notas-servico-agrupadas-por-codigo-lc116',
        categoria: 'Fiscal',
        titulo: 'Notas de serviço agrupadas por código LC 116',
        descricao:
          'Quando houver propostas ou Ordens de Serviço com códigos de serviço (LC 116) diferentes, gerar notas de serviço DIFERENTES, agrupadas por código, para que não haja notas com códigos divergentes na mesma nota. Cada código LC 116 distinto gera sua própria NFS-e. Vale para todo o sistema (faturas geradas de propostas e de OS, incluindo o hook de cascata e o fluxo de emissão). User decision 20/11.',
        ordem: 44,
      },
    ]

    for (const r of regras) {
      let criada = false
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
      criada = true

      if (criada) {
        // PROVA INLINE: relê o registro gravado e confere campo a campo (throw-on-failure).
        const prova = app.findFirstRecordByFilter('combined_rules', `slug = "${r.slug}"`)
        if (!prova) throw new Error(`PROVA FALHOU: regra ${r.slug} não encontrada após inserção`)
        if (prova.getString('categoria') !== r.categoria)
          throw new Error(
            `PROVA FALHOU ${r.slug}: categoria esperada "${r.categoria}", obtida "${prova.getString('categoria')}"`,
          )
        if (prova.getString('titulo') !== r.titulo)
          throw new Error(`PROVA FALHOU ${r.slug}: titulo divergente`)
        if (prova.getString('descricao') !== r.descricao)
          throw new Error(`PROVA FALHOU ${r.slug}: descricao divergente`)
        if (prova.getString('status') !== 'ativo')
          throw new Error(
            `PROVA FALHOU ${r.slug}: status esperado "ativo", obtido "${prova.getString('status')}"`,
          )
        if (prova.getInt('ordem') !== r.ordem)
          throw new Error(
            `PROVA FALHOU ${r.slug}: ordem esperada ${r.ordem}, obtida ${prova.getInt('ordem')}`,
          )
      }
    }
  },
  (app) => {
    const slug = 'notas-servico-agrupadas-por-codigo-lc116'
    try {
      const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
      if (existing) {
        app.delete(existing)
      }
    } catch (e) {
      // no-op
    }
  },
)
