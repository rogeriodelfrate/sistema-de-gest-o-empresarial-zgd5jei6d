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
    const results = {}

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

        results[ref] = {
          statusCode: res.statusCode,
          status: body ? body.status : 'desconhecido',
          mensagem: body
            ? body.mensagem || body.mensagem_sefaz || body.erros || body.error || ''
            : '',
          numero: body ? body.numero || body.numero_nfe || '' : '',
          chave_nfe: body ? body.chave_nfe || '' : '',
          raw: body,
        }
      } catch (err) {
        results[ref] = {
          error: String(err),
        }
      }
    }

    console.log('[MIGRATION_RECONCILE_RECS]', JSON.stringify(results))

    // Registra o resultado da reconciliação no campo ultimos_resultados_automacao_json ou similar do fiscal_settings apenas para auditoria segura
    // NENHUM registro da fatura é excluído!
    try {
      const auditObj = {
        data: new Date().toISOString(),
        reconciliation_refs: results,
      }
      fs.set(
        'motivo_conexao',
        fs.getString('motivo_conexao') +
          ' [Auditoria Refs REC-020: ' +
          JSON.stringify(results) +
          ']',
      )
      app.save(fs)
    } catch (errAudit) {
      console.warn(
        '[MIGRATION_RECONCILE_RECS] Erro ao salvar auditoria em fiscal_settings:',
        errAudit,
      )
    }
  },
  (app) => {},
)
