// ============================================================================
// CLEANUP v0.0.803 (TEMPORÁRIO — remover na próxima rodada): remove do
// agendador os crons de diagnóstico desta investigação. O registro de cron
// SOBREVIVE ao deploy/apagamento do arquivo (list_scheduled_jobs juntado de
// _cron_settings), então só o cronRemove EXPLÍCITO resolve. Idempotente:
// cronRemove em try/catch + guard contra re-registro (flag no callback).
// NÃO mexe em nenhum outro job (contract_recurring_invoices permanece PAUSADO
// pela migration 1741500251; os demais são de rotina ativa).
// ============================================================================
try {
  cronRemove('nfse_listagem_rd_oneshot')
} catch (_) {}
try {
  cronRemove('nfse_listagem_rd_oneshot2')
} catch (_) {}
try {
  cronRemove('nfse_status_probe_rd') // já apagado na rodada anterior; garantia
} catch (_) {}
