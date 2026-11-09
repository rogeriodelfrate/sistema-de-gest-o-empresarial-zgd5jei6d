migrate((app) => {
  const comp = app.findFirstRecordByFilter('company_settings', "id != ''")
  const token = comp ? comp.getString('focus_nfe_token_producao') : ''
  if (!token) return

  const url = 'https://api.focusnfe.com.br/v2/nfsen/REC020_SRV_mw8jsjls'
  const resp = $http.send({
    method: 'GET',
    url: url,
    headers: {
      Authorization: 'Basic ' + $security.toBase64(token + ':'),
      'Content-Type': 'application/json',
    },
    timeout: 30,
  })

  let raw = resp.raw || ''
  let parsed = {}
  try {
    parsed = JSON.parse(raw)
  } catch (e) {}

  let keys = Object.keys(parsed)
  let destKeys = keys.filter((k) => k.indexOf('dest') !== -1 || k.indexOf('ind') !== -1)

  let summary = {
    destKeys: destKeys,
    indDest: parsed.indicador_destinatario,
    erros: parsed.erros,
    status: parsed.status,
  }

  comp.set('slogan', JSON.stringify(summary).substring(0, 250))
  app.save(comp)
})
