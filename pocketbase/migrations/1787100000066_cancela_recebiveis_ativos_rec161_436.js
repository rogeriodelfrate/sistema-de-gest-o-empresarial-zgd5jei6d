// 1787100000066_cancela_recebiveis_ativos_rec161_436.js
// Correção pontual de DADOS — causa raiz da trava residual na proposta 436/26.
//
// Diagnóstico (db_query real): a REC-161 da proposta 436/26 (id o1nsdnir7fq7s3b)
// está Cancelada (mãe, filha REC161_SRV e recebíveis de materiais), mas 4
// recebíveis de SERVIÇOS (REC-166..169, criados na emissão da NFS-e em 20/12,
// fatura_pai = filha zghfsuvlxlmk6io) ficaram com status='Emitida' — fora do
// cancelamento consolidado. São eles que alimentam a trava anti-duplicata
// (corretamente: ainda estão ativos). O conjunto cancelado precisa estar
// INTEIRO: recebível de um conjunto Cancelada também é Cancelada.
//
// Regra (idempotente, só age no que falta): cancela recebíveis da proposta
// 436/26 cuja fatura-mãe/filha do conjunto esteja 'Cancelada' e que não tenham
// pagamento registrado. Nunca toca dinheiro recebido (status 'Paga' ou datas de
// pagamento preenchidas) nem faturas de outro conjunto.
migrate(
  (app) => {
    const propostaId = 'o1nsdnir7fq7s3b'
    let recebiveis = []
    try {
      recebiveis = app.findRecordsByFilter(
        'invoices',
        'link_proposta = "' +
          propostaId +
          '" && tipo_documento_financeiro = "recebivel" && status != "Cancelada" && status != "Paga"',
        '-created',
        100,
        0,
      )
    } catch (e) {
      console.warn('[migr 1787100000066] falha ao listar recebíveis: ' + e)
      return
    }

    let cancelados = 0
    for (let i = 0; i < recebiveis.length; i++) {
      const r = recebiveis[i]
      // Só cancela se o conjunto pai (mãe/filha da REC) está Cancelada
      const paiId = (r.getString('fatura_pai') || '').trim()
      if (!paiId) continue
      let pai = null
      try {
        pai = app.findRecordById('invoices', paiId)
      } catch (_) {}
      if (!pai || pai.getString('status') !== 'Cancelada') continue
      // Nunca cancelar dinheiro já recebido
      if ((r.getString('data_pagamento_produto') || '').trim()) continue
      if ((r.getString('data_pagamento_servico') || '').trim()) continue

      const agora = new Date().toISOString()
      const histAnterior = r.getString('historico_status') || '[]'
      let histArr = []
      try {
        const parsed = JSON.parse(histAnterior)
        if (Array.isArray(parsed)) histArr = parsed
      } catch (_) {}
      histArr.unshift({
        data: agora,
        status_anterior: r.getString('status') || '',
        novo_status: 'Cancelada',
        motivo:
          'Cancelamento em lote: recebível pertence ao conjunto da REC cancelada da Proposta 436/26 (mãe/filha Cancelada) — correção para a trava anti-duplicata considerar só faturas ativas.',
      })
      r.set('status', 'Cancelada')
      r.set('historico_status', JSON.stringify(histArr))
      app.save(r)
      cancelados++
    }
    console.log(
      '[migr 1787100000066] recebíveis do conjunto cancelado da 436/26 inativados: ' + cancelados,
    )
  },
  (app) => {
    // forward-only: reabrir recebíveis exigiria decisão manual (dinheiro/provedor)
  },
)
