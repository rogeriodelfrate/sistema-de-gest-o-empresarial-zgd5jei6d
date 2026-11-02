/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set('observacao_pendente', '')
    app.save(cr)
  }
})
