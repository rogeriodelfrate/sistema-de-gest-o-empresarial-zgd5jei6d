// pocketbase/migrations/10000000000021_inativa_rec0174_cancela_lancamento.js
//
// Inativação operacional da REC-0174 (invoices id ulduyc04taec811) a pedido do
// usuário: a nota não foi autorizada (status_servico 'Erro', última entrada do
// historico_status com situacao_provedor 'recusado' — sem evento na SEFAZ) e o
// botão Cancelar REC não apareceu. O usuário vai recomeçar do zero com uma REC
// nova de dezembro do CON-022.
//
// Espelha EXATAMENTE o comportamento de route_rec_cancelar.js (rota de
// cancelamento consolidado da REC):
// - invoices: status = 'Cancelada' (valor válido do select); status_servico
//   permanece 'Erro'; entrada na FRENTE do historico_status via JSON.stringify
//   (campos json de invoice recebem string, nunca objeto Go cru);
// - accounting_invoices (lançamento automático de receita): status_lancamento =
//   'cancelado' + cancel_motivo — nada é deletado (mesma marcação da rota).
// Idempotente: REC já 'Cancelada' ou inexistente => no-op; lançamento já
// 'cancelado' => intocado. NÃO toca em contador fiscal nem em outras faturas.

migrate(
  (app) => {
    const agora = new Date().toISOString()

    // ---------- 1. REC-0174 ----------
    let recs = []
    try {
      recs = app.findRecordsByFilter(
        'invoices',
        "numero = 'REC-0174' && status != 'Cancelada'",
        '-created',
        1,
        0,
      )
    } catch (errFind) {
      console.error('[mig 10000000000021] falha ao buscar REC-0174:', errFind)
      recs = []
    }
    if (!recs || recs.length === 0) {
      console.log(
        '[mig 10000000000021] REC-0174 inexistente ou já Cancelada — no-op (idempotente).',
      )
    } else {
      const rec = recs[0]

      // historico_status: campo json recebe SEMPRE string JSON sanitizada.
      let hist = []
      const rawHist = rec.getString('historico_status') || ''
      if (rawHist) {
        try {
          const parsed = JSON.parse(rawHist)
          if (Array.isArray(parsed)) hist = parsed
        } catch (_) {
          hist = []
        }
      }

      const motivo =
        'Inativação manual da REC a pedido do usuário para recomeçar a competência 12/2026 do contrato CON-022 do zero. A nota nunca foi autorizada pelo provedor (situacao_provedor recusado / status_servico Erro) — sem evento na SEFAZ; nenhuma chamada de cancelamento ao provedor é necessária.'
      hist.unshift({
        data: agora,
        usuario: '',
        usuario_nome: 'Sistema',
        status_anterior: rec.getString('status') || 'Emitida',
        novo_status: 'Cancelada',
        situacao_provedor: 'cancelado',
        motivo: motivo,
      })

      rec.set('status', 'Cancelada')
      // status_servico permanece 'Erro' (mantém a evidência do erro original)
      rec.set('historico_status', JSON.stringify(JSON.stringify(hist)))
      app.save(rec)
      console.log('[mig 10000000000021] REC-0174 gravada como Cancelada.')
    }

    // ---------- 2. Estorno do lançamento financeiro (accounting_invoices) ----------
    // Mesma marcação da rota route_rec_cancelar.js: status_lancamento='cancelado'
    // + cancel_motivo; registro NUNCA é apagado.
    let lancamentos = []
    try {
      lancamentos = app.findRecordsByFilter(
        'accounting_invoices',
        "(invoice_id = 'ulduyc04taec811' || numero_nota ~ 'REC-0174' || numero_nota ~ 'REC0174') && status_lancamento = 'ativo'",
        '-created',
        50,
        0,
      )
    } catch (errLanc) {
      console.error('[mig 10000000000021] falha ao buscar lançamentos da REC-0174:', errLanc)
      lancamentos = []
    }

    if (!lancamentos || lancamentos.length === 0) {
      console.log(
        '[mig 10000000000021] Nenhum lançamento ativo vinculado à REC-0174 — nada a estornar.',
      )
    } else {
      const cancelMotivo =
        'Documento fiscal cancelado (REC-0174): nota fiscal de origem nunca autorizada (sem evento na SEFAZ) — inativação manual a pedido do usuário para recomeçar a competência 12/2026 do CON-022.'
      for (let i = 0; i < lancamentos.length; i++) {
        const lanc = lancamentos[i]
        // Idempotência extra: não regravar quem já está cancelado
        if ((lanc.getString('status_lancamento') || '') === 'cancelado') continue
        lanc.set('status_lancamento', 'cancelado')
        lanc.set('cancel_motivo', cancelMotivo)
        app.save(lanc)
        console.log(
          '[mig 10000000000021] Lançamento ' +
            lanc.getString('numero_nota') +
            ' (' +
            lanc.getId() +
            ') estornado.',
        )
      }
    }
  },
  (app) => {
    // Down-migration: no-op deliberado (operação pontual a pedido do usuário).
  },
)
