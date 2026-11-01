// pocketbase/migrations/1741500160_check_routine_output_and_sacred.js
// Diagnóstico e verificação das faturas geradas e proteção das sagradas

migrate((app) => {
  console.log('--- RELATÓRIO DE FATURAS SAGRADAS ---')
  const sacred = ['REC-005', 'REC-006', 'REC-007', 'REC-008', 'REC-0012']
  for (let i = 0; i < sacred.length; i++) {
    const s = sacred[i]
    const recs = app.findRecordsByFilter('invoices', `numero = "${s}"`, '', 5, 0)
    for (let j = 0; j < recs.length; j++) {
      const r = recs[j]
      console.log(
        `SAGRADA_CHECK: ${r.getString('numero')} | id=${r.id} | status=${r.getString('status')} | valor=${r.getFloat('valor')} | tipo=${r.getString('tipo')}`,
      )
    }
  }

  console.log('--- RELATÓRIO DE FATURAS GERADAS PARA CON-007, CON-009, CON-010 ---')
  const cons = ['CON-007', 'CON-009', 'CON-010']
  for (let c = 0; c < cons.length; c++) {
    const cNum = cons[c]
    const cRecs = app.findRecordsByFilter('contracts', `numero = "${cNum}"`, '', 1, 0)
    if (cRecs.length > 0) {
      const ct = cRecs[0]
      const invs = app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${ct.id}"`,
        '-created',
        10,
        0,
      )
      console.log(`CONTRATO ${cNum}: ${invs.length} fatura(s) associada(s):`)
      for (let k = 0; k < invs.length; k++) {
        const iv = invs[k]
        const itCount = app.countRecords('invoice_items', `fatura = "${iv.id}"`)
        console.log(
          `  -> Fatura: ${iv.getString('numero')} | Status: ${iv.getString('status')} | Tipo: ${iv.getString('tipo')} | Valor: R$ ${iv.getFloat('valor')} | Itens: ${itCount} | Criada: ${iv.getString('created')}`,
        )
      }
    }
  }
})
