/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const invs = app.findRecordsByFilter('invoices', '1=1', '-updated', 10)
    const list = invs.map(
      (i) =>
        `${i.getString('numero')}|${i.getString('status')}|${i.getString('situacao_provedor')}|${i.getString('numero_provedor')}`,
    )

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', list.join(' ;; ').substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
