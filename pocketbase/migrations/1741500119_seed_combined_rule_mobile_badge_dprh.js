/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1741500119] Coleção combined_rules não encontrada.')
      return
    }

    const ruleData = {
      slug: 'badges-menu-mobile-contagem-reativa-acervo-dprh',
      titulo:
        'Badges do menu mobile em DP/RH refletem o acervo total ativo (aprovados e pendentes contam, sem zerar pós-aprovação)',
      descricao:
        'Os badges numéricos de contagem no menu mobile /inicio (bloco Administrativo e submódulos DP/RH: medical_certificates e employee_documents) refletem a totalidade de documentos/atestados ativos no acervo, permitindo ao gestor e ao colaborador visualizar o volume real sem que o contador zere ao ter o atestado ou documento aprovado/visto. Onde o indicador expressar fila de ação gerencial (como atestados aguardando análise), discrimina-se a pendência sem apagar o histórico aprovado.',
      status: 'ativo',
      categoria: 'DP / RH & Menu Mobile',
      ordem: 31,
      observacao_pendente:
        'Implementado na v0.0.371: leitura consolidada em tempo real de medical_certificates e employee_documents com atualização no carregamento e ao retornar à tela.',
    }

    const now = new Date().toISOString()

    try {
      let existing = null
      try {
        existing = app.findFirstRecordByFilter(
          'combined_rules',
          'slug = {:slug} || titulo = {:titulo}',
          {
            slug: ruleData.slug,
            titulo: ruleData.titulo,
          },
        )
      } catch (_) {
        existing = null
      }

      if (existing) {
        existing.set('slug', ruleData.slug)
        existing.set('titulo', ruleData.titulo)
        existing.set('descricao', ruleData.descricao)
        existing.set('status', ruleData.status)
        existing.set('categoria', ruleData.categoria)
        existing.set('ordem', ruleData.ordem)
        existing.set('observacao_pendente', ruleData.observacao_pendente)
        existing.set('data_ultima_atualizacao', now)
        app.save(existing)
        console.log('[migration 1741500119] Regra combinada atualizada:', ruleData.slug)
      } else {
        const record = new Record(col)
        record.set('slug', ruleData.slug)
        record.set('titulo', ruleData.titulo)
        record.set('descricao', ruleData.descricao)
        record.set('status', ruleData.status)
        record.set('categoria', ruleData.categoria)
        record.set('ordem', ruleData.ordem)
        record.set('observacao_pendente', ruleData.observacao_pendente)
        record.set('data_registro', now)
        record.set('data_ultima_atualizacao', now)
        app.save(record)
        console.log('[migration 1741500119] Regra combinada criada:', ruleData.slug)
      }
    } catch (err) {
      console.warn('[migration 1741500119] Falha ao processar regra ' + ruleData.slug + ':', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', {
        slug: 'badges-menu-mobile-contagem-reativa-acervo-dprh',
      })
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
