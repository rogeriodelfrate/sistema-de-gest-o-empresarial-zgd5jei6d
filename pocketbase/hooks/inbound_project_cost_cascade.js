/// <reference path="../pb_data/types.d.ts" />
// Cascata de anulação: quando a nota de compra (inbound_invoices) fica Cancelada
// (gravado pelo cron cron_dfe_inbound.js), todas as alocações de projeto
// (project_cost_entries com nota_fiscal → esta nota) são anuladas.
// Regra anti-dupla-contagem: a alocação é apenas atribuição de custo, nunca despesa —
// nada é tocado em expenses aqui.
//
// IMPORTANTE (JSVM, provado v0.0.942): callbacks do PocketBase rodam em um pool de VM
// separado — funções/variáveis de topo do arquivo NÃO são visíveis dentro do callback.
// Toda a lógica vive INLINE no corpo do callback.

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

    try {
      const filtro = 'nota_fiscal = "' + invoiceId + '"'
      const alocacoes = e.app.findRecordsByFilter('project_cost_entries', filtro, '', 0, 0)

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
        e.app.save(aloc)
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
    } catch (err) {
      console.error(
        '[inbound_project_cost_cascade] Falha ao anular alocações da nota ' +
          numeroNota +
          ': ' +
          err,
      )
    }

    e.next()
  },
  'inbound_project_cost_cascade_on_update',
)
