// pocketbase/migrations/1778000001_fiscal_numbering_floor_reapply.js
// Reaplica o piso de numeração NFS-e (idempotente). A migração 1778000000 já rodou,
// mas a conciliação (route_nfe_consultar) regrediu o contador para 1629 depois dela
// (bug REC-049). Esta migração garante: proximo_numero_nfse >= 1630 e
// verificacao_automatica_numeracao = true. Piso nunca regride em execução repetida.

migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {
      fs = null
    }
    if (!fs) {
      console.log('[migration 1778000001] fiscal_settings ausente — nada a fazer.')
      return
    }
    const prox = fs.getInt('proximo_numero_nfse') || 0
    if (prox < 1630) {
      fs.set('proximo_numero_nfse', 1630)
      console.log('[migration 1778000001] contador regredido (' + prox + ') restaurado para 1630.')
    }
    fs.set('verificacao_automatica_numeracao', true)
    app.save(fs)
    console.log(
      '[migration 1778000001] piso NFS-e garantido: proximo_numero_nfse=' +
        fs.getInt('proximo_numero_nfse') +
        ' (era ' +
        prox +
        ').',
    )
  },
  (app) => {
    // Reversão segura: piso não é desfeito (1629 permanece queimado).
  },
)
