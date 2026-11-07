/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Atualizar regras de product_brands
    try {
      const brandsCol = app.findCollectionByNameOrId('product_brands')
      if (brandsCol) {
        brandsCol.listRule = '@request.auth.id != ""'
        brandsCol.viewRule = '@request.auth.id != ""'
        app.save(brandsCol)
      }
    } catch (err) {
      console.log('Aviso ao atualizar regras de product_brands:', err)
    }

    // 2. Atualizar regras de product_manufacturers
    try {
      const mfsCol = app.findCollectionByNameOrId('product_manufacturers')
      if (mfsCol) {
        mfsCol.listRule = '@request.auth.id != ""'
        mfsCol.viewRule = '@request.auth.id != ""'
        app.save(mfsCol)
      }
    } catch (err) {
      console.log('Aviso ao atualizar regras de product_manufacturers:', err)
    }
  },
  (app) => {
    // Reverter não é estritamente necessário bloquear list/view, mas mantemos idempotência
    try {
      const brandsCol = app.findCollectionByNameOrId('product_brands')
      if (brandsCol) {
        brandsCol.listRule = null
        brandsCol.viewRule = null
        app.save(brandsCol)
      }
    } catch (_) {}

    try {
      const mfsCol = app.findCollectionByNameOrId('product_manufacturers')
      if (mfsCol) {
        mfsCol.listRule = null
        mfsCol.viewRule = null
        app.save(mfsCol)
      }
    } catch (_) {}
  },
)
