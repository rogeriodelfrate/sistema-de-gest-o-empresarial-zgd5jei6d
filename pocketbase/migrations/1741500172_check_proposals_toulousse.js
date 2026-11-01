// pocketbase/migrations/1741500172_check_proposals_toulousse.js
migrate((app) => {
  const props = app.findRecordsByFilter('proposals', 'cliente = "dgm6xfc7ojava6u"', '', 10, 0)
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule) {
    const list = []
    for (let i = 0; i < props.length; i++) {
      const pr = props[i]
      let qCount = 0
      const orcId = pr.getString('orcamento_origem')
      if (orcId) {
        const found = app.findRecordsByFilter(
          'quote_items',
          'orcamento = "' + orcId + '"',
          '',
          100,
          0,
        )
        qCount = found.length
      }
      list.push(
        'Prop ' +
          pr.getString('numero') +
          ' (id=' +
          pr.id +
          ' orc=' +
          orcId +
          ' qItems=' +
          qCount +
          ' desc=' +
          pr.getString('descricao') +
          ')',
      )
    }
    rule.set('motivo', list.join(' ; '))
    app.save(rule)
  }
})
