migrate(
  (app) => {
    // 1. Campo em products: 'nao_movimentar_estoque' (Memória de itens: não dar entrada no estoque)
    const colProducts = app.findCollectionByNameOrId('products')
    if (!colProducts.fields.getByName('nao_movimentar_estoque')) {
      colProducts.fields.add(new BoolField({ name: 'nao_movimentar_estoque' }))
      app.save(colProducts)
    }

    // 2. Campos em inbound_invoices para rastreamento, manifestação e auditoria de automação
    const colInbound = app.findCollectionByNameOrId('inbound_invoices')
    if (!colInbound.fields.getByName('manifestacao_tipo')) {
      colInbound.fields.add(new TextField({ name: 'manifestacao_tipo' }))
    }
    if (!colInbound.fields.getByName('manifestacao_status')) {
      colInbound.fields.add(new TextField({ name: 'manifestacao_status' }))
    }
    if (!colInbound.fields.getByName('manifestacao_data')) {
      colInbound.fields.add(new TextField({ name: 'manifestacao_data' }))
    }
    if (!colInbound.fields.getByName('manifestacao_protocolo')) {
      colInbound.fields.add(new TextField({ name: 'manifestacao_protocolo' }))
    }
    if (!colInbound.fields.getByName('manifestacao_motivo')) {
      colInbound.fields.add(new TextField({ name: 'manifestacao_motivo' }))
    }
    if (!colInbound.fields.getByName('regras_aplicadas_json')) {
      colInbound.fields.add(new JSONField({ name: 'regras_aplicadas_json' }))
    }
    if (!colInbound.fields.getByName('status_automacao')) {
      colInbound.fields.add(new TextField({ name: 'status_automacao' }))
    }
    if (!colInbound.fields.getByName('audit_log_json')) {
      colInbound.fields.add(new JSONField({ name: 'audit_log_json' }))
    }
    app.save(colInbound)

    // 3. Configurações de regras em fiscal_settings:
    // auto_manifestacao_nfe: bool
    // auto_entrada_financeiro: bool
    // auto_entrada_estoque: bool
    // ultimos_resultados_automacao_json: json
    const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
    if (!colFiscal.fields.getByName('auto_manifestacao_nfe')) {
      colFiscal.fields.add(new BoolField({ name: 'auto_manifestacao_nfe' }))
    }
    if (!colFiscal.fields.getByName('auto_entrada_financeiro')) {
      colFiscal.fields.add(new BoolField({ name: 'auto_entrada_financeiro' }))
    }
    if (!colFiscal.fields.getByName('auto_entrada_estoque')) {
      colFiscal.fields.add(new BoolField({ name: 'auto_entrada_estoque' }))
    }
    if (!colFiscal.fields.getByName('ultimos_resultados_automacao_json')) {
      colFiscal.fields.add(new JSONField({ name: 'ultimos_resultados_automacao_json' }))
    }
    app.save(colFiscal)

    // Garantir que o singleton tenha valores padrões iniciais
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        // Deixar desativadas por padrão até que o usuário acione
        if (
          fs.get('auto_manifestacao_nfe') === null ||
          fs.get('auto_manifestacao_nfe') === undefined
        ) {
          fs.set('auto_manifestacao_nfe', false)
        }
        if (
          fs.get('auto_entrada_financeiro') === null ||
          fs.get('auto_entrada_financeiro') === undefined
        ) {
          fs.set('auto_entrada_financeiro', false)
        }
        if (
          fs.get('auto_entrada_estoque') === null ||
          fs.get('auto_entrada_estoque') === undefined
        ) {
          fs.set('auto_entrada_estoque', false)
        }
        app.save(fs)
      }
    } catch (_) {}
  },
  (app) => {
    // down: safe no-op or field removal if needed
  },
)
