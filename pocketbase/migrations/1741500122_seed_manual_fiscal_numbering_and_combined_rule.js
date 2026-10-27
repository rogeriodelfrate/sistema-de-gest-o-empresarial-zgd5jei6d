/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Semear numeração manual em fiscal_settings (NFS-e: 1608, NF-e: 24690)
    // Última nota anterior de serviços: 1607 -> Próxima: 1608
    // Última nota anterior de materiais: 24689 -> Próxima: 24690
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        fs.set('proximo_numero_nfse', 1608)
        fs.set('ultimo_numero_nfse_autorizado', 1607)
        fs.set('serie_nfse', '1')
        fs.set('proximo_numero_nfe', 24690)
        fs.set('ultimo_numero_nfe_autorizado', 24689)
        fs.set('serie_nfe', '1')
        app.save(fs)
        console.log(
          '[migration 1741500122] Numeração fiscal semeada: NFS-e próximo=1608 (último 1607), NF-e próximo=24690 (último 24689).',
        )
      }
    } catch (errFs) {
      console.warn('[migration 1741500122] Falha ao atualizar fiscal_settings:', errFs)
    }

    // 2. Realimentação do painel "Combinados & Regras" com status ATIVO
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      if (!col) {
        console.warn('[migration 1741500122] Coleção combined_rules não encontrada.')
        return
      }

      const ruleData = {
        slug: 'numeracao-notas-manual-settings-focus-timeout-contingencia',
        titulo:
          'Numeração de notas definida manualmente em Configurações > Fiscal com consulta Focus e contingência',
        descricao:
          'A numeração das notas fiscais (Próxima NFS-e serviço e Próxima NF-e materiais) é definida manualmente em Configurações > Fiscal e é a fonte da verdade sequencial (sem bloqueio por histórico interno do sistema). No momento da emissão, a consulta de verificação à Focus NFe possui timeout de 10s e no máximo 1 repetição; caso a Focus não confirme outro número ou demore a responder, a emissão segue normalmente com a numeração configurada no sistema, sem travar em loop de consulta nem empurra-empurra.',
        status: 'ativo',
        categoria: 'Fiscal / Faturamento',
        ordem: 34,
        observacao_pendente:
          'Ativo em route_provider_emit.js (timeout 10s + 1 retry, segue com número configurado) e SettingsPage/FiscalModule (campos editáveis por Admin/Gestor com semente 1608 NFS-e e 24690 NF-e).',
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
        console.log('[migration 1741500122] Regra combinada atualizada com sucesso:', ruleData.slug)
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
        console.log('[migration 1741500122] Regra combinada criada com sucesso:', ruleData.slug)
      }
    } catch (errRule) {
      console.warn('[migration 1741500122] Falha ao registrar regra em combined_rules:', errRule)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "numeracao-notas-manual-settings-focus-timeout-contingencia"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
