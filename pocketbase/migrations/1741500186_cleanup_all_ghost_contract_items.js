/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const isMeaningfulRawContractItem = function (it) {
    if (!it) return false
    const rawNome = String(it.nome || it.nome_item || '').trim()
    const isPlaceholderName =
      !rawNome ||
      /^item\s*\d+$/i.test(rawNome) ||
      rawNome.toLowerCase() === 'novo item' ||
      rawNome.toLowerCase() === 'item'

    const prodId = String(it.produtoId || it.produto || '').trim()
    const hasFiscal = Boolean(
      String(it.ncm || '').trim() ||
      String(it.cfop || '').trim() ||
      String(it.lc116 || '').trim() ||
      String(it.codigo_municipal || '').trim() ||
      String(it.cnae || '').trim(),
    )
    const qtd = Number(it.quantidade) || 0
    const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
    const hasValue = qtd > 0 && preco > 0

    if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
      return false
    }
    return true
  }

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
    const filtered = parsed.filter((it) => isMeaningfulRawContractItem(it))

    const rem = origCount - filtered.length
    if (rem > 0) {
      c.set('itens_json', filtered.length > 0 ? JSON.stringify(filtered) : null)
      app.save(c)
      totalRemoved += rem
      cleaned.push(cNum + `(-${rem})`)
    }
  }

  try {
    const rule = app.findFirstRecordByData(
      'combined_rules',
      'slug',
      'contratos_itens_limpeza_audit',
    )
    if (rule) {
      rule.set(
        'detalhes',
        `Limpeza rigorosa de placeholders: ${totalRemoved} linhas residuais removidas em: ${cleaned.join(', ')}`,
      )
      app.save(rule)
    }
  } catch (_) {}
})
