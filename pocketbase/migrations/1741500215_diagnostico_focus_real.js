/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500215: Diagnóstico exato de REC-0021 e REC-0022 direto na Focus NFe
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    function encodeBase64(str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = '',
        chr1,
        chr2,
        chr3,
        enc1,
        enc2,
        enc3,
        enc4,
        i = 0
      while (i < str.length) {
        chr1 = str.charCodeAt(i++)
        chr2 = str.charCodeAt(i++)
        chr3 = str.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    const token = (
      fs ? fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '' : ''
    ).trim()
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    // 1. Consultar REC0021_SRV_mvznvd8h
    let res21Raw = ''
    try {
      const res21 = $http.send({
        url: 'https://api.focusnfe.com.br/v2/nfsen/REC0021_SRV_mvznvd8h?completa=1',
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
        timeout: 20,
      })
      res21Raw = res21.raw || ''
    } catch (err21) {
      res21Raw = 'Erro HTTP 21: ' + String(err21)
    }

    // 2. Consultar REC0022_SRV_mvznzhy5
    let res22Raw = ''
    try {
      const res22 = $http.send({
        url: 'https://api.focusnfe.com.br/v2/nfsen/REC0022_SRV_mvznzhy5?completa=1',
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
        timeout: 20,
      })
      res22Raw = res22.raw || ''
    } catch (err22) {
      res22Raw = 'Erro HTTP 22: ' + String(err22)
    }

    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      rec021.set('financeiro_status_detalhe', ('FOCUS_REC21: ' + res21Raw).substring(0, 4000))
      app.save(rec021)
    }

    const rec022 = app.findFirstRecordByData('invoices', 'numero', 'REC-0022')
    if (rec022) {
      rec022.set('financeiro_status_detalhe', ('FOCUS_REC22: ' + res22Raw).substring(0, 4000))
      app.save(rec022)
    }
  },
  () => {},
)
