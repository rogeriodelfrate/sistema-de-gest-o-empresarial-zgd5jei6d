/**
 * Migration 10000000000023 — Numeração DPS: espelho do último autorizado.
 *
 * Complemento da 10000000000022 (que subiu proximo_numero_nfse para 1723):
 * o provedor (Focus) já autorizou notas até o número 1722 — a fatura que
 * tentou 1723 (REC anterior) foi rejeitada E0014 "DPS já existe". O campo
 * ultimo_numero_nfse_autorizado ficou em 1707 porque gravações antigas não
 * passavam pela guarda "só autorização consome DPS".
 *
 * Padrão JSVM: migrate((app) => ...) — callback recebe `app`, nunca $app.
 * Idempotente: no-op se já >= 1722 (nunca rebaixa).
 */
migrate(
  (app) => {
    let rec = null
    try {
      rec = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (err) {
      console.warn('[migr-10000000000023] singleton "only" não encontrado: ' + String(err))
    }
    if (!rec) {
      try {
        const records = app.findRecordsByFilter('fiscal_settings', '', '-created', 1, 0)
        if (records && records.length > 0) rec = records[0]
      } catch (err) {
        console.warn('[migr-10000000000023] findRecordsByFilter falhou: ' + String(err))
      }
    }
    if (!rec) {
      console.warn('[migr-10000000000023] fiscal_settings vazio — nada a fazer')
      return
    }
    const atual = rec.getInt('ultimo_numero_nfse_autorizado', 0)
    if (atual >= 1722) {
      console.log(
        '[migr-10000000000023] ultimo_numero_nfse_autorizado já é ' + atual + ' (>= 1722) — no-op',
      )
      return
    }
    rec.set('ultimo_numero_nfse_autorizado', 1722)
    app.save(rec)
    console.log(
      '[migr-10000000000023] ultimo_numero_nfse_autorizado ' +
        atual +
        ' -> 1722 (prova pós-gravação: ' +
        rec.getString('ultimo_numero_nfse_autorizado') +
        ')',
    )
  },
  (app) => {
    // rollback: sem reversão — numeração não volta para trás (auditoria)
  },
)
