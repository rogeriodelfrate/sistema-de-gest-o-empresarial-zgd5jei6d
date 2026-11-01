// pocketbase/migrations/1741500169_inspect_all_contracts_items.js
migrate((app) => {
  const contracts = app.findRecordsByFilter('contracts', '', 'numero', 100, 0)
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
    rule.set('observacao_pendente', list.join(' | '))
    app.save(rule)
  }
})
