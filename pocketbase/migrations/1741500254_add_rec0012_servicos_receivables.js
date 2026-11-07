/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Backfill idempotente: REC-0012 (Proposta 264/26) — 3 recebíveis de SERVIÇOS
    // Regra do usuário: 6 faturas no total (3 materiais de 18.982,98/98/97 e 3 serviços de 2.723,33/33/34)
    // Vencimentos pareados: 2026-11-20, 2026-12-20, 2027-01-20
    const invoicesColl = app.findCollectionByNameOrId('invoices')

    let rec12
    try {
      rec12 = app.findFirstRecordByFilter(
        'invoices',
        'id = "gr8vxxiu53lpic8" || numero = "REC-0012"',
      )
    } catch (err) {
      console.log('[1741500254_add_rec0012_servicos_receivables] REC-0012 não encontrada:', err)
      return
    }

    if (!rec12) {
      console.log('[1741500254_add_rec0012_servicos_receivables] REC-0012 nula.')
      return
    }

    // Idempotência: verificar se já existem recebíveis de serviço filhos da REC-0012
    let existingSrv = []
    try {
      existingSrv = app.findRecordsByFilter(
        'invoices',
        `fatura_pai = "${rec12.id}" && tipo = "servico" && tipo_documento_financeiro = "recebivel"`,
        '-created',
        10,
        0,
      )
    } catch (errFind) {
      existingSrv = []
    }

    if (existingSrv && existingSrv.length >= 3) {
      console.log(
        '[1741500254_add_rec0012_servicos_receivables] Os 3 recebíveis de serviço já existem. Nada a fazer.',
      )
      return
    }

    // Vencimentos pareados com as parcelas de materiais:
    // Parcela 1: 2026-11-20 -> R$ 2.723,33
    // Parcela 2: 2026-12-20 -> R$ 2.723,33
    // Parcela 3: 2027-01-20 -> R$ 2.723,34
    // Total serviços: R$ 8.170,00
    const parcelasSrv = [
      { num: 1, venc: '2026-11-20 00:00:00.000Z', valor: 2723.33 },
      { num: 2, venc: '2026-12-20 00:00:00.000Z', valor: 2723.33 },
      { num: 3, venc: '2027-01-20 00:00:00.000Z', valor: 2723.34 },
    ]

    // Encontrar próximo número livre para REC
    // Descobrir maior número numérico existente
    let maxSeq = 16
    try {
      const allInvs = app.findRecordsByFilter('invoices', 'numero ~ "REC-"', '-created', 200, 0)
      for (let i = 0; i < allInvs.length; i++) {
        const numStr = allInvs[i].getString('numero') || ''
        const match = numStr.match(/REC-(\d+)/)
        if (match) {
          const val = parseInt(match[1], 10)
          if (!isNaN(val) && val > maxSeq && val < 9000) {
            maxSeq = val
          }
        }
      }
    } catch (errSeq) {
      console.warn(
        '[1741500254_add_rec0012_servicos_receivables] Erro ao buscar maior seq:',
        errSeq,
      )
    }

    for (let i = 0; i < parcelasSrv.length; i++) {
      const p = parcelasSrv[i]

      // Verificar se a parcela específica já existe
      let jaExiste = false
      try {
        const checkP = app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${rec12.id}" && tipo = "servico" && parcela_numero = ${p.num}`,
          '',
          1,
          0,
        )
        if (checkP && checkP.length > 0) jaExiste = true
      } catch (_) {}

      if (jaExiste) {
        console.log(
          `[1741500254_add_rec0012_servicos_receivables] Parcela ${p.num}/3 de serviço já existe. Ignorando.`,
        )
        continue
      }

      maxSeq++
      const padded = String(maxSeq).padStart(4, '0')
      const seqNum = `REC-${padded}`

      const recSrv = new Record(invoicesColl)
      recSrv.set('numero', seqNum)
      recSrv.set('cliente', rec12.getString('cliente'))
      recSrv.set('tipo', 'servico')
      recSrv.set('data_emissao', rec12.getString('data_emissao') || '2026-10-21 00:00:00.000Z')
      recSrv.set('data_vencimento', p.venc)
      recSrv.set('status', 'Emitida')
      recSrv.set('valor', p.valor)
      recSrv.set('valor_produtos', 0)
      recSrv.set('valor_servicos', p.valor)
      recSrv.set('custo_total', 0)
      recSrv.set('margem', 100)
      recSrv.set('provedor', 'manual')
      recSrv.set('link_proposta', rec12.getString('link_proposta'))
      recSrv.set('link_orcamento', rec12.getString('link_orcamento'))
      recSrv.set('link_os', rec12.getString('link_os'))
      recSrv.set('fatura_pai', rec12.id)
      recSrv.set('nota_divisao', 'unica')
      recSrv.set('tipo_documento_financeiro', 'recebivel')
      recSrv.set('parcela_numero', p.num)
      recSrv.set('parcelas_total', 3)
      recSrv.set('cartao_modalidade', 'parcelado')
      recSrv.set('modo_pagamento_fiscal', 'juntas')
      recSrv.set(
        'observacoes',
        `Contas a Receber — Serviços - Proposta 264/26 - parcela ${p.num}/3 — Origem: REC-0012. Vencimento: ${p.venc.slice(0, 10)}. Valor: R$ ${p.valor.toFixed(2)}.`,
      )
      recSrv.set('historico_status', [
        {
          data: new Date().toISOString(),
          novo_status: 'Emitida',
          status_anterior: '',
          motivo: `Recebível ${p.num}/3 de Serviços gerado conforme condição de pagamento em 3x da Proposta 264/26 (parcela ${p.num} pareada com materiais)`,
        },
      ])

      app.save(recSrv)
      console.log(
        `[1741500254_add_rec0012_servicos_receivables] Criado recebível ${seqNum}: R$ ${p.valor} (venc: ${p.venc})`,
      )
    }

    // Atualizar REC-0012 para garantir que nota_divisao seja 'mae' e valores estejam consistentes
    rec12.set('nota_divisao', 'mae')
    rec12.set('valor_produtos', 56948.93)
    rec12.set('valor_servicos', 8170.0)
    rec12.set('valor', 65118.93)
    app.save(rec12)
    console.log('[1741500254_add_rec0012_servicos_receivables] Concluído com sucesso!')
  },
  (app) => {},
)
