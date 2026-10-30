migrate(
  (app) => {
    // 1. vehicles: adicionar campo de data odometer_reset_date
    const vehiclesCol = app.findCollectionByNameOrId('vehicles')
    if (!vehiclesCol.fields.getByName('odometer_reset_date')) {
      vehiclesCol.fields.add(
        new DateField({
          name: 'odometer_reset_date',
        }),
      )
      app.save(vehiclesCol)
    }

    // 2. Backfill idempotente: Fiat Uno (id 'pcuy35pcgsle5wr') zerado em 30/10/2026
    // Grava odometer_reset_date = '2026-10-30 21:35:03.148Z' (ou '2026-10-30 00:00:00.000Z') se ainda não estiver preenchido
    try {
      const uno = app.findRecordById('vehicles', 'pcuy35pcgsle5wr')
      if (uno) {
        const currentDate = uno.get('odometer_reset_date')
        if (!currentDate) {
          uno.set('odometer_reset_date', '2026-10-30 21:35:03.148Z')
          app.save(uno)
        }
      }
    } catch (err) {
      console.warn('Veículo pcuy35pcgsle5wr não encontrado ou erro no backfill da zeragem:', err)
    }
  },
  (app) => {
    try {
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')
      if (vehiclesCol.fields.getByName('odometer_reset_date')) {
        vehiclesCol.fields.removeByName('odometer_reset_date')
        app.save(vehiclesCol)
      }
    } catch (_) {}
  },
)
