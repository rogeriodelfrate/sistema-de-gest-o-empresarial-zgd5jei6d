migrate(
  (app) => {
    try {
      const uno = app.findRecordById('vehicles', 'pcuy35pcgsle5wr')
      if (uno) {
        const currentDate = uno.get('odometer_reset_date')
        if (!currentDate) {
          // PocketBase DateField espera formato compatível com data/hora UTC SQLite: 'YYYY-MM-DD 00:00:00.000Z' ou 'YYYY-MM-DD HH:MM:SS.000Z'
          uno.set('odometer_reset_date', '2026-10-30 21:35:03.148Z')
          app.save(uno)
        }
      }
    } catch (err) {
      console.warn('Erro ao atualizar odometer_reset_date do Uno:', err)
    }
  },
  (app) => {
    try {
      const uno = app.findRecordById('vehicles', 'pcuy35pcgsle5wr')
      if (uno) {
        uno.set('odometer_reset_date', null)
        app.save(uno)
      }
    } catch (_) {}
  },
)
