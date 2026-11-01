// pocketbase/migrations/1741500173_check_orcamentos.js
migrate((app) => {
  const quotes = app.findRecordsByFilter('quotes', 'cliente = "dgm6xfc7ojava6u"', '', 10, 0)
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule) {
    const list = []
    for (let i = 0; i < quotes.length; i++) {
      const q = quotes[i]
      const items = app.findRecordsByFilter('quote_items', 'orcamento = "' + q.id + '"', '', 100, 0)
      list.push(
        'Quote ' +
          q.getString('numero') +
          ' (id=' +
          q.id +
          ' items=' +
          items.length +
          ' desc=' +
          q.getString('descricao') +
          ')',
      )
    }
    rule.set('aplicado_em', list.join(' ; '))
    app.save(rule)
  }
})
