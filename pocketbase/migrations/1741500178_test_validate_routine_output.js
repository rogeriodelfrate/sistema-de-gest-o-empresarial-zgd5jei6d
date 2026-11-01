// pocketbase/migrations/1741500178_test_validate_routine_output.js
migrate((app) => {
  const sanitizeCleanDigits = function (str) {
    if (!str) return ''
    return String(str).replace(/\D/g, '')
  }

  const normalizeItemStr = function (val) {
    if (!val) return ''
    return String(val).trim().toLowerCase()
  }

  const round2Digits = function (num) {
    return Math.round((Number(num) || 0) * 100) / 100
  }

  const getContractItemDeduplicationKey = function (it) {
    const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase()
    const isServico = tipoRaw === 'servico' || (!tipoRaw && (it.lc116 || it.codigo_municipal))
    const tipo = isServico ? 'servico' : 'produto'
    const nome = normalizeItemStr(it.nome || it.nome_item)
    const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
    const produtoId = normalizeItemStr(it.produtoId || it.produto)

    if (tipo === 'servico') {
      const lc116 = normalizeItemStr(it.lc116)
      const codMun = normalizeItemStr(it.codigo_municipal)
      const cnae = normalizeItemStr(it.cnae)
      return (
        'servico|' + produtoId + '|' + nome + '|' + preco + '|' + lc116 + '|' + codMun + '|' + cnae
      )
    }

    const ncm = sanitizeCleanDigits(it.ncm)
    const cfop = sanitizeCleanDigits(it.cfop)
    return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
  }

  const deduplicateContractItemsList = function (rawList) {
    if (!rawList || !Array.isArray(rawList)) return []
    const result = []
    const indexMap = {}

    for (let i = 0; i < rawList.length; i++) {
      const it = rawList[i]
      if (!it) continue
      const key = getContractItemDeduplicationKey(it)
      const qtd = round2Digits(Number(it.quantidade) || 1)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)

      if (indexMap[key] !== undefined) {
        const targetIdx = indexMap[key]
        const target = result[targetIdx]
        const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
        target.quantidade = novaQtd
        target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
      } else {
        const normalizedItem = {
          id: it.id || 'item_' + i,
          produtoId: it.produtoId || it.produto || '',
          tipo_item:
            (it.tipo_item || it.tipo || '').toLowerCase() === 'servico' ? 'servico' : 'produto',
          nome: it.nome || it.nome_item || 'Item ' + (i + 1),
          quantidade: qtd,
          preco: preco,
          subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
          ncm: sanitizeCleanDigits(it.ncm),
          cfop: sanitizeCleanDigits(it.cfop) || '5102',
          codigo_municipal: (it.codigo_municipal || '').trim(),
          lc116: (it.lc116 || '').trim(),
          cnae: (it.cnae || '').trim(),
        }
        result.push(normalizedItem)
        indexMap[key] = result.length - 1
      }
    }

    return result
  }

  const getContractEffectiveItems = function (contract) {
    let contractItems = []
    try {
      const rawJson = contract.get('itens_json')
      if (rawJson) {
        if (Array.isArray(rawJson)) {
          contractItems = rawJson
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          contractItems = JSON.parse(rawJson)
        }
      }
    } catch (_) {}

    if (Array.isArray(contractItems) && contractItems.length > 0) {
      return deduplicateContractItemsList(contractItems)
    }

    const propostaId = (contract.getString('proposta_id') || '').trim()
    if (!propostaId) {
      return []
    }

    let orcamentoId = ''
    try {
      const prop = app.findFirstRecordByData('proposals', 'id', propostaId)
      if (prop) {
        orcamentoId = (prop.getString('orcamento_origem') || '').trim()
      }
    } catch (_) {}

    if (!orcamentoId) {
      return []
    }

    try {
      const qItems = app.findRecordsByFilter(
        'quote_items',
        'orcamento = "' + orcamentoId + '"',
        'created',
        200,
        0,
      )

      const fallbackItems = []
      for (let q = 0; q < qItems.length; q++) {
        const qi = qItems[q]
        const qtd = round2Digits(qi.getFloat('quantidade') || 1)
        const unit = round2Digits(qi.getFloat('preco_unitario') || 0)
        const sub = round2Digits(qi.getFloat('subtotal') || qtd * unit)
        const prodId = qi.getString('produto') || ''
        let prod = null
        if (prodId) {
          try {
            prod = app.findFirstRecordByData('products', 'id', prodId)
          } catch (_) {}
        }

        const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
        const isServ =
          qi.getString('tipo_item') === 'servico' ||
          matchedTipo === 'servico' ||
          matchedTipo === 'serviço' ||
          Boolean(
            !prod?.getString('ncm') &&
            (prod?.getString('lc116') || prod?.getString('codigo_servico_municipal')),
          )

        fallbackItems.push({
          id: qi.id,
          produtoId: prodId,
          tipo_item: isServ ? 'servico' : 'produto',
          nome: qi.getString('nome_item') || (prod ? prod.getString('nome') : 'Item da Proposta'),
          quantidade: qtd,
          preco: unit,
          subtotal: sub,
          ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
          cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
          codigo_municipal: isServ
            ? prod
              ? prod.getString('codigo_servico_municipal') || prod.getString('codigo_municipal')
              : '07498'
            : '',
          lc116: isServ ? (prod ? prod.getString('lc116') : '14.01') : '',
          cnae: isServ ? (prod ? prod.getString('cnae') : '') : '',
        })
      }

      return deduplicateContractItemsList(fallbackItems)
    } catch (_) {
      return []
    }
  }

  // Simular exatamente o loop de /backend/v1/contracts/validate-routine
  const activeContracts = app.findRecordsByFilter('contracts', 'status = "ativo"', 'numero', 100, 0)
  const report = []

  for (let i = 0; i < activeContracts.length; i++) {
    const c = activeContracts[i]
    const items = getContractEffectiveItems(c)
    report.push({
      id: c.id,
      numero: c.getString('numero'),
      nome: c.getString('nome'),
      itens_total: items.length,
      itens_resumo: items.map((it) => it.nome),
    })
  }

  const con007Sim = report.find((r) => r.numero === 'CON-007' || r.id === 'vmhc7koy4yhd0ki')
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule && con007Sim) {
    rule.set('titulo', 'Validação CON-007 itens_total=' + con007Sim.itens_total)
    rule.set(
      'descricao',
      'Itens vinculados (exatamente ' +
        con007Sim.itens_total +
        '): ' +
        con007Sim.itens_resumo.join(', '),
    )
    rule.set('aplicado_em', new Date().toISOString())
    app.save(rule)
  }
})
