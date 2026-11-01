// pocketbase/migrations/1741500179_clean_audit_rules.js
migrate((app) => {
  try {
    const rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
    if (rule) {
      app.delete(rule)
    }
  } catch (_) {}
})
