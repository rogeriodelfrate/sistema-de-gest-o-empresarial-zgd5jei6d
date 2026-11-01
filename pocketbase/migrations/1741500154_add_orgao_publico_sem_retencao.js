/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Atualizar o SelectField regime_tributario_tomador em customers para aceitar orgao_publico_sem_retencao
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        const regimeField = col.fields.getByName('regime_tributario_tomador')
        if (regimeField) {
          const currentValues = Array.isArray(regimeField.values) ? regimeField.values.slice() : []
          if (!currentValues.includes('orgao_publico_sem_retencao')) {
            currentValues.push('orgao_publico_sem_retencao')
            regimeField.values = currentValues
            app.save(col)
            console.log(
              '[migration 1741500154] regime_tributario_tomador atualizado com orgao_publico_sem_retencao em customers.',
            )
          }
        }
      }
    } catch (err) {
      console.warn('[migration 1741500154] Erro ao atualizar schema de customers:', err)
    }

    // 2. Registrar no Combinados & Regras
    try {
      const combinedCol = app.findCollectionByNameOrId('combined_rules')
      if (combinedCol) {
        const ruleData = {
          slug: 'orgao-publico-sem-retencao-carta-isencao',
          titulo:
            'Órgão Público sem Retenção: NFS-e sem retenção na fonte e geração automática da Carta de Isenção',
          descricao:
            'Clientes cadastrados na classificação ou regime "Órgão Público sem Retenção" têm comportamento fiscal idêntico ao privado na emissão de NFS-e (nenhuma retenção automática de ISS ou tributos). O sistema gera automaticamente a Carta de Isenção oficial em PDF com o logotipo oficial da RD, nome da instituição/escola, data por extenso da emissão e linhas de assinatura do responsável legal e contador.',
          status: 'ativo',
          categoria: 'Fiscal / Tributário',
          ordem: 32,
          observacao_pendente:
            'Opção Órgão Público sem Retenção adicionada ao cadastro e regras fiscais, com geração da Carta de Isenção no faturamento.',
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
    } catch (err) {
      console.warn('[migration 1741500154] Erro ao semear regra combinada:', err)
    }
  },
  (app) => {
    try {
      const slug = 'orgao-publico-sem-retencao-carta-isencao'
      const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', { slug })
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
