// pocketbase/migrations/1741500170_check_toulousse.js
migrate((app) => {
  const contracts = app.findRecordsByFilter(
    'contracts',
    'nome ~ "Toulousse" || cliente ~ "Toulousse"',
    '',
    10,
    0,
  )
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule) {
    const list = []
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i]
      const str = c.getString('itens_json')
      let count = 0
      try {
        if (str) {
          const parsed = JSON.parse(str)
          if (Array.isArray(parsed)) count = parsed.length
        }
      } catch (_) {}
      list.push(
        c.getString('numero') + ': id=' + c.id + ' nome=' + c.getString('nome') + ' itens=' + count,
      )
    }

    // Também verificar clientes com nome Toulousse
    const customers = app.findRecordsByFilter(
      'customers',
      'nome_razao ~ "Toulousse" || nome_fantasia ~ "Toulousse"',
      '',
      10,
      0,
    )
    const custs = []
    for (let j = 0; j < customers.length; j++) {
      custs.push(
        customers[j].id +
          ': ' +
          (customers[j].getString('nome_razao') || customers[j].getString('nome_fantasia')),
      )
    }

    rule.set(
      'observacao_pendente',
      'Contracts: ' + list.join(' ; ') + ' | Customers: ' + custs.join(' ; '),
    )
    app.save(rule)
  }
})
