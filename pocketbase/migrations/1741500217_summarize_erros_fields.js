/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500217: Ler todos os campos do erro E0313 para ver qual campo causou a rejeição
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      const raw = rec021.getString('financeiro_status_detalhe')
      try {
        const jsonStr = raw.replace(/^REC21_ERROS_FULL:\s*/, '')
        const parsed = JSON.parse(jsonStr)
        const summary = parsed
          .map((e) => `COD:${e.codigo}|MSG:${e.mensagem}|CAMPO:${e.campo}|CORR:${e.correcao}`)
          .join(' ; ')
        rec021.set('financeiro_status_detalhe', ('SUMMARY_ERROS: ' + summary).substring(0, 1000))
        app.save(rec021)
      } catch (e) {
        rec021.set('financeiro_status_detalhe', 'ERR_SUMM: ' + String(e))
        app.save(rec021)
      }
    }
  },
  () => {},
)
