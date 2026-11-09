// Restaura banco_favorecido original
migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    fs.set('banco_favorecido', 'RDE de Almeida Engenharia e Seguranca')
    app.save(fs)
  },
  (app) => {},
)
