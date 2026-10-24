migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const ruleData = {
      slug: 'redesenho-mobile-ergonomia-ordens-servico',
      titulo:
        'Redesenho mobile: ergonomia mobile-first no módulo de Ordens de Serviço (OS) com cards verticais e preservação de regras operacionais',
      descricao:
        'Extensão do padrão ergonômico mobile aprovado para o módulo de Ordens de Serviço (OS): na visão móvel (<1024px), substituição de tabelas horizontais por cards verticais em coluna única com alvos de toque grandes (≥44px), botão de ação principal fixo no rodapé (Nova OS / Salvar), formulário com inputs e selects de altura confortável (h-11 no mobile / evita zoom no iOS) e steppers ergonômicos de quantidade. Desktop (≥1024px) 100% intacto, layout impresso/PDF preservado com logo oficial, sem exibição fiscal/NCM em visualizações comerciais mobile, e faturamento a partir de OS estritamente somente leitura.',
      categoria: 'Ergonomia & Mobile',
      status: 'ativo',
      ordem: 23,
      data_registro: new Date().toISOString().slice(0, 10),
      data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
      observacao_pendente:
        'Aplicado no módulo de Ordens de Serviço (OS) nas telas ServiceOrdersList e ServiceOrderForm, mantendo todos os fluxos de fotos ao vivo/galeria, assinaturas na tela, apontamentos, negociação de orçamentos e faturamento intactos.',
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
        'slug = "redesenho-mobile-ergonomia-ordens-servico"',
      )
      if (existing) {
        app.delete(existing)
      }
    } catch (e) {
      // no-op
    }
  },
)
