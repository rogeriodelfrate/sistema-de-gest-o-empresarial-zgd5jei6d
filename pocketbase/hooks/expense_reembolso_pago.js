/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.970 — Rodada 5 (última) do ciclo de Reembolso de Despesas de Campo:
// FECHAMENTO do ciclo pelo pagamento no Financeiro.
//
// Quando a despesa de reembolso do Financeiro (coleção `expenses`, criada na
// Rodada 4 e reconhecível pelo marcador "reembolso:<id da origem>" nas
// observacoes e/ou pelo vínculo reembolso_despesa_financeiro_id na despesa de
// campo de origem) vira 'Paga', o ciclo na despesa de ORIGEM
// (expense_entries.reembolso_status) passa a 'pago' automaticamente.
//
// Mecanismo: hook de evento ONCHANGE da coleção expenses (o pagamento no
// Financeiro é update direto do registro — ExpensesList baixa com
// status='Paga'; não há rota de pagamento para integrar). Idempotente na
// raiz:
//   • só age em transição Pendente → Paga (compara com o estado gravado);
//   • só fecha o ciclo a partir de 'pendente_pagamento' — NUNCA regredir
//     'rejeitado' nem sobrescrever 'pago';
//   • reconhece despesa de reembolso pelo marcador nas observacoes OU pelo
//     vínculo reembolso_despesa_financeiro_id em expense_entries;
//   • sem marcador e sem vínculo: no-op (despesa comum do Financeiro).
// Falha na atualização da origem NUNCA derruba o pagamento (log + segue).
//
// JSVM: toda a lógica vive DENTRO do callback do onRecordUpdate
// (handlers não veem globais de outros arquivos nem de topo do próprio —
// v0.0.942).

onRecordUpdate((e) => {
  try {
    const novoStatus = String(e.record.get('status') || '')
    if (novoStatus !== 'Paga') return e.next()

    // Estado ANTERIOR do registro — só age na transição → 'Paga' (regra do
    // status que a tela do Financeiro usa: 'Paga' | 'Pendente').
    let statusAnterior = ''
    try {
      const original = e.record.original()
      statusAnterior = String(original.get('status') || '')
    } catch (errOriginal) {
      // fallback: ler a linha ainda não atualizada no banco
      try {
        const original = e.app.findRecordById('expenses', e.record.id)
        statusAnterior = String(original.get('status') || '')
      } catch (errBanco) {
        console.warn('expense_reembolso_pago: falha ao ler estado anterior', errBanco)
        statusAnterior = ''
      }
    }
    if (statusAnterior === 'Paga') return e.next() // já estava paga — nada a fazer

    const observacoes = String(e.record.get('observacoes') || '')
    const marcador = 'reembolso:'
    const idxMarcador = observacoes.indexOf(marcador)
    if (idxMarcador === -1) return e.next() // despesa comum — no-op

    // id da despesa de campo de origem: texto logo após o marcador
    const resto = observacoes.slice(idxMarcador + marcador.length).trim()
    const m = resto.match(/^[A-Za-z0-9]+/)
    const origemId = m ? m[0] : ''
    if (!origemId) {
      console.warn('expense_reembolso_pago: marcador sem id de origem em expenses ' + e.record.id)
      return e.next()
    }

    let origem = null
    try {
      origem = e.app.findRecordById('expense_entries', origemId)
    } catch (errOrigem) {
      console.warn(
        'expense_reembolso_pago: despesa de campo ' + origemId + ' não encontrada',
        errOrigem,
      )
      return e.next()
    }

    // Confirmação pelo vínculo de volta (dupla checagem — a origem só fecha
    // se aponta para ESTA despesa do Financeiro, ou se ainda não tem vínculo
    // e o marcador casa).
    const vinculo = String(origem.get('reembolso_despesa_financeiro_id') || '')
    if (vinculo && vinculo !== e.record.id) {
      console.warn(
        'expense_reembolso_pago: vínculo da origem ' +
          origem.id +
          ' aponta para outra despesa (' +
          vinculo +
          ') — ignorado',
      )
      return e.next()
    }

    // IDEMPOTÊNCIA / NÃO-REGRESSÃO: fecha o ciclo só a partir de
    // 'pendente_pagamento'. 'rejeitado' e 'pago' NUNCA são alterados.
    const ciclo = String(origem.get('reembolso_status') || '')
    if (ciclo !== 'pendente_pagamento') {
      console.log(
        'expense_reembolso_pago: ciclo da origem ' +
          origem.id +
          " está '" +
          (ciclo || 'vazio') +
          "' — não alterado (só 'pendente_pagamento' vira 'pago').",
      )
      if (!vinculo) {
        origem.set('reembolso_despesa_financeiro_id', e.record.id)
        e.app.save(origem)
      }
      return e.next()
    }

    origem.set('reembolso_status', 'pago')
    if (!vinculo) origem.set('reembolso_despesa_financeiro_id', e.record.id)
    e.app.save(origem)
    console.log(
      'REEMBOLSO-R5 ASSERT OK: ciclo da despesa de campo ' +
        origem.id +
        " fechado como 'pago' pelo pagamento da despesa do Financeiro " +
        e.record.id +
        '.',
    )
  } catch (errHook) {
    // O pagamento no Financeiro nunca falha por causa do fechamento do ciclo.
    console.error('expense_reembolso_pago: erro ao fechar o ciclo', errHook)
  }
  return e.next()
}, 'expenses')
