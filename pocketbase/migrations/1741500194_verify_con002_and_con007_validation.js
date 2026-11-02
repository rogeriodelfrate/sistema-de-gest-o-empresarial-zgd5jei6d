/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // Executar a exata mesma lógica do validador do cron_invoices.js para CON-002 e CON-007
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
    const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
    const isServico =
      tipoRaw === 'servico' ||
      tipoRaw === 'serviço' ||
      (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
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

  const deduplicateContractItemsList = function (rawList) {
    if (!rawList || !Array.isArray(rawList)) return []
    const result = []
    const indexMap = {}

    for (let i = 0; i < rawList.length; i++) {
      const it = rawList[i]
      if (!it) continue
      if (!isMeaningfulRawContractItem(it)) continue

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
        const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
        let isServ =
          tipoRaw === 'servico' ||
          tipoRaw === 'serviço' ||
          Boolean(!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))

        if (!isServ && !tipoRaw && (it.produtoId || it.produto)) {
          try {
            const prod = app.findRecordById('products', it.produtoId || it.produto)
            if (prod) {
              const pt = (prod.getString('tipo') || '').toLowerCase().trim()
              if (
                pt === 'servico' ||
                pt === 'serviço' ||
                Boolean(
                  !prod.getString('ncm') &&
                  (prod.getString('lc116') || prod.getString('codigo_municipal')),
                )
              ) {
                isServ = true
              }
            }
          } catch (_) {}
        }

        const rawNome = (it.nome || it.nome_item || '').trim()
        const ncmClean = isServ ? '' : sanitizeCleanDigits(it.ncm)
        const cfopClean = isServ ? '' : sanitizeCleanDigits(it.cfop)

        const normalizedItem = {
          id: it.id || 'item_' + i,
          produtoId: it.produtoId || it.produto || '',
          tipo_item: isServ ? 'servico' : 'produto',
          nome: rawNome,
          quantidade: qtd,
          preco: preco,
          subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
          ncm: ncmClean,
          cfop: cfopClean,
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
      const strJson = contract.getString('itens_json')

      if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
        const parsed = JSON.parse(strJson)
        if (Array.isArray(parsed)) {
          contractItems = parsed
        }
      } else if (Array.isArray(rawJson)) {
        if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
          const strFromBytes = String.fromCharCode.apply(null, rawJson)
          const parsed = JSON.parse(strFromBytes)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else {
          contractItems = rawJson
        }
      } else if (
        typeof rawJson === 'string' &&
        rawJson.trim() !== '' &&
        rawJson.trim() !== 'null'
      ) {
        const parsed = JSON.parse(rawJson)
        if (Array.isArray(parsed)) {
          contractItems = parsed
        }
      }
    } catch (parseErr) {}

    if (Array.isArray(contractItems) && contractItems.length > 0) {
      return deduplicateContractItemsList(contractItems)
    }
    return []
  }

  const validateContractForInvoice = function (contract) {
    const issues = []
    const clienteId = contract.getString('cliente')
    let cliente = null
    if (!clienteId) {
      issues.push('Contrato sem cliente vinculado.')
    } else {
      try {
        cliente = app.findFirstRecordByData('customers', 'id', clienteId)
      } catch (_) {}
      if (!cliente) {
        issues.push('Registro do cliente não encontrado no sistema.')
      } else {
        const doc = sanitizeCleanDigits(cliente.getString('documento'))
        if (!doc || (doc.length !== 11 && doc.length !== 14)) {
          issues.push(
            'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
          )
        }
        const emailFields = [
          'nota_email',
          'nota_email_2',
          'nota_email_3',
          'nota_email_4',
          'nota_email_5',
          'email',
        ]
        let hasValidEmail = false
        for (let ef = 0; ef < emailFields.length; ef++) {
          const valEm = (cliente.getString(emailFields[ef]) || '').trim()
          if (valEm && valEm.includes('@')) {
            hasValidEmail = true
            break
          }
        }
        if (!hasValidEmail) {
          issues.push('Falta de destinatário de e-mail para envio de nota no cadastro do cliente.')
        }
        const logradouro = (cliente.getString('logradouro') || '').trim()
        const cep = sanitizeCleanDigits(cliente.getString('cep'))
        if (!logradouro) {
          issues.push('Endereço do cliente sem logradouro informado.')
        }
        if (!cep || cep.length !== 8) {
          issues.push('CEP do cliente inválido ou ausente.')
        }
      }
    }

    const valorMensal = contract.getFloat('valor_mensal') || 0
    if (valorMensal <= 0) {
      issues.push('Valor mensal do contrato zerado ou não informado.')
    }

    const rawContractItems = getContractEffectiveItems(contract)
    const contractItems = rawContractItems.filter((it) => {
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

    if (contractItems.length === 0) {
      issues.push('Nenhum item vinculado à composição do contrato.')
    } else {
      for (let k = 0; k < contractItems.length; k++) {
        const it = contractItems[k]
        const itNome = (it?.nome || '').trim()
        const labelNome = itNome ? `"${itNome}"` : 'linha sem descrição'
        if (!itNome) {
          issues.push(`Composição com linha sem descrição (preencher o nome do item).`)
        }

        const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase().trim()
        let isServico =
          tipoItem === 'servico' ||
          tipoItem === 'serviço' ||
          Boolean(!tipoItem && (it.lc116 || it.codigo_municipal || it.cnae))
        let isProduto =
          tipoItem === 'produto' || tipoItem === 'material' || Boolean(!tipoItem && it.ncm)

        if (!isServico && !isProduto && (it.produtoId || it.produto)) {
          try {
            const pRec = app.findRecordById('products', it.produtoId || it.produto)
            if (pRec) {
              const pt = (pRec.getString('tipo') || '').toLowerCase().trim()
              if (pt === 'servico' || pt === 'serviço') {
                isServico = true
              } else if (pt === 'produto') {
                isProduto = true
              } else if (pRec.getString('lc116') || pRec.getString('codigo_municipal')) {
                isServico = true
              } else if (pRec.getString('ncm')) {
                isProduto = true
              }
            }
          } catch (_) {}
        }

        if (!isServico && !isProduto) {
          const docFiscalContrato = (
            contract.getString('documento_fiscal_tipo') || ''
          ).toLowerCase()
          const tipoContrato = (contract.getString('tipo_contrato') || '').toLowerCase()
          if (
            docFiscalContrato === 'nfse' ||
            tipoContrato.includes('manuten') ||
            tipoContrato.includes('software')
          ) {
            isServico = true
          } else if (docFiscalContrato === 'nfe') {
            isProduto = true
          }
        }

        if (!isServico && !isProduto) {
          issues.push(`Item ${labelNome} sem classificação (preencher tipo produto/serviço).`)
        }

        if (isServico) {
          let codMun = (it.codigo_municipal || '').trim()
          let lc116 = (it.lc116 || '').trim()
          let cnae = (it.cnae || '').trim()

          if ((!codMun || !lc116 || !cnae) && (it.produtoId || it.produto)) {
            try {
              const pRec = app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                if (!codMun)
                  codMun = (
                    pRec.getString('codigo_municipal') ||
                    pRec.getString('codigo_servico_municipal') ||
                    ''
                  ).trim()
                if (!lc116) lc116 = (pRec.getString('lc116') || '').trim()
                if (!cnae) cnae = (pRec.getString('cnae') || '').trim()
              }
            } catch (_) {}
          }

          if (!lc116) {
            issues.push(`Item de serviço ${labelNome} sem código de serviço LC 116.`)
          }
          if (!codMun) {
            issues.push(`Item de serviço ${labelNome} sem código municipal.`)
          }
          if (!cnae) {
            issues.push(`Item de serviço ${labelNome} sem CNAE cadastrado.`)
          }
        }

        if (isProduto) {
          let ncm = sanitizeCleanDigits(it.ncm)
          let cfop = sanitizeCleanDigits(it.cfop)

          if ((!ncm || !cfop) && (it.produtoId || it.produto)) {
            try {
              const pRec = app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                if (!ncm) ncm = sanitizeCleanDigits(pRec.getString('ncm'))
                if (!cfop) cfop = sanitizeCleanDigits(pRec.getString('cfop'))
              }
            } catch (_) {}
          }

          if (!ncm && !cfop && !it.produtoId && !it.produto) {
            issues.push(
              `Item ${labelNome} sem dados fiscais (precisa NCM/CFOP ou classificação como serviço).`,
            )
          } else {
            if (!ncm || ncm.length < 4) {
              issues.push(`Item de material ${labelNome} sem NCM fiscal válido.`)
            }
            if (!cfop || cfop.length < 4) {
              issues.push(`Item de material ${labelNome} sem CFOP cadastrado.`)
            }
          }
        }
      }
    }

    return {
      valido: issues.length === 0,
      pendencias: issues,
      cliente: cliente,
      items: contractItems,
    }
  }

  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')

  const val2 = c2 ? validateContractForInvoice(c2) : null
  const val7 = c7 ? validateContractForInvoice(c7) : null

  const report = {
    c2: val2
      ? {
          valido: val2.valido,
          itens_total: val2.items.length,
          item0_nome: val2.items[0] ? val2.items[0].nome : null,
          item0_tipo: val2.items[0] ? val2.items[0].tipo_item : null,
          pendencias: val2.pendencias,
        }
      : null,
    c7: val7
      ? {
          valido: val7.valido,
          itens_total: val7.items.length,
          item0_nome: val7.items[0] ? val7.items[0].nome : null,
          item0_tipo: val7.items[0] ? val7.items[0].tipo_item : null,
          item0_ncm: val7.items[0] ? val7.items[0].ncm : null,
          item0_cfop: val7.items[0] ? val7.items[0].cfop : null,
          pendencias: val7.pendencias,
        }
      : null,
  }

  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set('observacao_pendente', JSON.stringify(report))
    app.save(cr)
  }
})
