/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')

  let c2Count = 0
  let c7Count = 0

  const s2 = c2 ? c2.getString('itens_json') : ''
  if (s2) {
    try {
      c2Count = JSON.parse(s2).length
    } catch (_) {}
  }

  const s7 = c7 ? c7.getString('itens_json') : ''
  if (s7) {
    try {
      c7Count = JSON.parse(s7).length
    } catch (_) {}
  }

  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set(
      'observacao_pendente',
      `CONFIRMACAO FINAL: CON-002 itens: ${c2Count}, CON-007 itens: ${c7Count}`,
    )
    app.save(cr)
  }
})
