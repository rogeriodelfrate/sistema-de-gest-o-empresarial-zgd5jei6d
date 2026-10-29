// pocketbase/migrations/1741500130_proposal_optional_system_rule.js
// Migração para registrar a nova regra no painel Combinados & Regras:
// "Itens de proposta podem ser incluídos livremente por ambiente, com sistema opcional conforme o tipo de negociação"

migrate(
  (app) => {
    try {
      const combinedCol = app.findCollectionByNameOrId('combined_rules')
      if (combinedCol) {
        const ruleData = {
          slug: 'proposta-itens-livres-ambiente-sistema-opcional',
          titulo: 'Inclusão livre de itens na proposta por ambiente com sistema opcional',
          descricao:
            'No módulo Comercial (Propostas e Orçamentos), os equipamentos e serviços podem ser incluídos livremente atrelados somente ao ambiente, sendo o vínculo a sistemas opcional conforme a necessidade da negociação. A seleção de sistema é permitida mas nunca obrigatória para a inclusão ou salvamento de itens.',
          status: 'ativo',
          categoria: 'Comercial',
          ordem: 32,
          observacao_pendente:
            'Regra comercial ativa: permite itens diretamente no ambiente ou em sistemas, sem travas de validação e sem quebrar faturamento ou propostas existentes.',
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
          console.log('[migration 1741500130] Regra combinada atualizada:', ruleData.slug)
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
          console.log('[migration 1741500130] Regra combinada criada:', ruleData.slug)
        }
      }
    } catch (combErr) {
      console.warn('[migration 1741500130] Erro ao semear regra combinada:', combErr)
    }
  },
  (app) => {
    try {
      const slug = 'proposta-itens-livres-ambiente-sistema-opcional'
      const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', { slug })
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
