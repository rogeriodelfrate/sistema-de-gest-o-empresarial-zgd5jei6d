/// <reference path="../pb_data/types.d.ts" />
/**
 * migration 1786696100010 — backfill chave_acesso_nfse das NFS-e autorizadas.
 *
 * A substitutiva (Padrão Nacional, tpAtoDPS=4) precisa da CHAVE DE ACESSO da
 * NFS-e original. As notas emitidas antes do campo existir gravaram a chave
 * apenas na url_provedor pública do padrão Nacional
 * (…consultapublica/?tpc=1&chave=<CHAVE>), com chave_acesso_nfse vazio.
 *
 * Regra estrutural: aplica a TODAS as invoices de serviço autorizadas com
 * chave_acesso_nfse vazio e chave extraível da url_provedor. Idempotente.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('invoices')
    let corrigidas = 0
    const notas = app.findRecordsByFilter(
      col,
      "chave_acesso_nfse = '' && url_provedor ~ 'chave='",
      '-created',
      500,
      0,
    )
    for (let i = 0; i < notas.length; i++) {
      const inv = notas[i]
      const url = String(inv.getString('url_provedor') || '')
      const m = url.match(/chave=([0-9A-Za-z]+)/)
      if (!m || !m[1]) continue
      inv.set('chave_acesso_nfse', m[1])
      app.save(inv)
      corrigidas++
    }
    console.log(
      '[1786696100010] chave_acesso_nfse backfill: ' + corrigidas + ' nota(s) corrigida(s)',
    )
  },
  (app) => {
    // rollback: não remove chaves (dado legítimo, não sintético)
  },
)
