/// <reference path="../pb_data/types.d.ts" />
// PROBE TEMPORÁRIO (somente leitura): dispara a rota
// /backend/v1/fiscal/nfse-status-provedor duas vezes (02:13 e 02:17 UTC de 25/11)
// e loga a resposta. Será REMOVIDO do repositório antes do commit — nenhum write.
cronAdd('nfse_status_probe_rd', '13,17 2 25 11 *', () => {
  try {
    const hasKey = !!String($os.getenv('FISCAL_STATUS_KEY') || '').trim()
    const base = (
      $os.getenv('PB_INSTANCE_URL') ||
      'https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev'
    ).replace(/\/$/, '')
    const key = encodeURIComponent(String($os.getenv('FISCAL_STATUS_KEY') || '').trim())
    const url =
      base +
      '/backend/v1/fiscal/nfse-status-provedor?key=' +
      key +
      '&numeros=246701,24699,24696,24694&refs=REC020_PRD_mw83jeq5'
    const res = $http.send({
      url: url,
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeout: 30,
    })
    console.log(
      '[NFSE_STATUS_PROBE] hasKey=' +
        hasKey +
        ' http=' +
        res.statusCode +
        ' body=' +
        String(res.raw).substring(0, 5000),
    )
  } catch (err) {
    console.error('[NFSE_STATUS_PROBE] erro: ' + String(err))
  }
})
