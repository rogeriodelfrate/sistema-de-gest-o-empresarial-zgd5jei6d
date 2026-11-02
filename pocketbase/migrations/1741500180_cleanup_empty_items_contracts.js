/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const contracts = app.findRecordsByFilter('contracts', '', 'numero', 500, 0)
  const cleaned = []
  let totalRemoved = 0

  for (let i = 0; i < contracts.length; i++) {
    const c = contracts[i]
    const cNum = c.getString('numero') || c.id
    const rawItens = c.get('itens_json')
    if (!rawItens) continue

    let parsed = []
    if (Array.isArray(rawItens)) {
      parsed = rawItens
    } else if (typeof rawItens === 'string') {
      try {
        parsed = JSON.parse(rawItens)
      } catch (_) {
        parsed = []
      }
    }

    if (!Array.isArray(parsed) || parsed.length === 0) continue

    const origCount = parsed.length
    const filtered = parsed.filter((it) => {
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

    const rem = origCount - filtered.length
    if (rem > 0) {
      c.set('itens_json', filtered.length > 0 ? filtered : null)
      app.save(c)
      totalRemoved += rem
      cleaned.push(cNum + `(-${rem})`)
    }
  }

  // Audit record in combined_rules
  try {
    const rule = app.findFirstRecordByData(
      'combined_rules',
      'slug',
      'contratos_itens_limpeza_audit',
    )
    if (rule) {
      rule.set(
        'detalhes',
        `Limpeza realizada: ${totalRemoved} linhas vazias removidas em: ${cleaned.join(', ')}`,
      )
      app.save(rule)
    }
  } catch (_) {}
})
