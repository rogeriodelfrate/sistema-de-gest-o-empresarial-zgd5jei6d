/**
 * Migration 10000000000022 — Numeração DPS: sobe proximo_numero_nfse para 1723.
 *
 * Contexto (incidente 02/01, RPS 1707 Série 1 rejeitado E0014):
 * - O provedor (Focus) já viu números NFS-e até 1722 (faixa 1600–1699 queimada
 *   e proibida por guarda desde migration 1778000000).
 * - Última DPS autorizada no provedor: 105 (contador legado, RPS).
 * - Direção do usuário: revogado o controle partindo de 106; subir para o
 *   primeiro sequencial usável acima de tudo já visto pelo provedor: 1723.
 * - ultimo_dps_autorizado (105) e ultima_nota_oficial (96) permanecem intocados.
 * - Guarda v0.0.1248 preservada: contador só avança com autorização real.
 *
 * Padrão JSVM do repositório: migrate((app) => ...) e
 * app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only') —
 * (findRecordByModelOrDie/findFirstCollectionByModelOrDie NÃO existem no JSVM).
 *
 * Idempotente: só grava se o valor atual for diferente de 1723; nunca regrava
 * se uma emissão já avançou o contador além disso (nunca rebaixa).
 */
migrate(
  (app) => {
    let rec = null
    try {
      rec = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (err) {
      console.warn('[migr-10000000000022] singleton "only" não encontrado: ' + String(err))
    }
    if (!rec) {
      // fallback: qualquer registro existente na coleção
      try {
        const records = app.findRecordsByFilter('fiscal_settings', '', '-created', 1, 0)
        if (records && records.length > 0) rec = records[0]
      } catch (err) {
        console.warn('[migr-10000000000022] findRecordsByFilter falhou: ' + String(err))
      }
    }
    if (!rec) {
      console.warn('[migr-10000000000022] fiscal_settings vazio — nada a fazer')
      return
    }
    const atual = rec.getInt('proximo_numero_nfse', 0)
    if (atual === 1723) {
      console.log('[migr-10000000000022] proximo_numero_nfse já é 1723 — no-op')
      return
    }
    if (atual > 1723) {
      console.log(
        '[migr-10000000000022] proximo_numero_nfse já avançou (' +
          atual +
          ' > 1723) — preservando valor atual, sem rebaixar',
      )
      return
    }
    rec.set('proximo_numero_nfse', 1723)
    app.save(rec)
    console.log(
      '[migr-10000000000022] proximo_numero_nfse ' +
        atual +
        ' -> 1723 (prova pós-gravação: ' +
        rec.getString('proximo_numero_nfse') +
        ')',
    )
  },
  (app) => {
    // rollback: sem reversão — numeração não volta para trás (auditoria)
  },
)
