// pocketbase/hooks/route_tmp_cleanup_cron_invoices.js
// TEMPORÁRIO — limpeza das faturas Rascunho criadas em lote pelo cron
// 'contract_recurring_invoices' (rodava a CADA HORA sem guard de idempotência).
//
// Critério ESTRITO de identificação (marca gravada pelo próprio cron):
//   status = 'Rascunho'  E  historico_status contém
//   "criada automaticamente pelo cron de contratos".
// NÃO toca em Emitida/Paga/Cancelada nem em faturas sem a marca do cron no
// histórico (ex.: REC-0022, cujo histórico foi reescrito em diagnósticos).
// Idempotente: em execução sem candidatos, não apaga nada.
//
// JSVM: NADA pode ficar no escopo de topo (cada callback roda num pool de VM
// próprio — a mesma regra documentada em cron_invoices.js). Por isso a lógica
// inteira vive DENTRO de uma IIFE autoexecutada no load (execução única) e o
// corpo da rota POST protegida repete a mesma lógica inline (fallback/auditoria).
// REMOVER este arquivo por completo após a limpeza confirmada.

;(function () {
  try {
    const MARK_HIST = 'criada automaticamente pelo cron de contratos'
    const candidates = $app.findRecordsByFilter(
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
      const items = $app.findRecordsByFilter('invoice_items', "fatura='" + inv.id + "'", '', 0, 0)
      for (let k = 0; k < items.length; k++) $app.delete(items[k])
      $app.delete(inv)
      apagadas++
      numeros.push(numero)
    }
    const restantes = $app.findRecordsByFilter(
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
  } catch (err) {
    console.error('[cleanup-cron-invoices] ERRO na execução do load:', err)
  }
})()

routerAdd(
  'POST',
  '/backend/v1/admin/cleanup-cron-invoices',
  (e) => {
    try {
      const auth = e.auth
      if (!auth) return e.json(401, { ok: false, error: 'Não autenticado' })
      let isSuperuser = false
      try {
        isSuperuser = auth.collection().name === '_superusers'
      } catch (_) {}
      if (!isSuperuser) return e.json(403, { ok: false, error: 'Somente admin' })

      const MARK_HIST = 'criada automaticamente pelo cron de contratos'
      const candidates = $app.findRecordsByFilter(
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
        const st = inv.getString('status') || ''
        const hist = inv.getString('historico_status') || ''
        if (st !== 'Rascunho' || hist.indexOf(MARK_HIST) === -1) continue
        const numero = inv.getString('numero') || inv.id
        const items = $app.findRecordsByFilter('invoice_items', "fatura='" + inv.id + "'", '', 0, 0)
        for (let k = 0; k < items.length; k++) $app.delete(items[k])
        $app.delete(inv)
        apagadas++
        numeros.push(numero)
      }
      const restantes = $app.findRecordsByFilter(
        'invoices',
        "status='Rascunho' && historico_status~'" + MARK_HIST + "'",
        '',
        0,
        0,
      )
      console.log(
        '[cleanup-cron-invoices][rota] candidatos=' +
          candidates.length +
          ' apagadas=' +
          apagadas +
          ' (' +
          numeros.join(',') +
          ') restantes_rascunho_com_marca=' +
          restantes.length,
      )
      return e.json(200, {
        ok: true,
        candidatos: candidates.length,
        apagadas: apagadas,
        numeros: numeros,
        restantes_rascunho_com_marca: restantes.length,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: String(err) })
    }
  },
  $apis.requireAuth(),
)
