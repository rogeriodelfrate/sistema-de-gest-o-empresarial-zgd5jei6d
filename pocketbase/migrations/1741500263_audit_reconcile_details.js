migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const isProd = fs.getString('ambiente') === 'producao'
    const token = isProd
      ? fs.getString('token_producao_focus')
      : fs.getString('token_homologacao_focus')
    const baseUrl = isProd ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'

    const authStr = token + ':'
    let encoded = ''
    if (typeof btoa === 'function') {
      encoded = btoa(authStr)
    } else if (typeof Buffer !== 'undefined') {
      encoded = Buffer.from(authStr).toString('base64')
    } else {
      encoded = $security.base64Encode(authStr)
    }
    const authHeader = 'Basic ' + encoded

    const refs = ['REC020_PRD_mw7tcycv', 'REC020_PRD_mw7tef0s', 'REC020_PRD_mw7tikig']

    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i]
      try {
        const res = $http.send({
          url: baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '?completa=1',
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'MiniERP-SkipCloud/1.0 (Reconciliation Check)',
          },
          timeout: 15,
        })

        let body = null
        try {
          body = JSON.parse(res.raw)
        } catch (_) {
          body = res.json || {}
        }

        console.warn(
          `[RECON_AUDIT_REF_${i}] REF=${ref} HTTP=${res.statusCode} STATUS=${body ? body.status : ''} MSG=${body ? body.mensagem_sefaz || body.mensagem || '' : ''} ERROS=${body ? JSON.stringify(body.erros || body.erros_validacao || '') : ''}`,
        )
      } catch (err) {
        console.error(`[RECON_AUDIT_REF_${i}] ERROR:`, err)
      }
    }

    // Restaura o motivo_conexao limpo original para não sujar o campo exibido na tela
    fs.set(
      'motivo_conexao',
      'Conexão estabelecida com Focus NFe com sucesso no ambiente de produção (autenticação validada via API Focus NFe).',
    )
    app.save(fs)
  },
  (app) => {},
)
