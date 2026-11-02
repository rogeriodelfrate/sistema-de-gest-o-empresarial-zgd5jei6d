/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')

  const c2Itens = c2 ? c2.get('itens_json') : null
  const c7Itens = c7 ? c7.get('itens_json') : null

  let c2Count = 0
  if (Array.isArray(c2Itens)) c2Count = c2Itens.length
  else if (typeof c2Itens === 'string') {
    try {
      c2Count = JSON.parse(c2Itens).length
    } catch (_) {}
  }

  let c7Count = 0
  if (Array.isArray(c7Itens)) c7Count = c7Itens.length
  else if (typeof c7Itens === 'string') {
    try {
      c7Count = JSON.parse(c7Itens).length
    } catch (_) {}
  }

  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set('observacao_pendente', `CON-002 itens: ${c2Count}, CON-007 itens: ${c7Count}`)
    app.save(cr)
  }
})
