// pocketbase/migrations/1786696100006_pause_cron_prova_leitura.js
//
// PAUSA DEFINITIVA do cron fantasma 'prova_leitura_user_id_message'.
//
// Histórico: o arquivo do hook foi apagado do repo e sobrescrito com
// cronRemove(...) (v0.0.836), mas o job continua disparando a cada minuto
// (logs de crons alternando status failed/ok) — o registro sobrevive no
// backend via deploy overlay, e nem cronRemove no load do hook nem o delete
// da linha _cron_settings (cleanup_cron_prova.js) o derrubaram.
//
// Mecanismo COMPROVADO da plataforma (mesmo da migration
// 1741500251_pause_contract_recurring_invoices.js): uma linha em
// _cron_settings com job=<id> e disabled=true pausa o job no scheduler —
// deixa de disparar mesmo que o cronAdd continue registrado, e sobrevive a
// novos deploys porque a coleção é da instância. Aqui usamos UPSERT
// (idempotente): cria a linha se não existir, força disabled=true se existir.
//
// NÃO toca em vigilia_emissoes nem em nenhum outro job.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('_cron_settings')
    const existing = app.findRecordsByFilter(
      '_cron_settings',
      "job='prova_leitura_user_id_message'",
      '',
      10,
      0,
    )
    if (existing.length > 0) {
      for (let i = 0; i < existing.length; i++) {
        const rec = existing[i]
        if (!rec.getBool('disabled')) {
          rec.set('disabled', true)
          app.save(rec)
        }
      }
    } else {
      const rec = new Record(col)
      rec.set('job', 'prova_leitura_user_id_message')
      rec.set('disabled', true)
      app.save(rec)
    }
  },
  (app) => {
    // Down: apenas des-pausa (não recria handler — ele nunca existiu aqui)
    const existing = app.findRecordsByFilter(
      '_cron_settings',
      "job='prova_leitura_user_id_message'",
      '',
      10,
      0,
    )
    for (let i = 0; i < existing.length; i++) {
      const rec = existing[i]
      rec.set('disabled', false)
      app.save(rec)
    }
  },
)
