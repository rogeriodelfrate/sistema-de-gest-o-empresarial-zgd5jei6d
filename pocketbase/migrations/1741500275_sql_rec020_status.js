/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      app
        .db()
        .newQuery(
          "UPDATE invoices SET status_produto = 'Autorizada', numero_nfe_oficial = '246701' WHERE id = 'ybw94m5ype6pj1m' OR numero = 'REC-020' OR numero_provedor = 'REC020_PRD_mw83jeq5'",
        )
        .execute()
      console.log('[1741500275_sql_rec020_status] SQL executado com sucesso')
    } catch (err) {
      console.error('[1741500275_sql_rec020_status] Erro:', err)
    }
  },
  (app) => {
    // no-op
  },
)
