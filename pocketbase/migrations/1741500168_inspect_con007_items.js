// pocketbase/migrations/1741500168_inspect_con007_items.js
migrate((app) => {
  const con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (con007 && rule) {
    const asString = con007.getString('itens_json')
    const p = JSON.parse(asString)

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
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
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

    const dedup = deduplicateContractItemsList(p)
    const produtos = dedup.filter((it) => it.tipo_item === 'produto')
    const servicos = dedup.filter((it) => it.tipo_item === 'servico')

    rule.set(
      'observacao_pendente',
      'rawCount=' +
        p.length +
        ' dedupTotal=' +
        dedup.length +
        ' produtos=' +
        produtos.length +
        ' servicos=' +
        servicos.length,
    )
    rule.set('descricao', 'Nomes: ' + dedup.map((x) => x.nome).join(' ; '))
    app.save(rule)
  }
})
