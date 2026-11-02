migrate(
  (app) => {
    // 1741500211: Ler todo o array de erros de REC-0021
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021) {
      let fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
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
          output +=
            chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
        }
        return output
      }
      const token = (
        fs.getString('token_producao_focus') ||
        fs.getString('client_id_focus') ||
        ''
      ).trim()
      const authHeader = 'Basic ' + encodeBase64(token + ':')
      const res = $http.send({
        url: 'https://api.focusnfe.com.br/v2/nfsen/REC0021_SRV_mvznvd8h?completa=1',
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
        timeout: 20,
      })
      const parsed = JSON.parse(res.raw)
      const listErros = (parsed.erros || [])
        .map((e) => `[${e.codigo || ''}] ${e.campo || ''}: ${e.mensagem || ''}`)
        .join(' --- ')
      rec021.set('financeiro_status_detalhe', `ERROS REC0021: ${listErros}`)
      app.save(rec021)
    }
  },
  () => {},
)
