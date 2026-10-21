migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const ruleData = {
      slug: 'frota-avarias-sinistros-anexos-documentos',
      titulo:
        'Avarias e sinistros comportam anexos de documentos (BO, orçamentos, vistoria, laudos, comprovantes)',
      descricao:
        'Avarias e sinistros comportam anexos de documentos (BO, orçamentos de reparo e peças, relatórios de vistoria/perícia, laudos da seguradora e comprovantes de pagamento/indenização) com suporte a arquivos PDF, imagens e documentos Word até 20MB cada, permitindo visualização e download na linha do tempo da viatura (diário de bordo) e gestão na Ficha do Sinistro.',
      categoria: 'Frota & Veículos',
      status: 'ativo',
      ordem: 21,
      data_registro: new Date().toISOString().slice(0, 10),
      data_ultima_atualizacao: new Date().toISOString().slice(0, 10),
      observacao_pendente:
        'Indicador de quantidade de anexos visível no Diário de Bordo (VehicleTimelineView) e no Relatório de Pendências de Sinistros (SinistroPendenciasCard), com links diretos para visualização e download via PocketBase.',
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
        'slug = "frota-avarias-sinistros-anexos-documentos"',
      )
      if (existing) {
        app.delete(existing)
      }
    } catch (e) {
      // no-op
    }
  },
)
