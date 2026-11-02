/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500216: Salvar erros detalhados de REC0021 e REC0022 no histórico_status
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      const raw = rec021.getString('financeiro_status_detalhe')
      try {
        const jsonStr = raw.replace(/^FOCUS_REC21:\s*/, '')
        const parsed = JSON.parse(jsonStr)
        rec021.set(
          'financeiro_status_detalhe',
          'REC21_ERROS_FULL: ' + JSON.stringify(parsed.erros || parsed),
        )
        app.save(rec021)
      } catch (e) {
        rec021.set(
          'financeiro_status_detalhe',
          'ERRO_PARSE_21: ' + String(e) + ' -> ' + raw.substring(0, 300),
        )
        app.save(rec021)
      }
    }

    const rec022 = app.findFirstRecordByData('invoices', 'numero', 'REC-0022')
    if (rec022) {
      const raw = rec022.getString('financeiro_status_detalhe')
      try {
        const jsonStr = raw.replace(/^FOCUS_REC22:\s*/, '')
        const parsed = JSON.parse(jsonStr)
        rec022.set(
          'financeiro_status_detalhe',
          'REC22_ERROS_FULL: ' + JSON.stringify(parsed.erros || parsed),
        )
        app.save(rec022)
      } catch (e) {
        rec022.set(
          'financeiro_status_detalhe',
          'ERRO_PARSE_22: ' + String(e) + ' -> ' + raw.substring(0, 300),
        )
        app.save(rec022)
      }
    }
  },
  () => {},
)
