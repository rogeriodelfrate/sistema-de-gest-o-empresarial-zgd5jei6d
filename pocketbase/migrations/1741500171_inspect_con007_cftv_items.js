// pocketbase/migrations/1741500171_inspect_con007_cftv_items.js
migrate((app) => {
  const con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (con007 && rule) {
    const asString = con007.getString('itens_json')
    const p = JSON.parse(asString)
    rule.set(
      'observacao_pendente',
      'Total: ' + p.length + ' Itens: ' + p.map((x, idx) => idx + 1 + '. ' + x.nome).join(' | '),
    )
    app.save(rule)
  }
})
