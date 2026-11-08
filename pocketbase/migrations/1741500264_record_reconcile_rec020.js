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

    const summary = []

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

        summary.push({
          ref: ref,
          http: res.statusCode,
          status: body ? body.status : 'desconhecido',
          mensagem: body ? body.mensagem_sefaz || body.mensagem || '' : '',
          erros: body ? body.erros || body.erros_validacao || '' : '',
          numero: body ? body.numero || body.numero_nfe || '' : '',
        })
      } catch (err) {
        summary.push({ ref: ref, error: String(err) })
      }
    }

    // Grava de forma segura no registro da fatura REC-020 (em observacoes ou historico) APENAS informando a auditoria das 3 refs para conhecimento do usuário
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    if (inv) {
      let hist = []
      try {
        hist = JSON.parse(inv.getString('historico_status'))
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      hist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Auditoria de Reconciliação (Focus NFe)',
        status_anterior: inv.getString('status') || 'Rascunho',
        novo_status: inv.getString('status') || 'Rascunho',
        motivo:
          '[Auditoria de Reconciliação] Verificação das 3 refs órfãs na Focus NFe: ' +
          JSON.stringify(summary),
        detalhes: summary,
      })
      inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      app.save(inv)
    }
  },
  (app) => {},
)
