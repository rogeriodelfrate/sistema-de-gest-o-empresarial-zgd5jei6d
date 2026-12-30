// Restaura os 3 campos de numeração NFS-e em fiscal_settings REGRAVADOS pelo
// poller de pendentes em 30/12 20:08:52Z (causa provada nos logs: a 2ª varredura
// da vigília consultou notas autorizadas da série RPS velha — REC-005/006/020/
// 053/060/090/103 — e o bloco de sync de route_nfe_consultar.js gravou o
// "numero" OFICIAL da série queimada (1609) como DPS). A migration
// 1787300000002_nfse_ultimo_real_96_dps_105.js (v0.0.1249) já havia gravado os
// valores corretos; o poller desfez minutos depois. O gate v0.0.1251 no sync
// (route_nfe_consultar.js) impede que a regravação se repita.
//
// Estado esperado pelo usuário (prova: PDF autorizado Villa Valencia):
//   - ultimo_numero_nfse_autorizado = 105 (DPS)
//   - ultimo_numero_nfse_oficial   =  96 (número oficial SEFAZ)
//   - proximo_numero_nfse          = 106 (próxima DPS = max(autorizada)+1)
//
// NÃO altera: serie_nfse, serie_nfe, proximo_numero_nfe (246718),
// ultimo_numero_nfe_autorizado (246717), códigos de tributação, nem
// numeracao_ajuste_manual (fica true). Idempotente; sem fiscal_settings, no-op.
migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (errFs) {
      console.warn('[migr-restaura-105-96-106] fiscal_settings indisponível (no-op): ' + errFs)
      return
    }
    if (!fs) {
      console.log('[migr-restaura-105-96-106] fiscal_settings vazio — no-op.')
      return
    }

    const antes = {
      proximo: fs.getInt('proximo_numero_nfse') || 0,
      autorizado: fs.getInt('ultimo_numero_nfse_autorizado') || 0,
      oficial: fs.getInt('ultimo_numero_nfse_oficial') || 0,
    }
    console.log(
      '[migr-restaura-105-96-106] estado atual: proximo=' +
        antes.proximo +
        ', autorizado=' +
        antes.autorizado +
        ', oficial=' +
        antes.oficial +
        ' → grava proximo=106, autorizado=105, oficial=96',
    )

    fs.set('ultimo_numero_nfse_autorizado', 105)
    fs.set('ultimo_numero_nfse_oficial', 96)
    fs.set('proximo_numero_nfse', 106)
    app.save(fs)

    console.log(
      '[migr-restaura-105-96-106] OK: DPS autorizado ' +
        antes.autorizado +
        ' → 105, nota oficial ' +
        antes.oficial +
        ' → 96, próximo DPS ' +
        antes.proximo +
        ' → 106. Demais campos preservados.',
    )
  },
  () => {
    // down: nada a desfazer — 105/96/106 é o estado canônico apontado pelo
    // usuário; voltar ao 1609 recriaria o defeito.
  },
)
