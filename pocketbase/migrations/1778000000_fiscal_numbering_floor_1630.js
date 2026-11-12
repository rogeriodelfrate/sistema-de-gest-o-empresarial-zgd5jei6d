// pocketbase/migrations/1778000000_fiscal_numbering_floor_1630.js
// Migração idempotente (E0014 — "DPS já existe"):
// - O RPS 1629 já foi consumido na SEFAZ. Piso de numeração: proximo_numero_nfse >= 1630
//   (se menor, sobe para 1630 — 1629 fica queimado e nunca é reusado).
// - Liga verificacao_automatica_numeracao = true.
// No-op em banco vazio ou sem registro singleton de fiscal_settings.

migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {
      fs = null
    }
    if (!fs) {
      console.log('[migration 1778000000] fiscal_settings ausente — nada a fazer.')
      return
    }

    const prox = fs.getInt('proximo_numero_nfse') || 0
    if (prox < 1630) {
      fs.set('proximo_numero_nfse', 1630)
    }
    fs.set('verificacao_automatica_numeracao', true)
    app.save(fs)
    console.log(
      '[migration 1778000000] piso de numeração NFS-e aplicado: proximo_numero_nfse >= 1630 (era ' +
        prox +
        '), verificacao_automatica_numeracao=true',
    )
  },
  (app) => {
    // Reversão segura: piso não é desfeito (1629 não pode voltar a ser reusado).
  },
)
