///
/// Migration 1787100000130 — REPARO DO CONTADOR DPS (Defeito A da rodada 30/12/2026)
///
/// O contador fiscal_settings.proximo_numero_nfse REGREDIU para a série velha
/// (gravado 1704) porque rotinas de numeração recalculavam o candidato a partir
/// de numero_rps de tentativas REJEITADAS da série velha (1600-1722) e de pisos
/// 1630/1700 espalhados pelos caminhos de emissão. Correções de causa raiz nos
/// hooks (cron_invoices.js + lib_rps_faixa_guard.js) acompanham esta migration.
///
/// Regra permanente do usuário: nota não autorizada NÃO consome DPS — só
/// AUTORIZAÇÃO avança o contador, e para max(contador, dps_autorizada+1).
/// A série atual válida está em ~107 (última autorizada 106); ultimo_numero_nfse
/// autorizado 1722 é da SÉRIE VELHA e NUNCA pode alimentar o contador.
///
migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (!fs) {
      console.log('[MIGRATION_107] fiscal_settings não encontrado — nada a gravar.')
      return
    }
    const antes = fs.getInt('proximo_numero_nfse') || 0
    fs.set('proximo_numero_nfse', 107)
    fs.set('numeracao_ajuste_manual', false)
    app.save(fs)
    console.log(
      '[MIGRATION_107] proximo_numero_nfse: ' +
        antes +
        ' -> 107 (série atual válida); numeracao_ajuste_manual=false. Contador DPS alinhado à regra: só AUTORIZAÇÃO consome DPS.',
    )
  },
  (app) => {
    // Revert: volta o contador para o valor observado antes do reparo (1704).
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (!fs) return
    fs.set('proximo_numero_nfse', 1704)
    fs.set('numeracao_ajuste_manual', false)
    app.save(fs)
  },
)
