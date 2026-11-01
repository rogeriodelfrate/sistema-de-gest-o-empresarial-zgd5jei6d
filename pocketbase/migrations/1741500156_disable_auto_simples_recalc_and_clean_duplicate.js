migrate(
  (app) => {
    // 1. Remover registro duplicado acidental criado pelo cron com singleton_key = 'only'
    try {
      const duplicate = app.findFirstRecordByData('pricing_settings', 'singleton_key', 'only')
      if (duplicate) {
        app.delete(duplicate)
        console.log(
          '[migracao] Registro duplicado singleton_key="only" removido de pricing_settings.',
        )
      }
    } catch (_) {
      // Nenhum registro encontrado ou já removido (idempotente)
    }

    // 2. Adicionar campo simples_recalculo_automatico em pricing_settings (desligado por padrão)
    try {
      const pricingCol = app.findCollectionByNameOrId('pricing_settings')
      if (!pricingCol.fields.getByName('simples_recalculo_automatico')) {
        pricingCol.fields.add(new BoolField({ name: 'simples_recalculo_automatico' }))
        app.save(pricingCol)
        console.log('[migracao] Campo simples_recalculo_automatico adicionado a pricing_settings.')
      }

      // Garantir que o registro singleton default tenha o campo desligado (false)
      const defaultRec = app.findFirstRecordByData('pricing_settings', 'singleton_key', 'default')
      if (defaultRec) {
        defaultRec.set('simples_recalculo_automatico', false)
        app.save(defaultRec)
      }
    } catch (err) {
      console.warn(
        '[migracao] Aviso ao configurar simples_recalculo_automatico em pricing_settings:',
        err,
      )
    }
  },
  (app) => {
    try {
      const pricingCol = app.findCollectionByNameOrId('pricing_settings')
      const field = pricingCol.fields.getByName('simples_recalculo_automatico')
      if (field) {
        pricingCol.fields.removeByName('simples_recalculo_automatico')
        app.save(pricingCol)
      }
    } catch (_) {}
  },
)
