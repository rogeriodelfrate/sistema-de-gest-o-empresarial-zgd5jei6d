/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      for (
        let block = 0, charCode, idx = 0, map = chars;
        str.charAt(idx | 0) || ((map = '='), idx % 1);
        output += map.charAt(63 & (block >> (8 - (idx % 1) * 8)))
      ) {
        charCode = str.charCodeAt((idx += 3 / 4))
        if (charCode > 0xff) {
          throw new Error(
            "'btoa' failed: The string to be encoded contains characters outside of the Latin1 range.",
          )
        }
        block = (block << 8) | charCode
      }
      return output
    }

    let fs = null
    try {
      fs = app.findFirstRecordByFilter('fiscal_settings', '1=1')
    } catch (e) {}

    const token = fs
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : ''

    const baseUrl = 'https://api.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    let res = null
    try {
      res = $http.send({
        url: baseUrl + '/v2/nfsen/REC020_SRV_mw8jsjls?completa=1',
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
        timeout: 10,
      })
    } catch (e) {
      res = { error: String(e) }
    }

    let body = {}
    try {
      body = JSON.parse(res.raw || '{}')
    } catch (e) {
      body = {}
    }

    // List all keys returned by Focus
    const keys = Object.keys(body).join(', ')

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', keys.substring(0, 500))
        settings.set(
          'texto_padrao_observacoes',
          JSON.stringify({
            status: body.status,
            erros: body.erros,
            cnpj_tomador: body.cnpj_tomador,
            cpf_tomador: body.cpf_tomador,
            razao_social_tomador: body.razao_social_tomador,
            indicador_destinatario: body.indicador_destinatario,
            destinatario: body.destinatario,
            tomador: body.tomador,
          }).substring(0, 3900),
        )
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
