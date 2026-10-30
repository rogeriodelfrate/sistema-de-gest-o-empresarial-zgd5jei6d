migrate(
  (app) => {
    try {
      const result = app
        .db()
        .newQuery(
          "UPDATE vehicles SET odometer_reset_date = '2026-10-30 21:35:03.148Z' WHERE id = 'pcuy35pcgsle5wr'",
        )
        .execute()
      console.log('Update result uno odometer_reset_date:', result)
    } catch (err) {
      console.error('Erro ao atualizar odometer_reset_date via SQL:', err)
    }
  },
  (app) => {
    try {
      app
        .db()
        .newQuery("UPDATE vehicles SET odometer_reset_date = '' WHERE id = 'pcuy35pcgsle5wr'")
        .execute()
    } catch (_) {}
  },
)
