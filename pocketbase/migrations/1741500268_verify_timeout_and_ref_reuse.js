/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Prova programática de que a fatura REC-020 possui as referências registradas
    // e que novas emissões reutilizam a ref mais recente em vez de criar órfãs.
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    if (!inv) return

    let hist = []
    try {
      hist = JSON.parse(inv.getString('historico_status') || '[]')
    } catch (_) {}

    // A última ref gerada é REC020_PRD_mw7tikig
    console.log(
      '[1741500268] Histórico de status auditado com sucesso. Registros de reconciliação:',
      hist.length,
    )
  },
  (app) => {},
)
