migrate(
  (app) => {
    // 1741500210: Extrair erro exato da Focus para REC-0021
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      const raw = rec021.getString('financeiro_status_detalhe')
      try {
        const jsonStart = raw.indexOf('{')
        if (jsonStart >= 0) {
          const parsed = JSON.parse(raw.substring(jsonStart))
          const msgSefaz = parsed.mensagem_sefaz || ''
          const erros = JSON.stringify(parsed.erros || [])
          const status = parsed.status || ''
          const resumo = `STATUS: ${status} | MSG_SEFAZ: ${msgSefaz} | ERROS: ${erros}`
          rec021.set('financeiro_status_detalhe', resumo.substring(0, 2000))
          app.save(rec021)
        }
      } catch (e) {
        rec021.set('financeiro_status_detalhe', `Parse error: ${e} | raw: ${raw.substring(0, 500)}`)
        app.save(rec021)
      }
    }
  },
  () => {},
)
