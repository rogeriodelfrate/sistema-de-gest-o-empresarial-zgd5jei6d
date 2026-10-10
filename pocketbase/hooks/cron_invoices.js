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

      // Gerar número sequencial de fatura
      const count = $app.countRecords('invoices') + 1
      const numero = 'NFS-' + String(count).padStart(4, '0')

      const invoice = new Record(invoicesCol)
      invoice.set('numero', numero)
      invoice.set('cliente', contract.getString('cliente'))
      invoice.set('tipo', 'servico')
      invoice.set('data_emissao', today.toISOString().slice(0, 10))

      const vencimento = new Date(today.getTime() + 10 * 24 * 60 * 60 * 1000)
      invoice.set('data_vencimento', vencimento.toISOString().slice(0, 10))
      invoice.set('status', 'Rascunho')
      invoice.set('valor', contract.getFloat('valor_mensal'))
      invoice.set('custo_total', 0)
      invoice.set('margem', 100)
      invoice.set('provedor', fs ? fs.getString('provedor') || 'manual' : 'manual')
      invoice.set('contrato_id', contract.id)
      invoice.set(
        'observacoes',
        `Fatura automática gerada pelo contrato ${contract.getString('numero')}`,
      )

      // Tentar emissão se provedor estiver conectado
      if (fs && fs.getString('provedor') !== 'nenhum' && fs.getBool('conectado')) {
        // Provedor ativo configurado: simular/emitir
        try {
          invoice.set('status', 'Emitida')
          const autoNum = 'DOC-' + Math.floor(100000 + Math.random() * 900000)
          invoice.set('numero_provedor', autoNum)
          invoice.set(
            'url_provedor',
            '/backend/v1/fiscal/nfe/' + encodeURIComponent(autoNum) + '/danfe',
          )
          emittedCount++
        } catch (emitErr) {
          invoice.set('status', 'Rascunho')
          invoice.set(
            'observacoes',
            invoice.getString('observacoes') + ' | Falha na emissão automática: ' + String(emitErr),
          )
        }
      }

      $app.save(invoice)
      createdCount++
    }

    console.log(
      `[cron_invoices] Concluído: ${createdCount} faturas geradas, ${emittedCount} emitidas.`,
    )
  } catch (err) {
    console.error('[cron_invoices] Erro na execução:', err)
  }
})
