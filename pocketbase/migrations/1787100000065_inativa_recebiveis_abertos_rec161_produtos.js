/// <reference path="../pb_data/types.d.ts" />

// Inativa os recebíveis ABERTOS (status='Emitida') do lado PRODUTOS da fatura
// bipartida REC-161 (fatura-mãe m8by36vah34m7c1) — REC-162 a REC-165 (ids
// pbklh8x3hk4bfyh, i218la31a7j8qsm, pmgko54adia5yiz, x7pbcp3nz6sgiak).
//
// Causa: o cancelamento consolidado da REC (route_rec_cancelar.js, v0.0.1133)
// buscava recebíveis apenas por fatura_pai = REC-mãe; numa fatura bipartida os
// recebíveis do lado serviços pendem da FILHA — e este lado (produtos) ficou
// aberto, criando cobrança fantasma. A busca no hook já foi corrigida para
// cobrir mãe + todas as filhas; esta migration corrige os DADOS legados.
//
// Condição idempotente: só toca em recebível com fatura_pai = REC-161,
// tipo_documento_financeiro='recebivel' e status='Emitida' (nunca em quitado —
// 'Paga'/'Parcialmente Paga' preservados; em banco vazio/limpo é no-op).
// Nada é apagado: status='Cancelada' + financeiro_status_detalhe + historico_status.
migrate(
  (app) => {
    const REC_MAE_ID = 'm8by36vah34m7c1'
    const agora = new Date().toISOString()

    let recebiveis = []
    try {
      recebiveis = app.findRecordsByFilter(
        'invoices',
        'fatura_pai = "' +
          REC_MAE_ID +
          '" && tipo_documento_financeiro = "recebivel" && status = "Emitida"',
        '-created',
        100,
        0,
      )
    } catch (_) {
      recebiveis = []
    }

    let inativados = 0
    for (let i = 0; i < recebiveis.length; i++) {
      const recb = recebiveis[i]
      // Defesa extra: nunca tocar em quitado/parcial (a condição já filtra 'Emitida').
      const st = recb.getString('status')
      if (st !== 'Emitida') continue
      let hR = []
      try {
        const raw = recb.getString('historico_status')
        if (raw) hR = JSON.parse(raw)
      } catch (_) {
        hR = []
      }
      if (!Array.isArray(hR)) hR = []
      hR.unshift({
        data: agora,
        usuario: 'sistema',
        usuario_nome: 'sistema (migration)',
        status_anterior: st,
        novo_status: 'Cancelada',
        motivo:
          'Recebível INATIVADO por migration — encerramento pelo cancelamento consolidado da REC ' +
          (recb.getString('numero') ? 'matriz ' : '') +
          '161 (a busca do hook não cobria o lado produtos do desdobramento bipartido). Registro preservado (não deletado).',
      })
      recb.set('status', 'Cancelada')
      recb.set(
        'financeiro_status_detalhe',
        'Inativado pelo cancelamento consolidado da REC-161 em ' + agora.slice(0, 10),
      )
      recb.set('historico_status', JSON.stringify(hR.slice(0, 30)))
      try {
        app.save(recb)
        inativados++
      } catch (err) {
        console.log('[MIG_REC161_RECEBIVEIS] falha ao inativar ' + recb.id + ': ' + String(err))
      }
    }
    console.log('[MIG_REC161_RECEBIVEIS] recebíveis inativados: ' + inativados)
  },
  (app) => {
    // Reverso: não restaura — o status anterior legítimo ('Emitida') não pode ser
    // reconstruído sem risco de ressuscitar cobrança fantasma. A decisão de
    // reabrir é manual (Collections tab).
    return
  },
)
