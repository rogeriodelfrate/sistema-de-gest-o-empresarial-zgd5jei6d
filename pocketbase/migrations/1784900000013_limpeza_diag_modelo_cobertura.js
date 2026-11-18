/**
 * v0.0.689 — LIMPEZA do diagnóstico de investigação do modelo Protege:
 * remove a collection temporária diag_modelo_cobertura (criada pela
 * migration 1784900000012 apenas para inspecionar o XML do modelo) e
 * quaisquer registros-chunk que tenham sobrado dela.
 *
 * Idempotente: em banco sem a collection, é no-op. Não toca em nenhum dado
 * de negócio (propostas, coberturas, fiscal_settings ficam intactos).
 */
migrate(
  (app) => {
    const TAG = 'LIMPEZA_DIAG_COBERTURA'
    try {
      app.delete(app.findCollectionByNameOrId('diag_modelo_cobertura'))
      console.log(`${TAG}: collection diag_modelo_cobertura removida`)
    } catch (err) {
      console.log(
        `${TAG}: diag_modelo_cobertura já não existe (no-op): ${String(err).slice(0, 120)}`,
      )
    }
  },
  (app) => {},
)
