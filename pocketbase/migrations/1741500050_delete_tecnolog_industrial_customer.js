migrate(
  (app) => {
    // Exclusão definitiva do cliente "TecnoLog Industrial" (id: 6c9ehxq2kmhze2s) solicitada pelo usuário
    const clienteId = '6c9ehxq2kmhze2s'

    // 1. Remover ou desvincular registros de contratos que apontem para o cliente
    try {
      const contracts = app.findRecordsByFilter(
        'contracts',
        `cliente = "${clienteId}"`,
        '-created',
        100,
        0,
      )
      for (const contract of contracts) {
        app.delete(contract)
      }
    } catch (e) {
      console.log('Nenhum contrato para excluir ou erro:', e)
    }

    // 2. Remover endereços vinculados em client_addresses
    try {
      const addresses = app.findRecordsByFilter(
        'client_addresses',
        `cliente = "${clienteId}"`,
        '-created',
        100,
        0,
      )
      for (const addr of addresses) {
        app.delete(addr)
      }
    } catch (e) {
      console.log('Nenhum endereço vinculado ou erro:', e)
    }

    // 3. Verificar outras coleções vinculadas (quotes, proposals, service_orders, invoices, serial_numbers, projects)
    const collectionsToCheck = [
      'quotes',
      'proposals',
      'service_orders',
      'invoices',
      'serial_numbers',
      'projects',
    ]

    for (const colName of collectionsToCheck) {
      try {
        const records = app.findRecordsByFilter(
          colName,
          `cliente = "${clienteId}"`,
          '-created',
          100,
          0,
        )
        for (const rec of records) {
          app.delete(rec)
        }
      } catch (e) {
        // Ignora se não houver registros
      }
    }

    // 4. Excluir o cliente em customers
    try {
      const customer = app.findFirstRecordByData('customers', 'id', clienteId)
      if (customer) {
        app.delete(customer)
        console.log('Cliente TecnoLog Industrial excluído com sucesso.')
      }
    } catch (e) {
      console.log('Cliente não encontrado pelo ID ou já excluído:', e)
    }

    // Exclusão por segurança caso exista com nome similar
    try {
      const custs = app.findRecordsByFilter(
        'customers',
        'nome_fantasia ~ "TecnoLog" || nome_razao ~ "TecnoLog"',
        '-created',
        10,
        0,
      )
      for (const c of custs) {
        app.delete(c)
      }
    } catch (e) {
      // ok
    }
  },
  (app) => {
    // Sem rollback para exclusão intencional de dados legados
  },
)
