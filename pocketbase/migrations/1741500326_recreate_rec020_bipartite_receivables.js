/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  // 1. EXCLUSÃO RESTRITA E AUTORIZADA DOS 3 RECEBÍVEIS ANTIGOS (REC-021, REC-022, REC-023)
  // Ids reais no banco:
  // REC-021: ebn9znfel4jnzp1
  // REC-022: 9sjm09t22z2myp4
  // REC-023: la2brz3xvuq0uqy (e legado kg07bxoz1pq34vn)
  const targetIds = [
    'ebn9znfel4jnzp1',
    '9sjm09t22z2myp4',
    'la2brz3xvuq0uqy',
    'kg07bxoz1pq34vn',
    'e3s9z44q9774618',
    'e1p33e215442n0a',
  ]
  for (let i = 0; i < targetIds.length; i++) {
    try {
      const rec = app.findRecordById('invoices', targetIds[i])
      if (rec) {
        app.delete(rec)
      }
    } catch (_) {}
  }

  // Também buscar qualquer recebível tipo_documento_financeiro='recebivel' com número REC-021, REC-022 ou REC-023
  try {
    const oldRecs = app.findRecordsByFilter(
      'invoices',
      'tipo_documento_financeiro = "recebivel" && (numero = "REC-021" || numero = "REC-022" || numero = "REC-023")',
      '',
      20,
      0,
    )
    if (oldRecs && oldRecs.length > 0) {
      for (let r = 0; r < oldRecs.length; r++) {
        try {
          app.delete(oldRecs[r])
        } catch (_) {}
      }
    }
  } catch (_) {}

  // 2. PREENCHER O parcelas_json DA PROPOSTA 264/26
  let prop = null
  try {
    prop = app.findRecordById('proposals', '42s18392170364f')
  } catch (_) {
    try {
      const pList = app.findRecordsByFilter('proposals', 'numero ~ "264"', '', 1, 0)
      if (pList && pList.length > 0) prop = pList[0]
    } catch (_) {}
  }

  const parcelasData = [
    {
      numero: 1,
      dias: 7,
      data_vencimento: '2026-11-15',
      valor: 21706.31,
      valor_materiais: 19299.64,
      valor_servicos: 2406.67,
      descricao: '1ª Parcela (7 dias da emissão)',
    },
    {
      numero: 2,
      dias: 30,
      data_vencimento: '2026-12-08',
      valor: 21706.31,
      valor_materiais: 19299.64,
      valor_servicos: 2406.67,
      descricao: '2ª Parcela (30 dias)',
    },
    {
      numero: 3,
      dias: 60,
      data_vencimento: '2027-01-07',
      valor: 21706.31,
      valor_materiais: 19299.65,
      valor_servicos: 2406.66,
      descricao: '3ª Parcela (60 dias)',
    },
  ]

  if (prop) {
    prop.set('parcelas_json', JSON.stringify(parcelasData))
    app.save(prop)
  }

  // 3. RECUPERAR A FATURA-MÃE REC-020 (id ybw94m5ype6pj1m)
  let mother = null
  try {
    mother = app.findRecordById('invoices', 'ybw94m5ype6pj1m')
  } catch (_) {
    try {
      const mList = app.findRecordsByFilter(
        'invoices',
        'numero = "REC-020" && nota_divisao = "mae"',
        '',
        1,
        0,
      )
      if (mList && mList.length > 0) mother = mList[0]
    } catch (_) {}
  }

  if (!mother) return

  // Vincular link_proposta na mãe caso não esteja setado
  if (!mother.getString('link_proposta') && prop) {
    mother.set('link_proposta', prop.id)
  }

  const colInvoices = app.findCollectionByNameOrId('invoices')

  // Próximo sequencial de REC
  let nextSeq = 24
  try {
    const allInvs = app.findRecordsByFilter('invoices', '', '-created', 50, 0)
    for (let k = 0; k < allInvs.length; k++) {
      const numStr = allInvs[k].getString('numero') || ''
      const m = numStr.match(/REC-?(\d+)/i)
      if (m && m[1]) {
        const val = parseInt(m[1], 10)
        if (val >= nextSeq) nextSeq = val + 1
      }
    }
  } catch (_) {}

  // 4. CRIAR OS 6 RECEBÍVEIS NOVOS (3 PARES: Materiais + Serviços)
  // Totais: materiais 19.299,64 + 19.299,64 + 19.299,65 = 57.898,93
  // Totais: serviços 2.406,67 + 2.406,67 + 2.406,66 = 7.220,00
  const pares = [
    {
      parcela: 1,
      venc: '2026-11-15',
      mat: 19299.64,
      srv: 2406.67,
    },
    {
      parcela: 2,
      venc: '2026-12-08',
      mat: 19299.64,
      srv: 2406.67,
    },
    {
      parcela: 3,
      venc: '2027-01-07',
      mat: 19299.65,
      srv: 2406.66,
    },
  ]

  const todayStr = '2026-11-09'

  for (let p = 0; p < pares.length; p++) {
    const item = pares[p]

    // Recebível de Materiais
    const recMat = new Record(colInvoices)
    recMat.set('numero', 'REC-' + String(nextSeq++).padStart(4, '0'))
    recMat.set('cliente', mother.getString('cliente'))
    recMat.set('endereco_execucao', mother.getString('endereco_execucao') || '')
    recMat.set('tipo', 'produto')
    recMat.set('data_emissao', todayStr)
    recMat.set('data_vencimento', item.venc)
    recMat.set('status', 'Emitida')
    recMat.set('valor', item.mat)
    recMat.set('valor_produtos', item.mat)
    recMat.set('valor_servicos', 0)
    recMat.set('custo_total', 0)
    recMat.set('margem', mother.getFloat('margem') || 100)
    recMat.set('provedor', 'manual')
    recMat.set('link_proposta', prop ? prop.id : mother.getString('link_proposta') || '')
    recMat.set('link_orcamento', mother.getString('link_orcamento') || '')
    recMat.set('link_os', mother.getString('link_os') || '')
    recMat.set('fatura_pai', mother.id)
    recMat.set('tipo_documento_financeiro', 'recebivel')
    recMat.set('parcela_numero', item.parcela)
    recMat.set('parcelas_total', 3)
    recMat.set(
      'observacoes',
      `Contas a Receber — Materiais (NF-e) — Parcela ${item.parcela}/3 (${item.venc}) — Origem: Fatura ${mother.getString('numero')}`,
    )
    recMat.set(
      'historico_status',
      JSON.stringify([
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Parcela ${item.parcela}/3 de Materiais gerada a partir da NF-e 246701 autorizada na Focus/SEFAZ (Proposta 264/26)`,
        },
      ]),
    )
    app.save(recMat)

    // Recebível de Serviços
    const recSrv = new Record(colInvoices)
    recSrv.set('numero', 'REC-' + String(nextSeq++).padStart(4, '0'))
    recSrv.set('cliente', mother.getString('cliente'))
    recSrv.set('endereco_execucao', mother.getString('endereco_execucao') || '')
    recSrv.set('tipo', 'servico')
    recSrv.set('data_emissao', todayStr)
    recSrv.set('data_vencimento', item.venc)
    recSrv.set('status', 'Emitida')
    recSrv.set('valor', item.srv)
    recSrv.set('valor_produtos', 0)
    recSrv.set('valor_servicos', item.srv)
    recSrv.set('custo_total', 0)
    recSrv.set('margem', mother.getFloat('margem') || 100)
    recSrv.set('provedor', 'manual')
    recSrv.set('link_proposta', prop ? prop.id : mother.getString('link_proposta') || '')
    recSrv.set('link_orcamento', mother.getString('link_orcamento') || '')
    recSrv.set('link_os', mother.getString('link_os') || '')
    recSrv.set('fatura_pai', mother.id)
    recSrv.set('tipo_documento_financeiro', 'recebivel')
    recSrv.set('parcela_numero', item.parcela)
    recSrv.set('parcelas_total', 3)
    recSrv.set(
      'observacoes',
      `Contas a Receber — Serviços (NFS-e) — Parcela ${item.parcela}/3 (${item.venc}) — Origem: Fatura ${mother.getString('numero')}`,
    )
    recSrv.set(
      'historico_status',
      JSON.stringify([
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Parcela ${item.parcela}/3 de Serviços gerada a partir da NFS-e Nacional autorizada na Focus/SEFAZ (Proposta 264/26)`,
        },
      ]),
    )
    app.save(recSrv)
  }

  // Atualizar vencimento da mãe
  mother.set('data_vencimento', '2026-11-15')
  mother.set('data_vencimento_produto', '2026-11-15')
  mother.set('data_vencimento_servico', '2026-11-15')
  mother.set('status_produto', 'Pendente')
  mother.set('status_servico', 'Pendente')
  app.save(mother)
})
