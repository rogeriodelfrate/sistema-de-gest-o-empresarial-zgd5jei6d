migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const ruleData = {
      slug: 'redesenho-mobile-ergonomia-propostas',
      titulo:
        'Redesenho mobile: mudança de ergonomia apenas — estrutura, formato da proposta impressa e telas desktop preservados',
      descricao:
        'Ajuste de ergonomia mobile-first no celular (PWA): substituição de tabelas largas por cards verticais em coluna única com alvos de toque grandes (mínimo 44-48px), inputs/selects com altura confortável, steppers e botão de ação principal fixo no rodapé. A estrutura e formato atuais do sistema permanecem exatamente como estão, telas de desktop (≥1024px) permanecem intactas, a proposta impressa/PDF não é alterada e campos fiscais/NCM não poluem a visualização comercial mobile de itens.',
      categoria: 'Ergonomia & Mobile',
      status: 'ativo',
      ordem: 22,
      data_registro: new Date().toISOString().slice(0, 10),
      data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
      observacao_pendente:
        'Aplicado no módulo de Propostas & Orçamentos (listagem e formulário de elaboração) com componentes utilitários reutilizáveis documentados no código para futura extensão aos demais módulos (clientes, OS, estoque, frota).',
    }

    try {
      const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${ruleData.slug}"`)
      if (existing) {
        existing.set('titulo', ruleData.titulo)
        existing.set('descricao', ruleData.descricao)
        existing.set('categoria', ruleData.categoria)
        existing.set('status', ruleData.status)
        existing.set('ordem', ruleData.ordem)
        existing.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
        existing.set('observacao_pendente', ruleData.observacao_pendente)
        app.save(existing)
      } else {
        const record = new Record(col, ruleData)
        app.save(record)
      }
    } catch (e) {
      const record = new Record(col, ruleData)
      app.save(record)
    }
  },
  (app) => {
    try {
      const existing = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "redesenho-mobile-ergonomia-propostas"',
      )
      if (existing) {
        app.delete(existing)
      }
    } catch (e) {
      // no-op
    }
  },
)
