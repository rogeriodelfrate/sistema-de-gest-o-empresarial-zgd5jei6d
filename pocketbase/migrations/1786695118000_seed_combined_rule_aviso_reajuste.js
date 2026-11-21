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
        slug: 'aviso-reajuste-contratos-ultimo-mes-vigencia',
        categoria: 'Contratos',
        titulo:
          'Aviso de reajuste no último mês de vigência + módulo de reajuste (competência mês-1)',
        descricao:
          'MÓDULO DE REAJUSTE (v0.0.731): contratos com periodo_reajuste ≠ Nenhum são reajustados pelo índice gravado (indice_reajuste) sobre o valor vigente, arredondado ao centavo. COMPETÊNCIA (palavra do usuário, 21/11): o pagamento refere-se sempre ao mês anterior — em dezembro o cliente paga novembro, em janeiro paga dezembro (ainda na vigência) e o REAJUSTE entra com competência no 1º mês do novo ciclo (mês seguinte à vigência) e é cobrado no MÊS SEGUINTE à competência: cobrança em FEVEREIRO de competência JANEIRO. AVISO (quando o envio automático for ativado): no ÚLTIMO mês de emissão da vigência, enviar "Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice (índice do contrato), no percentual de (alíquota)%." — o percentual é buscado automaticamente no último dia do mês final da vigência. O envio automático NÃO está ativado: a lógica fica pronta, sem disparar e-mails reais. Vale para TODOS os contratos, nada amarrado a contrato específico.',
        ordem: 45,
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
    const slug = 'aviso-reajuste-contratos-ultimo-mes-vigencia'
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
