/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  if (!c2) return

  // Simular a função validateContractForInvoice do cron_invoices.js para CON-002
  const issues = []
  const clienteId = c2.getString('cliente')
  let cliente = null
  if (!clienteId) {
    issues.push('Contrato sem cliente vinculado.')
  } else {
    try {
      cliente = app.findFirstRecordByData('customers', 'id', clienteId)
    } catch (_) {}
    if (!cliente) {
      issues.push('Registro do cliente não encontrado no sistema.')
    }
  }

  let contractItems = []
  try {
    const raw = c2.get('itens_json')
    if (raw) {
      if (Array.isArray(raw)) contractItems = raw
      else if (typeof raw === 'string') contractItems = JSON.parse(raw)
    }
  } catch (_) {}

  // Filtrar vazios
  contractItems = contractItems.filter((it) => {
    if (!it) return false
    const nome = String(it.nome || '').trim()
    const tipo = String(it.tipo_item || it.tipo || '')
      .trim()
      .toLowerCase()
    const ncm = String(it.ncm || '').trim()
    const cfop = String(it.cfop || '').trim()
    const lc116 = String(it.lc116 || '').trim()
    const codMun = String(it.codigo_municipal || '').trim()
    const cnae = String(it.cnae || '').trim()
    const prodId = String(it.produtoId || it.produto || '').trim()
    const qtd = Number(it.quantidade) || 0
    const preco = Number(it.preco) || 0
    const hasText = Boolean(nome || prodId)
    const hasFiscal = Boolean(ncm || cfop || lc116 || codMun || cnae)
    const hasValue = qtd > 0 && preco > 0
    const isCompletelyEmpty = !hasText && !hasFiscal && !hasValue && (!tipo || tipo === '')
    return !isCompletelyEmpty
  })

  for (let k = 0; k < contractItems.length; k++) {
    const it = contractItems[k]
    const itNome = it.nome || `Item ${k + 1}`
    const tipo = (it.tipo_item || it.tipo || '').toLowerCase().trim()
    const isServico =
      tipo === 'servico' || tipo === 'serviço' || Boolean(it.lc116 || it.codigo_municipal)
    const isProduto = tipo === 'produto' || tipo === 'material' || Boolean(it.ncm)

    if (!isServico && !isProduto) {
      issues.push(`Item ${k + 1} sem classificação`)
    }
    if (isProduto) {
      const ncm = String(it.ncm || '').replace(/\D/g, '')
      if (!ncm || ncm.length < 4) {
        issues.push(`Item de material "${itNome}" sem NCM fiscal válido.`)
      }
    }
  }

  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set(
      'observacao_pendente',
      `VALIDACAO CON-002: pendencias=${JSON.stringify(issues)} | itens=${contractItems.length}`,
    )
    app.save(cr)
  }
})
