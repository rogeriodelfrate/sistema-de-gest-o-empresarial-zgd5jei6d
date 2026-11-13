/// <reference path="../pb_data/types.d.ts" />
/**
 * 1778000006 — Cria a coleção fleet_settings (singleton) com:
 * - email_rodizio_ativo: bool — liga/desliga o e-mail diário de rodízio (cron 07:00 UTC)
 * - email_rodizio_destino: text — destinatário(s) do e-mail (separados por vírgula)
 *
 * PADRÃO CORRETO (mesmo do 1741500017_create_email_settings): app.findCollectionByNameOrId
 * LANÇA "sql: no rows in result set" quando a collection não existe — por isso SEMPRE
 * dentro de try/catch (nunca usar como teste de existência fora de try).
 * Idempotente: só cria se não existir.
 */
migrate(
  (app) => {
    // 1. Criar a coleção fleet_settings (se ainda não existir)
    try {
      app.findCollectionByNameOrId('fleet_settings')
    } catch (_) {
      const collection = new Collection({
        name: 'fleet_settings',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'singleton_key', type: 'text', required: true },
          { name: 'email_rodizio_ativo', type: 'bool', required: false },
          { name: 'email_rodizio_destino', type: 'text', required: false },
          { name: 'observacoes', type: 'text', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_fleet_settings_singleton ON fleet_settings (singleton_key)',
        ],
      })
      app.save(collection)
    }

    // 2. Registro singleton padrão — toggle DESLIGADO por padrão (nada é enviado sem opt-in)
    try {
      app.findFirstRecordByData('fleet_settings', 'singleton_key', 'fleet')
    } catch (_) {
      const col = app.findCollectionByNameOrId('fleet_settings')
      const rec = new Record(col)
      rec.set('singleton_key', 'fleet')
      rec.set('email_rodizio_ativo', false)
      rec.set('email_rodizio_destino', '')
      rec.set('observacoes', '')
      app.save(rec)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fleet_settings')
      app.delete(col)
    } catch (_) {}
  },
)
