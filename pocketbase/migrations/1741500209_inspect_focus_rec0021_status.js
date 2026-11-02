migrate(
  (app) => {
    // 1741500209: Diagnóstico real da Focus para REC0021_SRV_mvznvd8h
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
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    const isProducao = fs && String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = fs
      ? isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      : ''
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    const ref = 'REC0021_SRV_mvznvd8h'
    const endpoints = [
      '/v2/nfsen/' + encodeURIComponent(ref) + '?completa=1',
      '/v2/nfsen/' + encodeURIComponent(ref),
      '/v2/nfse/' + encodeURIComponent(ref) + '?completa=1',
      '/v2/nfse/' + encodeURIComponent(ref),
    ]

    let diag = []
    for (let i = 0; i < endpoints.length; i++) {
      const ep = endpoints[i]
      try {
        const res = $http.send({
          url: baseUrl + ep,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
          },
          timeout: 20,
        })
        diag.push(`[${ep}] HTTP ${res.statusCode}: ${res.raw}`)
        if (res.statusCode === 200) {
          break
        }
      } catch (err) {
        diag.push(`[${ep}] Erro: ${err}`)
      }
    }

    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      rec021.set('financeiro_status_detalhe', diag.join(' || ').substring(0, 2000))
      app.save(rec021)
    }
  },
  () => {},
)
