// Migration temporária de teste real da consulta da REC020_SRV_mw8jsjls
migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const token = (
      fs.getString('token_producao_focus') ||
      fs.getString('client_id_focus') ||
      ''
    ).trim()
    const authHeader = 'Basic ' + (typeof btoa === 'function' ? btoa(token + ':') : '')

    const resFocus = $http.send({
      url: 'https://api.focusnfe.com.br/v2/nfsen/REC020_SRV_mw8jsjls',
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
      timeout: 15,
    })

    // Grava o resultado temporariamente no motivo_conexao para inspecionarmos
    fs.set(
      'motivo_conexao',
      'TESTE_CONSULTA_REC020_SRV: HTTP ' +
        resFocus.statusCode +
        ' | ' +
        String(resFocus.raw).slice(0, 1000),
    )
    app.save(fs)
  },
  (app) => {},
)
