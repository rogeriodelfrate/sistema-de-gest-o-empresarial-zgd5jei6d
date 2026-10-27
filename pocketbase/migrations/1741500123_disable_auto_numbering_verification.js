/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Desligar definitivamente verificacao_automatica_numeracao no singleton fiscal_settings
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        fs.set('verificacao_automatica_numeracao', false)
        // Limpar token da conta para não deixar resíduo de configuração ativa
        fs.set('focus_account_token', '')
        app.save(fs)
        console.log(
          '[migration 1741500123] fiscal_settings atualizado: verificacao_automatica_numeracao=false, focus_account_token limpo.',
        )
      }
    } catch (errFs) {
      console.warn('[migration 1741500123] Falha ao atualizar fiscal_settings:', errFs)
    }

    // 2. Realimentar o painel "Combinados & Regras":
    // Alterar a regra da verificação online de numeração para status SUSPENSO com texto claro da decisão
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      if (!col) {
        console.warn('[migration 1741500123] Coleção combined_rules não encontrada.')
        return
      }

      const now = new Date().toISOString()
      const textoDecisao =
        'Verificação automática de numeração desativada por decisão do usuário em 27/10/2026 — a conferência do próximo número é responsabilidade do usuário antes de cada emissão, em Configurações > Fiscal.'
      const descSuspensa =
        'DESATIVADA DEFINITIVAMENTE: A verificação automática de numeração via Focus NFe / SEFAZ foi suspensa por decisão explícita do usuário em 27/10/2026 (a consulta por destinatário não detecta notas emitidas pelo CNPJ no sistema antigo e a Focus NFe não disponibiliza token alternativo). A conferência sequencial do próximo número (NFS-e e NF-e) é manual antes de cada emissão em Configurações > Fiscal.'

      // Procurar pela regra existente (por slug ou por título conhecido)
      let rule = null
      try {
        rule = app.findFirstRecordByFilter(
          'combined_rules',
          'slug = "verificacao-online-numeracao" || titulo ~ "Verificação online de numeração"',
        )
      } catch (_) {
        rule = null
      }

      if (rule) {
        rule.set('status', 'suspenso')
        rule.set('descricao', descSuspensa)
        rule.set('observacao_pendente', textoDecisao)
        rule.set('data_ultima_atualizacao', now)
        app.save(rule)
        console.log(
          '[migration 1741500123] Regra combinada verificacao-online-numeracao atualizada para SUSPENSO.',
        )
      } else {
        const newRecord = new Record(col)
        newRecord.set('slug', 'verificacao-online-numeracao')
        newRecord.set(
          'titulo',
          'Verificação online de numeração SEFAZ/Prefeitura antes de cada emissão',
        )
        newRecord.set('descricao', descSuspensa)
        newRecord.set('status', 'suspenso')
        newRecord.set('categoria', 'Fiscal')
        newRecord.set('ordem', 1)
        newRecord.set('observacao_pendente', textoDecisao)
        newRecord.set('data_registro', now)
        newRecord.set('data_ultima_atualizacao', now)
        app.save(newRecord)
        console.log('[migration 1741500123] Regra combinada criada com status SUSPENSO.')
      }

      // Atualizar também a regra 'numeracao-notas-manual-settings-focus-timeout-contingencia' caso exista
      try {
        const ruleManual = app.findFirstRecordByFilter(
          'combined_rules',
          'slug = "numeracao-notas-manual-settings-focus-timeout-contingencia"',
        )
        if (ruleManual) {
          ruleManual.set(
            'descricao',
            'A numeração das notas fiscais (Próxima NFS-e serviço e Próxima NF-e materiais) é definida manualmente em Configurações > Fiscal e é a fonte da verdade sequencial (sem verificação prévia automática à Focus/SEFAZ). O usuário confere os números manualmente antes de cada emissão.',
          )
          ruleManual.set(
            'observacao_pendente',
            'Verificação automática de numeração desativada por decisão do usuário em 27/10/2026 — a conferência do próximo número é responsabilidade do usuário antes de cada emissão, em Configurações > Fiscal.',
          )
          ruleManual.set('data_ultima_atualizacao', now)
          app.save(ruleManual)
          console.log('[migration 1741500123] Regra combinada de numeração manual atualizada.')
        }
      } catch (_) {}
    } catch (errRule) {
      console.warn('[migration 1741500123] Falha ao atualizar combined_rules:', errRule)
    }
  },
  (app) => {
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        fs.set('verificacao_automatica_numeracao', true)
        app.save(fs)
      }
    } catch (_) {}
  },
)
