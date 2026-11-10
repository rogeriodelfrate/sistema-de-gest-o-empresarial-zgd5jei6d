migrate((app) => {
  // Executa cancelamento da RPS 7 (REC020_SRV_mw8jsjls) diretamente na Focus NFe via /v2/nfsen/{ref}
  const ref = 'REC020_SRV_mw8jsjls'
  const justificativa =
    'Cancelamento para correcao de retencao de ISS na fonte - reemissao autorizada pelo tomador'

  let fs = null
  try {
    fs = app.findFirstRecordByFilter('fiscal_settings', 'singleton_key = "only"')
  } catch (_) {}

  const ambiente = fs ? fs.getString('ambiente') || 'producao' : 'producao'
  const isProducao = String(ambiente).toLowerCase() === 'producao'
  const token = fs
    ? isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    : ''

  const baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'

  const authStr = token + ':'
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
  let basicCredentials = ''
  let i = 0
  while (i < authStr.length) {
    const c1 = authStr.charCodeAt(i++)
    const c2 = authStr.charCodeAt(i++)
    const c3 = authStr.charCodeAt(i++)
    const e1 = c1 >> 2
    const e2 = ((c1 & 3) << 4) | (c2 >> 4)
    const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
    const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
    basicCredentials += chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
  }
  const authHeader = 'Basic ' + basicCredentials

  // 1. Tentar cancelamento em /v2/nfsen/{ref}
  const endpoint = '/v2/nfsen/' + encodeURIComponent(ref)
  let res = null
  let resData = null
  try {
    res = $http.send({
      url: baseUrl + endpoint,
      method: 'DELETE',
      body: JSON.stringify({ justificativa: justificativa }),
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 30,
    })
    try {
      resData = JSON.parse(res.raw)
    } catch (_) {
      resData = res.json || {}
    }
  } catch (err) {
    resData = { erro_rede: String(err) }
  }

  // 2. Atualizar registro da fatura REC-020-SRV (id: 5x7qbrgdw69oatm)
  let srvInv = null
  try {
    srvInv = app.findRecordById('invoices', '5x7qbrgdw69oatm')
  } catch (_) {}

  let hist = []
  if (srvInv) {
    try {
      hist = JSON.parse(srvInv.getString('historico_status') || '[]')
    } catch (_) {
      hist = []
    }
    const statusCode = res ? res.statusCode : 0
    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Cancelamento RPS 7 Focus',
      status_anterior: srvInv.getString('status'),
      novo_status:
        statusCode === 200 || statusCode === 202 ? 'Cancelada' : srvInv.getString('status'),
      motivo: `Cancelamento /v2/nfsen/${ref} (HTTP ${statusCode}). Resposta: ${JSON.stringify(resData)}`,
    })

    if (statusCode === 200 || statusCode === 202) {
      srvInv.set('status', 'Cancelada')
      srvInv.set(
        'observacoes',
        (srvInv.getString('observacoes') || '') +
          ` | Cancelada na Focus em ${new Date().toISOString()}`,
      )
    }
    srvInv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    app.save(srvInv)
  }

  // 3. Salvar auditoria da resposta em company_settings
  let comp = null
  try {
    comp = app.findFirstRecordByFilter('company_settings', "id != ''")
  } catch (_) {}
  if (comp) {
    comp.set(
      'texto_padrao_observacoes',
      JSON.stringify({
        cancelamento_rps7_focus: {
          statusCode: res ? res.statusCode : 0,
          raw: res ? res.raw : null,
          resData: resData,
          ref: ref,
        },
      }),
    )
    app.save(comp)
  }
})
