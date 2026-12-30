// Ajuste de numeração fiscal NFS-e conforme a última emissão REAL (decisão do
// usuário, 30/12): a última NFS-e autorizada para o cliente Villa Valencia foi
// NF (número oficial SEFAZ) 96 com DPS 105 — comprovado pelo PDF autorizado.
// Os valores hoje em fiscal_settings (proximo 1706, autorizado 1722, oficial
// 1609) vêm da série RPS antiga/queimada (1600–1699) e de tentativas
// rejeitadas, e NÃO são verdade.
//
// Esta migration grava APENAS os 3 campos pedidos no singleton
// (singleton_key = 'only'):
//   - ultimo_numero_nfse_autorizado = 105 (DPS)
//   - ultimo_numero_nfse_oficial   = 96  (número oficial SEFAZ)
//   - proximo_numero_nfse          = 106 (próxima DPS = max(autorizada)+1)
//
// NÃO altera: serie_nfse, serie_nfe, proximo_numero_nfe,
// ultimo_numero_nfe_autorizado, códigos de tributação, nem
// numeracao_ajuste_manual (fica true, como o usuário deixou). Idempotente:
// gravar os mesmos valores de novo é no-op; sem fiscal_settings, retorna sem
// tocar em nada.
migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (errFs) {
      console.warn('[migr-nfse-96-dps-105] fiscal_settings indisponível (no-op): ' + errFs)
      return
    }
    if (!fs) {
      console.log('[migr-nfse-96-dps-105] fiscal_settings vazio — no-op.')
      return
    }

    const antes = {
      proximo: fs.getInt('proximo_numero_nfse') || 0,
      autorizado: fs.getInt('ultimo_numero_nfse_autorizado') || 0,
      oficial: fs.getInt('ultimo_numero_nfse_oficial') || 0,
    }
    console.log(
      '[migr-nfse-96-dps-105] estado atual: proximo=' +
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
      '[migr-nfse-96-dps-105] OK: DPS autorizado ' +
        antes.autorizado +
        ' → 105, nota oficial ' +
        antes.oficial +
        ' → 96, próximo DPS ' +
        antes.proximo +
        ' → 106. Demais campos preservados.',
    )
  },
  () => {
    // down: nada a desfazer deliberadamente — os valores gravados (NF 96 /
    // DPS 105 / próximo 106) são o estado canônico apontado pelo usuário;
    // voltar aos valores da série RPS queimada recriaria o defeito.
  },
)
