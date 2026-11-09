/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const rec020 = app.findFirstRecordByFilter('invoices', "numero = 'REC-020'")
    const hist = rec020 ? JSON.parse(rec020.getString('historico_status') || '[]') : []
    const rec023 = app.findFirstRecordByFilter('invoices', "numero = 'REC-023'")
    const hist023 = rec023 ? JSON.parse(rec023.getString('historico_status') || '[]') : []

    const text =
      'REC020:\n' +
      JSON.stringify(hist.slice(0, 3)) +
      '\nREC023:\n' +
      JSON.stringify(hist023.slice(0, 3))

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', text.substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
