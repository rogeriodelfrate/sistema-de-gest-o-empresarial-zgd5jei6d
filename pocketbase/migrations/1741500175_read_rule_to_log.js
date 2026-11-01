// pocketbase/migrations/1741500175_read_rule_to_log.js
migrate((app) => {
  const rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (rule) {
    console.log('[PROPOSTAS TOULOUSSE MOTIVO]:', rule.getString('motivo'))
    console.log('[QUOTES TOULOUSSE APLICADO_EM]:', rule.getString('aplicado_em'))
    console.log('[QUOTE 722 TITULO]:', rule.getString('titulo'))
  }
})
