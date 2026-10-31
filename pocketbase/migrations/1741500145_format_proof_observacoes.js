migrate(
  (app) => {
    const testInv = app.findFirstRecordByData('invoices', 'numero', 'REC-TEST-407-SRV')
    if (testInv) {
      const raw = testInv.getString('numeracao_avancada_info')
      const parsed = JSON.parse(raw)
      testInv.set('observacoes', `ISS_RETIDO=${parsed.iss_retido} | AVISO=${parsed.aviso_legal}`)
      app.save(testInv)
    }
  },
  (app) => {},
)
