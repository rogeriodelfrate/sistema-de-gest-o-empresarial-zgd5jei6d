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

    // What is the token length? What is fs.getString("ambiente_emissao")? What is url called?
    const debugToken = {
      isProducao: isProducao,
      ambiente: fs ? fs.getString('ambiente_emissao') : 'null',
      tokenLength: token.length,
      tokenPrefix: token.substring(0, 4),
      baseUrl: baseUrl,
    }

    try {
      const settings = app.findFirstRecordByFilter('company_settings', '1=1')
      if (settings) {
        settings.set('slogan', JSON.stringify(debugToken).substring(0, 500))
        app.save(settings)
      }
    } catch (err) {}
  },
  (app) => {},
)
