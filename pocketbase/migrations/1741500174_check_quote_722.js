// pocketbase/migrations/1741500174_check_quote_722.js
migrate((app) => {
  const items = app.findRecordsByFilter('quote_items', 'orcamento = "722bclwm9y78adc"', '', 100, 0)
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule) {
    rule.set(
      'titulo',
      'Quote 722 items=' +
        items.length +
        ' Nomes: ' +
        items.map((x) => x.getString('nome_item')).join(' | '),
    )
    app.save(rule)
  }
})
