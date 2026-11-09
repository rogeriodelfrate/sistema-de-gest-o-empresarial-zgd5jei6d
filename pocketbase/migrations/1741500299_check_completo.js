/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    let inv = null
    try {
      inv = app.findFirstRecordByFilter('invoices', "numero = 'REC-020-SRV'")
    } catch (e) {
      return
    }
    if (!inv) return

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

    const isProducao = fs
      ? fs.getString('ambiente_emissao') === 'producao' ||
        fs.getString('ambiente_emissao') === 'Produção'
      : true
    const token = fs
      ? isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      : ''

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    // Query Focus NFe with /v2/nfsen/REC020_SRV_mw8jsjls and /v2/nfsen?referencia=REC020_SRV_mw8jsjls
    let res1 = null
    let res2 = null
    try {
      res1 = $http.send({
        url: baseUrl + '/v2/nfsen/REC020_SRV_mw8jsjls?completo=1',
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
        timeout: 10,
      })
    } catch (e) {
      res1 = { error: String(e) }
    }

    // Let's also search in logs or other invoices
    const rec020 = app.findFirstRecordByFilter('invoices', "numero = 'REC-020'")
    const rawHist020 = rec020 ? rec020.getString('historico_status') : ''

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', ('RES1: ' + (res1.raw || '')).substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
