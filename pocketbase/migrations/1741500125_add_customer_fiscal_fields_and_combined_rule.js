/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Atualizar a coleção customers com os dois campos novos
    const col = app.findCollectionByNameOrId('customers')
    if (col) {
      if (!col.fields.getByName('tipo_contribuinte_icms')) {
        col.fields.add(
          new SelectField({
            name: 'tipo_contribuinte_icms',
            required: false,
            values: ['contribuinte', 'isento', 'nao_contribuinte'],
            maxSelect: 1,
          }),
        )
      }

      if (!col.fields.getByName('regime_tributario_tomador')) {
        col.fields.add(
          new SelectField({
            name: 'regime_tributario_tomador',
            required: false,
            values: [
              'empresa_lucro_real',
              'empresa_presumido',
              'simples',
              'orgao_publico',
              'nao_aplicavel',
            ],
            maxSelect: 1,
          }),
        )
      }

      app.save(col)
      console.log(
        '[migration 1741500125] Campos tipo_contribuinte_icms e regime_tributario_tomador adicionados a customers.',
      )
    }

    // 2. Backfill idempotente nos clientes existentes
    try {
      const customers = app.findRecordsByFilter('customers', '1 = 1', '', 500, 0)
      let backfilledCount = 0

      for (let i = 0; i < customers.length; i++) {
        const cust = customers[i]
        let changed = false

        const currentTipoContr = cust.getString('tipo_contribuinte_icms')
        const currentRegime = cust.getString('regime_tributario_tomador')
        const semIe = cust.getBool('sem_ie')
        const ie = (cust.getString('inscricao_estadual') || '').trim()

        if (!currentTipoContr) {
          if (semIe) {
            cust.set('tipo_contribuinte_icms', 'nao_contribuinte')
            changed = true
          } else if (ie && !semIe) {
            cust.set('tipo_contribuinte_icms', 'contribuinte')
            changed = true
          } else {
            cust.set('tipo_contribuinte_icms', 'nao_contribuinte')
            changed = true
          }
        }

        if (!currentRegime) {
          cust.set('regime_tributario_tomador', 'nao_aplicavel')
          changed = true
        }

        if (changed) {
          app.save(cust)
          backfilledCount++
        }
      }
      console.log(
        `[migration 1741500125] Backfill de clientes concluído (${backfilledCount} registros atualizados).`,
      )
    } catch (bfErr) {
      console.warn('[migration 1741500125] Erro ao realizar backfill em customers:', bfErr)
    }

    // 3. Semear regra no Combinados & Regras
    try {
      const combinedCol = app.findCollectionByNameOrId('combined_rules')
      if (combinedCol) {
        const ruleData = {
          slug: 'emissao-decide-pela-lei-cadastro-cliente-icms-regime-tomador',
          titulo:
            'A emissão fiscal decide pela lei a partir do cadastro do cliente (tipo de contribuinte ICMS e regime tributário do tomador)',
          descricao:
            'A emissão fiscal avalia o perfil tributário do tomador gravado em seu cadastro: cliente não contribuinte em operação interestadual gera DIFAL (partilha de ICMS consumidor final); contribuinte do ICMS aplica alíquota interestadual direta (12%) sem DIFAL; tomador órgão público retém ISS na NFS-e conforme legislação municipal; e faturamento para dentro do estado preserva as regras estaduais vigentes. O usuário nunca precisa pesquisar alíquotas ou regras tributárias manualmente.',
          status: 'ativo',
          categoria: 'Fiscal / Tributário',
          ordem: 31,
          observacao_pendente:
            'Campos tipo_contribuinte_icms e regime_tributario_tomador no cadastro de clientes, integrados em classifyFiscal e route_provider_emit.',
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
          console.log('[migration 1741500125] Regra combinada atualizada:', ruleData.slug)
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
          console.log('[migration 1741500125] Regra combinada criada:', ruleData.slug)
        }
      }
    } catch (combErr) {
      console.warn('[migration 1741500125] Erro ao semear regra combinada:', combErr)
    }
  },
  (app) => {
    // Reverter campos de customers se necessário
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        col.fields.removeByName('tipo_contribuinte_icms')
        col.fields.removeByName('regime_tributario_tomador')
        app.save(col)
      }
    } catch (_) {}

    try {
      const slug = 'emissao-decide-pela-lei-cadastro-cliente-icms-regime-tomador'
      const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', { slug })
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
