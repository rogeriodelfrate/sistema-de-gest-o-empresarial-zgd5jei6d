cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    const today = new Date()
    const currentDay = today.getDate()
    const currentMonth = today.toISOString().slice(0, 7) // YYYY-MM

    // Buscar configurações fiscais
    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    // Buscar contratos recorrentes ativos com emissão automática
    const contracts = $app.findRecordsByFilter(
      'contracts',
      'status = "Ativo" && recorrente = true && automatico = true',
      'created',
      100,
      0,
    )

    let createdCount = 0
    let emittedCount = 0

    const invoicesCol = $app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = $app.findCollectionByNameOrId('invoice_items')

    for (let i = 0; i < contracts.length; i++) {
      const contract = contracts[i]
      const diaRef = contract.getInt('dia_referencia') || 1
      const intervalo = contract.getString('intervalo') || 'Mensal'

      let shouldRun = false
      if (intervalo === 'Mensal' && currentDay === diaRef) {
        shouldRun = true
      } else if (
        intervalo === 'Quinzenal' &&
        (currentDay === diaRef || currentDay === diaRef + 15)
      ) {
        shouldRun = true
      } else if (intervalo === 'Semanal') {
        // diaRef 0-6 (domingo a sábado)
        if (today.getDay() === diaRef % 7) {
          shouldRun = true
        }
      }

      if (!shouldRun) continue

      // Checar duplicidade no período atual
      const existingInvoices = $app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}" && data_emissao ~ "${currentMonth}"`,
        '-created',
        1,
        0,
      )

      if (existingInvoices.length > 0) {
        // Já gerou fatura neste período
        continue
      }

      // 1. Ler e parsear itens_json do contrato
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
      } catch (parseErr) {
        console.warn(
          `[cron_invoices] Contrato ${contract.getString('numero')} erro ao parsear itens_json:`,
          parseErr,
        )
      }

      // Separar serviços e produtos (NUNCA mistos: NF-e materiais e NFS-e serviços são notas e faturas separadas)
      const serviceItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'servico' || it.tipo === 'servico'),
      )
      const productItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'produto' || it.tipo === 'produto'),
      )

      const totalContractValue = contract.getFloat('valor_mensal') || 0

      // REGRA: Se o contrato NÃO tiver itens cadastrados:
      // Criar a fatura em "Aguardando emissão manual - sem itens vinculados" (Rascunho)
      // e NÃO chamar emissão automática nem tentar envio ao Focus — sem erro para o usuário.
      if (contractItems.length === 0) {
        const count = $app.countRecords('invoices') + 1
        const numero = 'NFS-' + String(count).padStart(4, '0')

        const inv = new Record(invoicesCol)
        inv.set('numero', numero)
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', 'servico')
        inv.set('data_emissao', today.toISOString().slice(0, 10))

        const venc = new Date(today.getTime() + 10 * 24 * 60 * 60 * 1000)
        inv.set('data_vencimento', venc.toISOString().slice(0, 10))
        inv.set('status', 'Rascunho')
        inv.set('valor', totalContractValue)
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura gerada pelo contrato ${contract.getString('numero')} | Aguardando emissão manual - sem itens vinculados`,
        )

        $app.save(inv)
        createdCount++
        console.log(
          `[cron_invoices] Fatura ${numero} criada para contrato ${contract.getString('numero')} em Rascunho (sem itens cadastrados).`,
        )
        continue
      }

      // Se há itens cadastrados: gerar faturas separadas para serviços e produtos (nunca mistas)
      const groupsToCreate = []

      if (serviceItems.length > 0) {
        const valServ = serviceItems.reduce(
          (acc, it) =>
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 0) * (Number(it.preco) || 0)),
          0,
        )
        groupsToCreate.push({
          tipo: 'servico',
          prefix: 'NFS-',
          items: serviceItems,
          valor: Math.round(valServ * 100) / 100,
        })
      }

      if (productItems.length > 0) {
        const valProd = productItems.reduce(
          (acc, it) =>
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 0) * (Number(it.preco) || 0)),
          0,
        )
        groupsToCreate.push({
          tipo: 'produto',
          prefix: 'NFE-',
          items: productItems,
          valor: Math.round(valProd * 100) / 100,
        })
      }

      for (let g = 0; g < groupsToCreate.length; g++) {
        const group = groupsToCreate[g]
        const count = $app.countRecords('invoices') + 1
        const numero = group.prefix + String(count).padStart(4, '0')

        const inv = new Record(invoicesCol)
        inv.set('numero', numero)
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', group.tipo)
        inv.set('data_emissao', today.toISOString().slice(0, 10))

        const venc = new Date(today.getTime() + 10 * 24 * 60 * 60 * 1000)
        inv.set('data_vencimento', venc.toISOString().slice(0, 10))
        inv.set('status', 'Rascunho')
        inv.set('valor', group.valor)
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura automática (${group.tipo === 'servico' ? 'NFS-e de Serviços' : 'NF-e de Materiais'}) do contrato ${contract.getString('numero')}`,
        )

        $app.save(inv)
        createdCount++

        // Criar as linhas correspondentes na coleção invoice_items vinculadas à fatura nova
        for (let k = 0; k < group.items.length; k++) {
          const itData = group.items[k]
          const qtd = Number(itData.quantidade) || 1
          const precoUnit = Number(itData.preco) || 0
          const subtotal = Number(itData.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'descricao',
            itData.nome ||
              (group.tipo === 'servico' ? 'Serviço Recorrente' : 'Material Recorrente'),
          )
          invItem.set('quantidade', qtd)
          invItem.set('preco_unitario', precoUnit)
          invItem.set('subtotal', subtotal)
          invItem.set('aliquota_imposto', 0)
          invItem.set('valor_imposto', 0)

          if (itData.produtoId) {
            invItem.set('produto', itData.produtoId)
          }

          $app.save(invItem)
        }

        console.log(
          `[cron_invoices] Fatura ${numero} (${group.tipo}) criada com ${group.items.length} itens para contrato ${contract.getString('numero')}.`,
        )
      }
    }

    console.log(
      `[cron_invoices] Concluído: ${createdCount} faturas geradas, ${emittedCount} emitidas.`,
    )
  } catch (err) {
    console.error('[cron_invoices] Erro na execução:', err)
  }
})
