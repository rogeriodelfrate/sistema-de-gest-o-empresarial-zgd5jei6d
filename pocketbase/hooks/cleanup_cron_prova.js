// TEMPORÁRIO: remove o cron fantasma prova_leitura_user_id_message (arquivo do
// hook já não existe mais; o registro sobreviveu ao boot via _cron_settings).
try {
  cronRemove('prova_leitura_user_id_message')
} catch (e) {
  console.warn('[CLEANUP] cronRemove: ' + e)
}
try {
  const rec = $app.findFirstRecordByFilter('_cron_settings', "job='prova_leitura_user_id_message'")
  if (rec) {
    $app.delete(rec)
    console.log('[CLEANUP] linha _cron_settings removida')
  }
} catch (e) {
  console.warn('[CLEANUP] _cron_settings: ' + e)
}
console.log('[CLEANUP] ok')
