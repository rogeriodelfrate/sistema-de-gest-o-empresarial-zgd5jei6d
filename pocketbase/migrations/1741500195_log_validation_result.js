/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    const raw = cr.getString('observacao_pendente')
    // Imprimir no console do backend para registrar nos logs de hooks
    console.log('[AUDITORIA_VALIDACAO_CON_002_007]', raw)
  }
})
