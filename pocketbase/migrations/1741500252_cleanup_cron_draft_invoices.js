// pocketbase/migrations/1741500252_cleanup_cron_draft_invoices.js
//
// LIMPEZA DAS FATURAS SPAM DO CRON (executada UMA vez, idempotente).
//
// O cron 'contract_recurring_invoices' rodava a CADA HORA sem guard de
// idempotência e criava em cada execução um lote de faturas Rascunho
// (REC-0239, REC-0240, ...). Ele foi PAUSADO pela migração 1741500251. Esta
// migração remove os registros de fatura criados por ele — critério ESTRITO:
//   status = 'Rascunho'  E  historico_status contém
//   "criada automaticamente pelo cron de contratos"
// (marca gravada pelo próprio cron). NUNCA toca em faturas Emitida/Paga/
// Cancelada nem em faturas sem essa marca (ex.: REC-0022, cujo histórico foi
// reescrito em diagnósticos anteriores). Os invoice_items filhos também são
// apagados. Idempotente: sem candidatos, é no-op (replay seguro).
migrate(
  (app) => {
    const MARK_HIST = 'criada automaticamente pelo cron de contratos'
    const candidates = app.findRecordsByFilter(
      'invoices',
      "status='Rascunho' && historico_status~'" + MARK_HIST + "'",
      'created',
      0,
      0,
    )
    let apagadas = 0
    const numeros = []
    for (let i = 0; i < candidates.length; i++) {
      const inv = candidates[i]
      // Dupla checagem defensiva em JS (o filtro SQL já garantiu, mas revalida)
      const st = inv.getString('status') || ''
      const hist = inv.getString('historico_status') || ''
      if (st !== 'Rascunho' || hist.indexOf(MARK_HIST) === -1) continue
      const numero = inv.getString('numero') || inv.id
      // Apagar primeiro os itens filhos (invoice_items.fatura)
      const items = app.findRecordsByFilter('invoice_items', "fatura='" + inv.id + "'", '', 0, 0)
      for (let k = 0; k < items.length; k++) app.delete(items[k])
      app.delete(inv)
      apagadas++
      numeros.push(numero)
    }
    const restantes = app.findRecordsByFilter(
      'invoices',
      "status='Rascunho' && historico_status~'" + MARK_HIST + "'",
      '',
      0,
      0,
    )
    console.log(
      '[cleanup-cron-invoices] candidatos=' +
        candidates.length +
        ' apagadas=' +
        apagadas +
        ' (' +
        numeros.join(',') +
        ') restantes_rascunho_com_marca=' +
        restantes.length,
    )
  },
  (app) => {
    // Down: recriação não é possível (dados apagados); no-op seguro.
  },
)
