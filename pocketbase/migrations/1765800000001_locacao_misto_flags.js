/// <reference path="../pb_data/types.d.ts" />
// v0.0.624+ / Rodada 1 — Contratos mistos, precificação de locação e flags de cobrança.
// ESTRUTURAL E IDEMPOTENTE: apenas CRIA campos novos (nada de dados existentes é alterado).
migrate(
  (app) => {
    // 1) contracts.componentes_json — componentes do contrato Misto (principal + adicionais)
    try {
      const contracts = app.findCollectionByNameOrId('contracts')
      if (!contracts.fields.getByName('componentes_json')) {
        contracts.fields.add(
          new Field({
            name: 'componentes_json',
            type: 'json',
            required: false,
            maxSize: 2000000,
          }),
        )
        app.save(contracts)
      }
    } catch (e) {
      console.log('[mig locacao-misto] contracts:', e)
    }

    // 2) products.recorrente — flag de serviço recorrente (cobrança mensal)
    try {
      const products = app.findCollectionByNameOrId('products')
      if (!products.fields.getByName('recorrente')) {
        products.fields.add(
          new Field({
            name: 'recorrente',
            type: 'bool',
            required: false,
          }),
        )
        app.save(products)
      }
    } catch (e) {
      console.log('[mig locacao-misto] products:', e)
    }

    // 3) pricing_settings.locacao_indices — índices da fórmula PL=(PV×índice)/(Prazo/2) por prazo
    //    (sem seed de dados: defaults ficam no frontend, nada existente é tocado)
    try {
      const pricing = app.findCollectionByNameOrId('pricing_settings')
      if (!pricing.fields.getByName('locacao_indices')) {
        pricing.fields.add(
          new Field({
            name: 'locacao_indices',
            type: 'json',
            required: false,
            maxSize: 2000000,
          }),
        )
        app.save(pricing)
      }
    } catch (e) {
      console.log('[mig locacao-misto] pricing_settings:', e)
    }
  },
  (app) => {
    // Rollback: remove apenas os campos criados nesta migração
    try {
      const contracts = app.findCollectionByNameOrId('contracts')
      if (contracts.fields.getByName('componentes_json')) {
        contracts.fields.removeByName('componentes_json')
        app.save(contracts)
      }
    } catch (e) {
      console.log('[mig rollback] contracts:', e)
    }
    try {
      const products = app.findCollectionByNameOrId('products')
      if (products.fields.getByName('recorrente')) {
        products.fields.removeByName('recorrente')
        app.save(products)
      }
    } catch (e) {
      console.log('[mig rollback] products:', e)
    }
    try {
      const pricing = app.findCollectionByNameOrId('pricing_settings')
      if (pricing.fields.getByName('locacao_indices')) {
        pricing.fields.removeByName('locacao_indices')
        app.save(pricing)
      }
    } catch (e) {
      console.log('[mig rollback] pricing_settings:', e)
    }
  },
)
