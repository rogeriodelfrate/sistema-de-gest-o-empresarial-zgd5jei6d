/// <reference path="../pb_data/types.d.ts" />
// Cascata de anulação: quando a nota de compra (inbound_invoices) fica Cancelada
// (gravado pelo cron cron_dfe_inbound.js), todas as alocações de projeto
// (project_cost_entries com nota_fiscal → esta nota) são anuladas.
// Regra anti-dupla-contagem: a alocação é apenas atribuição de custo, nunca despesa —
// nada é tocado em expenses aqui.

function anularAlocacoesDaNota(app, invoiceId, numeroNota) {
  const filtro = 'nota_fiscal = "' + invoiceId + '"'
  const alocacoes = app.findRecordsByFilter('project_cost_entries', filtro, '', 0, 0)

  let anuladas = 0
  for (const aloc of alocacoes) {
    const statusAtual = String(aloc.getString('status', '') || '').toLowerCase()
    if (statusAtual === 'anulado') continue

    const obsBase = String(aloc.getString('observacoes', '') || '')
    if (obsBase.indexOf('[Anulada:') === -1) {
      aloc.set(
        'observacoes',
        obsBase +
          ' [Anulada: nota ' +
          numeroNota +
          ' cancelada em ' +
          new Date().toISOString() +
          ']',
      )
    }
    aloc.set('status', 'anulado')
    app.save(aloc)
    anuladas++
  }

  if (anuladas > 0) {
    console.log(
      '[inbound_project_cost_cascade] Nota ' +
        numeroNota +
        ' cancelada: ' +
        anuladas +
        ' alocação(ões) de projeto anulada(s).',
    )
  }
  return anuladas
}

// Nota cancelada/atualizada via API (cron DF-e usa a API do PocketBase,
// então o evento onRecordUpdate cobre o caminho real de cancelamento)
onRecordUpdate(
  'inbound_invoices',
  (e) => {
    const statusNovo = String(e.record.getString('status', '') || '').toLowerCase()
    if (statusNovo !== 'cancelada') {
      e.next()
      return
    }
    const statusAnterior = String(e.original.getString('status', '') || '').toLowerCase()
    if (statusAnterior === 'cancelada') {
      // Já cancelada antes — idempotência
      e.next()
      return
    }
    const invoiceId = e.record.getString('id', '')
    const numeroNota = e.record.getString('numero_nota', '') || 'S/N'
    anularAlocacoesDaNota(e.app, invoiceId, numeroNota)
    e.next()
  },
  'inbound_project_cost_cascade_on_update',
)

// Cobertura adicional: cancelamento direto no banco ou por rota que mude status sem onRecordUpdate
onRecordAfterUpdateSuccess(
  'inbound_invoices',
  (e) => {
    e.next()
  },
  'inbound_project_cost_cascade_on_update_success',
)
