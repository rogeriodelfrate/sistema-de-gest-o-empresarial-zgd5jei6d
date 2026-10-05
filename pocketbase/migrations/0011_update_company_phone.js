migrate(
  (app) => {
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      cs.set('telefone', '11 2638-3215')
      app.save(cs)
    } catch (err) {
      console.log('company_settings singleton not found for phone update:', err)
    }
  },
  (app) => {
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      cs.set('telefone', '(11) 2638-3215')
      app.save(cs)
    } catch (_) {}
  },
)
