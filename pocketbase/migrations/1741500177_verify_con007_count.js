// pocketbase/migrations/1741500177_verify_con007_count.js
migrate((app) => {
  const con = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (con && rule) {
    const s = con.getString('itens_json')
    const arr = JSON.parse(s)
    rule.set('titulo', 'CON-007 itens_total=' + arr.length)
    rule.set('observacao_pendente', arr.map((x, idx) => idx + 1 + '. ' + x.nome).join(' | '))
    app.save(rule)
  }
})
