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

    const isProducao = true
    const token = isProducao
      ? $os.getenv('FOCUS_NFE_PRODUCAO_TOKEN') || $os.getenv('FOCUS_NFE_TOKEN') || ''
      : $os.getenv('FOCUS_NFE_HOMOLOGACAO_TOKEN') || $os.getenv('FOCUS_NFE_TOKEN') || ''

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    let resFocus = null
    try {
      resFocus = $http.send({
        url: baseUrl + '/v2/nfsen/REC020_SRV_mw8jsjls',
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
        },
        timeout: 15,
      })
    } catch (e) {
      resFocus = { error: String(e) }
    }

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set(
          'texto_padrao_observacoes',
          'FOCUS_RAW: ' + (resFocus.raw || JSON.stringify(resFocus)).substring(0, 3000),
        )
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
