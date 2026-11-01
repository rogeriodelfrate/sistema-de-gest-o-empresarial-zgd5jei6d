migrate(
  (app) => {
    // Dispara a rotina real de contratos diretamente no backend PocketBase
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = app.findRecordsByFilter('invoices', 'numero ~ "REC-"', '-created', 200, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (_) {}
      if (maxSeq === 0) {
        maxSeq = 17
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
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
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro do cliente.',
            )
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

      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        if (rawJson) {
          if (Array.isArray(rawJson)) {
            contractItems = rawJson
          } else if (typeof rawJson === 'string') {
            contractItems = JSON.parse(rawJson)
          }
        }
      } catch (_) {
        issues.push('Erro ao decodificar a lista de itens do contrato (itens_json inválido).')
      }

      if (contractItems.length === 0) {
        issues.push('Nenhum item vinculado à composição do contrato.')
      } else {
        for (let k = 0; k < contractItems.length; k++) {
          const it = contractItems[k]
          const itNome = it?.nome || 'Item ' + (k + 1)
          const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase()
          const isServico =
            tipoItem === 'servico' || (!tipoItem && (it.lc116 || it.codigo_municipal))
          const isProduto = tipoItem === 'produto' || (!tipoItem && it.ncm)

          if (!isServico && !isProduto) {
            issues.push(
              'Item "' + itNome + '": tipo indefinido (precisa ser produto/locação ou serviço).',
            )
          }
          if (isServico) {
            const codMun = (it.codigo_municipal || '').trim()
            const lc116 = (it.lc116 || '').trim()
            if (!codMun && !lc116) {
              issues.push('Item de serviço "' + itNome + '" sem Código Municipal nem LC 116.')
            }
          }
          if (isProduto) {
            const ncm = sanitizeCleanDigits(it.ncm)
            const cfop = sanitizeCleanDigits(it.cfop)
            if (!ncm || ncm.length < 4) {
              issues.push('Item de material/locação "' + itNome + '" sem NCM fiscal válido.')
            }
            if (!cfop || cfop.length < 4) {
              issues.push('Item de material/locação "' + itNome + '" sem CFOP cadastrado.')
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

    const today = new Date()
    const currentMonth = today.toISOString().slice(0, 7)
    const todayYmd = today.toISOString().slice(0, 10)

    const targetNums = ['CON-007', 'CON-009', 'CON-010']
    const executionReport = []

    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    for (let i = 0; i < targetNums.length; i++) {
      const num = targetNums[i]
      let contract = null
      try {
        contract = app.findFirstRecordByData('contracts', 'numero', num)
      } catch (_) {}

      if (!contract) {
        executionReport.push({
          numero: num,
          status: 'NAO_ENCONTRADO',
          pendencias: ['Contrato não localizado no banco.'],
        })
        continue
      }

      const diaRef = contract.getInt('dia_referencia') || contract.getInt('dia_emissao') || 1
      const validation = validateContractForInvoice(contract)

      if (!validation.valido) {
        // Registra a pendência exata sem forçar emissão (emissão automática só para contrato aprovado)
        executionReport.push({
          numero: num,
          contrato_id: contract.id,
          nome: contract.getString('nome'),
          dia_referencia: diaRef,
          status: 'PENDENCIA_VALIDACAO',
          pendencias: validation.pendencias,
          motivo_bloqueio:
            'Contrato reprovado na validação fiscal/composição: ' +
            validation.pendencias.join('; '),
        })
        continue
      }

      // Se válido, checa se já existe fatura emitida no período
      const existingInvoices = app.findRecordsByFilter(
        'invoices',
        'contrato_id = "' + contract.id + '" && data_emissao ~ "' + currentMonth + '"',
        '-created',
        10,
        0,
      )

      const alreadyEmitted = existingInvoices.find(
        (inv) => inv.getString('status') === 'Emitida' || Boolean(inv.getString('numero_provedor')),
      )

      if (alreadyEmitted) {
        executionReport.push({
          numero: num,
          contrato_id: contract.id,
          nome: contract.getString('nome'),
          dia_referencia: diaRef,
          status: 'JA_EMITIDA',
          fatura_numero: alreadyEmitted.getString('numero'),
          motivo: 'Fatura ' + alreadyEmitted.getString('numero') + ' já emitida para o período.',
        })
        continue
      }

      // Separação de itens
      const contractItems = validation.items
      let serviceItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'servico' || it.tipo === 'servico'),
      )
      let productItems = contractItems.filter(
        (it) =>
          it &&
          (it.tipo_item === 'produto' ||
            it.tipo === 'produto' ||
            contract.getString('modalidade') === 'Locação' ||
            contract.getString('documento_fiscal_tipo') === 'nfe'),
      )

      if (serviceItems.length === 0 && productItems.length === 0 && contractItems.length > 0) {
        if (
          contract.getString('tipo_contrato') === 'Locação de Equipamentos' ||
          contract.getString('modalidade') === 'Locação' ||
          contract.getString('documento_fiscal_tipo') === 'nfe'
        ) {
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

      const faturasCriadas = []
      for (let g = 0; g < groupsToCreate.length; g++) {
        const grp = groupsToCreate[g]
        const nextRecNum = getNextRecInvoiceNumber()

        const inv = new Record(invoicesCol)
        inv.set('numero', nextRecNum)
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', grp.tipo)
        inv.set('data_emissao', todayYmd)

        const diaVenc = contract.getInt('dia_vencimento') || 10
        let vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
        if (vencDate <= today) {
          vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
        }
        inv.set('data_vencimento', vencDate.toISOString().slice(0, 10))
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
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          'Fatura recorrente (' +
            grp.tipoDoc +
            ') gerada pelo contrato ' +
            num +
            ' (' +
            contract.getString('nome') +
            ')',
        )
        inv.set('historico_status', [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo:
              'Fatura ' + nextRecNum + ' criada pela rotina de contratos com proteção idempotente.',
          },
        ])
        app.save(inv)

        for (let k = 0; k < grp.items.length; k++) {
          const it = grp.items[k]
          const qtd = Number(it.quantidade) || 1
          const precoUnit = Number(it.preco) || 0
          const subtotal = Number(it.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'nome_item',
            it.nome || (grp.tipo === 'servico' ? 'Serviço Contratual' : 'Equipamento em Locação'),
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

        faturasCriadas.push({
          numero: nextRecNum,
          tipo: grp.tipo,
          tipoDoc: grp.tipoDoc,
          valor: grp.valor,
        })
      }

      executionReport.push({
        numero: num,
        contrato_id: contract.id,
        nome: contract.getString('nome'),
        dia_referencia: diaRef,
        status: 'FATURAS_GERADAS',
        faturas: faturasCriadas,
      })
    }

    // Grava o resultado da execução na company_settings para auditoria persistente
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs) {
        let cfg = {}
        try {
          cfg = JSON.parse(cs.getString('configuracoes_globais_json') || '{}')
        } catch (_) {}
        cfg.rotina_contratos_dia1_execucao = {
          executado_em: new Date().toISOString(),
          relatorio: executionReport,
        }
        cs.set('configuracoes_globais_json', JSON.stringify(cfg))
        app.save(cs)
      }
    } catch (_) {}
  },
  () => {},
)
