migrate(
  (app) => {
    // 1741500201: Executar geração e emissão das faturas recorrentes de CON-007 e CON-009 hoje
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const base64EncodeUtf8 = function (str) {
      try {
        return $security.base64Encode(str)
      } catch (_) {
        return str
      }
    }

    const getIsoDateTimeSp = function () {
      const now = new Date()
      const offset = -3 * 60
      const local = new Date(now.getTime() + (offset + now.getTimezoneOffset()) * 60000)
      return local.toISOString().replace(/\.\d{3}Z$/, '-03:00')
    }

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 19
      try {
        const list = app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('Erro ao buscar último REC:', err)
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const today = new Date()
    const todayYmd = today.toISOString().slice(0, 10)
    const currentMonth = todayYmd.slice(0, 7)

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')

    const targetContractIds = ['vmhc7koy4yhd0ki', 'axno22mhmcefpci']

    for (let cIdx = 0; cIdx < targetContractIds.length; cIdx++) {
      const cId = targetContractIds[cIdx]
      let contract = null
      try {
        contract = app.findRecordById('contracts', cId)
      } catch (e) {
        console.warn('Contrato não encontrado:', cId)
        continue
      }
      if (!contract) continue

      const cNum = contract.getString('numero') || contract.id
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (clienteId) {
        try {
          cliente = app.findRecordById('customers', clienteId)
        } catch (_) {}
      }
      if (!cliente) {
        console.warn('Cliente não encontrado para contrato:', cNum)
        continue
      }

      // Verificar se já tem fatura emitida para este contrato neste mês
      const existingInvoices = app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}" && data_emissao ~ "${currentMonth}"`,
        '-created',
        10,
        0,
      )

      const alreadyEmitted = existingInvoices.find(
        (inv) => inv.getString('status') === 'Emitida' || Boolean(inv.getString('numero_provedor')),
      )
      if (alreadyEmitted) {
        console.log(
          `Contrato ${cNum} já possui fatura emitida no mês: ${alreadyEmitted.getString('numero')}`,
        )
        continue
      }

      // Obter itens efetivos
      let contractItems = []
      const strJson = contract.getString('itens_json')
      const rawJson = contract.get('itens_json')
      if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
        try {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) contractItems = parsed
        } catch (_) {}
      } else if (Array.isArray(rawJson)) {
        if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
          try {
            const strFromBytes = String.fromCharCode.apply(null, rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) contractItems = parsed
          } catch (_) {}
        } else {
          contractItems = rawJson
        }
      }

      if (contractItems.length === 0) {
        // Fallback para proposta vinculada (caso do CON-009)
        const propostaId = contract.getString('proposta_id')
        if (propostaId) {
          try {
            const prop = app.findRecordById('proposals', propostaId)
            const orcamentoId = prop ? prop.getString('orcamento_origem') : ''
            if (orcamentoId) {
              const qItems = app.findRecordsByFilter(
                'quote_items',
                `orcamento = "${orcamentoId}"`,
                'created',
                100,
                0,
              )
              for (let q = 0; q < qItems.length; q++) {
                const qi = qItems[q]
                const prodId = qi.getString('produto') || ''
                let prod = null
                if (prodId) {
                  try {
                    prod = app.findRecordById('products', prodId)
                  } catch (_) {}
                }
                const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
                const isServ =
                  qi.getString('tipo_item') === 'servico' ||
                  matchedTipo.includes('servi') ||
                  Boolean(!prod?.getString('ncm') && prod?.getString('lc116'))
                contractItems.push({
                  id: qi.id,
                  produtoId: prodId,
                  tipo_item: isServ ? 'servico' : 'produto',
                  nome:
                    qi.getString('nome_item') ||
                    (prod ? prod.getString('nome') : 'Item da Proposta'),
                  quantidade: qi.getFloat('quantidade') || 1,
                  preco: qi.getFloat('preco_unitario') || 0,
                  subtotal:
                    qi.getFloat('subtotal') ||
                    (qi.getFloat('quantidade') || 1) * (qi.getFloat('preco_unitario') || 0),
                  ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
                  cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
                  codigo_municipal: isServ
                    ? prod
                      ? prod.getString('codigo_municipal') ||
                        prod.getString('codigo_servico_municipal')
                      : '02798'
                    : '',
                  lc116: isServ ? (prod ? prod.getString('lc116') : '1.05') : '',
                  cnae: isServ ? (prod ? prod.getString('cnae') : '62.01-5-01') : '',
                })
              }
            }
          } catch (eProp) {
            console.warn('Erro ao obter itens da proposta para', cNum, eProp)
          }
        }
      }

      // Separar serviços e produtos
      let serviceItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'servico' || it.tipo === 'servico'),
      )
      let productItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'produto' || it.tipo === 'produto'),
      )

      const docTipo = (contract.getString('documento_fiscal_tipo') || '').toLowerCase()
      if (serviceItems.length === 0 && productItems.length === 0 && contractItems.length > 0) {
        if (docTipo === 'nfe') {
          productItems = contractItems
        } else {
          serviceItems = contractItems
        }
      }

      const groupsToCreate = []
      if (serviceItems.length > 0) {
        const valServ = serviceItems.reduce(
          (acc, it) =>
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
          0,
        )
        groupsToCreate.push({
          tipo: 'servico',
          tipoDoc: 'NFS-e',
          items: serviceItems,
          valor: Math.round(valServ * 100) / 100,
        })
      }
      if (productItems.length > 0) {
        const valProd = productItems.reduce(
          (acc, it) =>
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
          0,
        )
        groupsToCreate.push({
          tipo: 'produto',
          tipoDoc: 'NF-e',
          items: productItems,
          valor: Math.round(valProd * 100) / 100,
        })
      }

      const diaVenc = contract.getInt('dia_vencimento') || 10
      let vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
      if (vencDate <= today) {
        vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
      }
      const vencYmd = vencDate.toISOString().slice(0, 10)

      for (let g = 0; g < groupsToCreate.length; g++) {
        const grp = groupsToCreate[g]
        const recNum = getNextRecInvoiceNumber()

        const inv = new Record(invoicesCol)
        inv.set('numero', recNum)
        inv.set('cliente', cliente.id)
        inv.set('tipo', grp.tipo)
        inv.set('data_emissao', todayYmd)
        inv.set('data_vencimento', vencYmd)
        inv.set('status', 'Rascunho')
        inv.set('valor', grp.valor)
        if (grp.tipo === 'servico') {
          inv.set('valor_servicos', grp.valor)
          inv.set('valor_produtos', 0)
        } else {
          inv.set('valor_produtos', grp.valor)
          inv.set('valor_servicos', 0)
        }
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura recorrente (${grp.tipoDoc}) gerada pelo contrato ${cNum} (${contract.getString('nome')})`,
        )
        inv.set('historico_status', [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo: `Fatura ${recNum} criada para o contrato ${cNum} (${grp.tipoDoc}) com ${grp.items.length} item(ns).`,
          },
        ])

        app.save(inv)
        console.log(`Fatura criada com sucesso: ${recNum} para contrato ${cNum} (${grp.tipoDoc})`)

        for (let k = 0; k < grp.items.length; k++) {
          const it = grp.items[k]
          const qtd = Number(it.quantidade) || 1
          const precoUnit = Number(it.preco) || 0
          const subtotal = Number(it.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'nome_item',
            it.nome || (grp.tipo === 'servico' ? 'Serviço Contratual' : 'Material'),
          )
          invItem.set('quantidade', qtd)
          invItem.set('preco_unitario', precoUnit)
          invItem.set('subtotal', subtotal)
          if (it.produtoId) invItem.set('produto', it.produtoId)
          if (it.ncm) invItem.set('ncm', it.ncm)
          if (it.cfop) invItem.set('cfop', it.cfop)
          if (it.lc116) invItem.set('lc116', it.lc116)
          if (it.cnae) invItem.set('cnae', it.cnae)
          if (it.codigo_municipal) invItem.set('codigo_municipal', it.codigo_municipal)
          invItem.set('aliquota_imposto', 0)
          invItem.set('valor_imposto', 0)
          app.save(invItem)
        }
      }
    }
  },
  (app) => {
    // Reverter apenas as faturas geradas nesta migração caso haja rollback
    try {
      const invs = app.findRecordsByFilter(
        'invoices',
        'numero = "REC-0020" || numero = "REC-0021"',
        '',
        10,
        0,
      )
      for (let i = 0; i < invs.length; i++) {
        const invId = invs[i].id
        const its = app.findRecordsByFilter('invoice_items', `fatura = "${invId}"`, '', 100, 0)
        for (let j = 0; j < its.length; j++) {
          app.delete(its[j])
        }
        app.delete(invs[i])
      }
    } catch (_) {}
  },
)
