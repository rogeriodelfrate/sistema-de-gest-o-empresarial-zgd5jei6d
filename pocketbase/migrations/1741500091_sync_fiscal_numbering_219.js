migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (fs) {
      fs.set('proximo_numero_nfe', 219)
      fs.set('ultimo_numero_nfe_autorizado', 218)
      fs.set('serie_nfe', '1')
      fs.set('proximo_numero_nfse', 2)
      fs.set('ultimo_numero_nfse_autorizado', 1)
      fs.set('serie_nfse', '1')
      app.save(fs)
      console.log(
        '[migration 1741500091] Fiscal settings sincronizado: proximo_nfe=219, ultimo_nfe=218, proximo_nfse=2, ultimo_nfse=1.',
      )
    }
  },
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (fs) {
      fs.set('proximo_numero_nfe', 2)
      fs.set('ultimo_numero_nfe_autorizado', 1)
      app.save(fs)
    }
  },
)
