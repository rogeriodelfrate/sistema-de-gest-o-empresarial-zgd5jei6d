/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        let changed = false
        const fieldsToAdd = ['nota_email_2', 'nota_email_3', 'nota_email_4', 'nota_email_5']

        for (let i = 0; i < fieldsToAdd.length; i++) {
          const fieldName = fieldsToAdd[i]
          if (!col.fields.getByName(fieldName)) {
            col.fields.add(new TextField({ name: fieldName }))
            changed = true
          }
        }

        if (changed) {
          app.save(col)
          console.log(
            '[migration 1741500155] Campos nota_email_2 a nota_email_5 adicionados a customers.',
          )
        }
      }
    } catch (err) {
      console.warn(
        '[migration 1741500155] Erro ao adicionar campos de emails de nota fiscal em customers:',
        err,
      )
    }

    // Registrar no Combinados & Regras
    try {
      const combinedCol = app.findCollectionByNameOrId('combined_rules')
      if (combinedCol) {
        const ruleData = {
          slug: 'multiplos-emails-envio-notas-fiscais',
          titulo: 'Múltiplos E-mails de Envio de Notas Fiscais (até 5 contatos simultâneos)',
          descricao:
            'O cadastro de clientes permite configurar até 5 e-mails para envio de documentos fiscais (E-mail 1 Principal + E-mails 2 a 5 Adicionais). Todo envio de nota fiscal eletrônica (manual ou automatizado) encaminha o DANFE/NFS-e para todos os e-mails preenchidos simultaneamente (E-mail principal em "Para" e e-mails secundários em cópia "Cc"), ignorando campos vazios.',
          status: 'ativo',
          categoria: 'Fiscal / Tributário',
          ordem: 33,
          observacao_pendente:
            'Até 5 e-mails simultâneos de envio de notas fiscais ativos no cadastro e disparos de notas fiscais.',
        }

        const now = new Date().toISOString()
        let existing = null
        try {
          existing = app.findFirstRecordByFilter(
            'combined_rules',
            'slug = {:slug} || titulo = {:titulo}',
            { slug: ruleData.slug, titulo: ruleData.titulo },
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
    } catch (err) {
      console.warn('[migration 1741500155] Erro ao semear regra combinada:', err)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        col.fields.removeByName('nota_email_2')
        col.fields.removeByName('nota_email_3')
        col.fields.removeByName('nota_email_4')
        col.fields.removeByName('nota_email_5')
        app.save(col)
      }
    } catch (_) {}
  },
)
