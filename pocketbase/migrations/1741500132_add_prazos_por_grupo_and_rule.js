// pocketbase/migrations/1741500132_add_prazos_por_grupo_and_rule.js
// Adiciona os campos prazos_por_grupo e prazos_agrupamento nas coleções proposals e quotes
// e registra a regra combinada no painel Combinados & Regras

migrate(
  (app) => {
    // 1. Atualizar collection proposals
    const proposalsCol = app.findCollectionByNameOrId('proposals')
    if (proposalsCol) {
      if (!proposalsCol.fields.getByName('prazos_por_grupo')) {
        proposalsCol.fields.add(new JSONField({ name: 'prazos_por_grupo' }))
      }
      if (!proposalsCol.fields.getByName('prazos_agrupamento')) {
        proposalsCol.fields.add(
          new SelectField({
            name: 'prazos_agrupamento',
            values: ['ambiente', 'sistema'],
            maxSelect: 1,
          }),
        )
      }
      app.save(proposalsCol)
    }

    // 2. Atualizar collection quotes
    const quotesCol = app.findCollectionByNameOrId('quotes')
    if (quotesCol) {
      if (!quotesCol.fields.getByName('prazos_por_grupo')) {
        quotesCol.fields.add(new JSONField({ name: 'prazos_por_grupo' }))
      }
      if (!quotesCol.fields.getByName('prazos_agrupamento')) {
        quotesCol.fields.add(
          new SelectField({
            name: 'prazos_agrupamento',
            values: ['ambiente', 'sistema'],
            maxSelect: 1,
          }),
        )
      }
      app.save(quotesCol)
    }

    // 3. Registrar regra combinada
    try {
      const combinedCol = app.findCollectionByNameOrId('combined_rules')
      if (combinedCol) {
        const ruleData = {
          slug: 'proposta-prazo-execucao-separado-ambiente-sistema',
          titulo: 'Prazo de execução da proposta impresso separado por Ambiente ou Sistema',
          descricao:
            'No layout da proposta comercial impressa (documento oficial/PDF), o bloco de Prazo de Execução é apresentado com itens separados por grupo (escolha exclusiva entre Ambiente ou Sistema), sendo o prazo total a soma dos prazos de cada grupo. Foram removidos do impresso os blocos de tempo estimado de execução e estrutura de equipe sugerida, mantendo-se apenas o Prazo de Execução e a Previsão de Início.',
          status: 'ativo',
          categoria: 'Comercial',
          ordem: 33,
          observacao_pendente:
            'Regra ativa: no formulário de edição da proposta, a seção de prazos permite escolher agrupar por Ambiente ou Sistema e preencher o prazo por item. Fallback para prazo_execucao texto único caso não haja grupos.',
        }

        const now = new Date().toISOString()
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
        } else {
          const record = new Record(combinedCol)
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
        }
      }
    } catch (ruleErr) {
      console.warn('[migration 1741500132] Aviso ao registrar regra combinada:', ruleErr)
    }
  },
  (app) => {
    try {
      const proposalsCol = app.findCollectionByNameOrId('proposals')
      if (proposalsCol) {
        if (proposalsCol.fields.getByName('prazos_por_grupo')) {
          proposalsCol.fields.removeByName('prazos_por_grupo')
        }
        if (proposalsCol.fields.getByName('prazos_agrupamento')) {
          proposalsCol.fields.removeByName('prazos_agrupamento')
        }
        app.save(proposalsCol)
      }
    } catch (_) {}

    try {
      const quotesCol = app.findCollectionByNameOrId('quotes')
      if (quotesCol) {
        if (quotesCol.fields.getByName('prazos_por_grupo')) {
          quotesCol.fields.removeByName('prazos_por_grupo')
        }
        if (quotesCol.fields.getByName('prazos_agrupamento')) {
          quotesCol.fields.removeByName('prazos_agrupamento')
        }
        app.save(quotesCol)
      }
    } catch (_) {}
  },
)
