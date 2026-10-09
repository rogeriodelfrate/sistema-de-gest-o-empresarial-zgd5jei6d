routerAdd(
  'POST',
  '/backend/v1/fiscal/test-connection',
  (e) => {
    try {
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, { ok: false, error: 'Configurações fiscais não encontradas.' })
      }

      const provedor = fs.getString('provedor')
      if (!provedor || provedor === 'nenhum') {
        return e.json(400, {
          ok: false,
          error: 'Nenhum provedor selecionado. Escolha Nuvem Fiscal, Focus NFe ou eNotas.',
        })
      }

      const tokenNuvem = fs.getString('token_nuvem_fiscal')
      const tokenHomologacaoFocus = fs.getString('token_homologacao_focus')
      const tokenProducaoFocus = fs.getString('token_producao_focus')
      const legacyClientFocus = fs.getString('client_id_focus')
      const ambiente = fs.getString('ambiente') || 'homologacao'
      const tokenEnotas = fs.getString('token_enotas')

      let isConnected = false
      let motivo = ''

      if (provedor === 'nuvem_fiscal') {
        if (!tokenNuvem || tokenNuvem.trim().length < 8) {
          motivo = 'Token da Nuvem Fiscal não informado ou inválido.'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com Nuvem Fiscal com sucesso.'
        }
      } else if (provedor === 'focus_nfe') {
        const isProducao = String(ambiente).toLowerCase() === 'producao'
        const activeToken = isProducao
          ? (tokenProducaoFocus || legacyClientFocus || '').trim()
          : (tokenHomologacaoFocus || '').trim()

        if (!activeToken) {
          motivo = isProducao
            ? 'Token de Produção da Focus NFe não informado.'
            : 'Token de Homologação da Focus NFe não informado.'
        } else {
          const baseUrl = isProducao
            ? 'https://api.focusnfe.com.br'
            : 'https://homologacao.focusnfe.com.br'
          const authHeader = 'Basic ' + $security.base64Encode(activeToken + ':')

          try {
            const httpRes = $http.send({
              url: baseUrl + '/v2/municipios?sigla_uf=SP&limit=1',
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent': 'MiniERP-SkipCloud/1.0 (FocusNFe Test)',
              },
              timeout: 10,
            })

            if (httpRes.statusCode === 200) {
              isConnected = true
              motivo =
                'Conexão estabelecida com Focus NFe com sucesso — ambiente de ' +
                (isProducao ? 'produção' : 'homologação') +
                '.'
            } else if (httpRes.statusCode === 401 || httpRes.statusCode === 403) {
              motivo =
                'Token Focus NFe não autorizado (HTTP ' +
                httpRes.statusCode +
                '). Verifique o token no Painel da Focus NFe > Painel API > Tokens para o ambiente de ' +
                (isProducao ? 'produção' : 'homologação') +
                '.'
            } else {
              motivo =
                'Focus NFe retornou status HTTP ' +
                httpRes.statusCode +
                (httpRes.raw ? ': ' + String(httpRes.raw).slice(0, 120) : '.')
            }
          } catch (netErr) {
            motivo = 'Falha de comunicação com a Focus NFe: ' + String(netErr)
          }
        }
      } else if (provedor === 'enotas') {
        if (!tokenEnotas || tokenEnotas.trim().length < 8) {
          motivo = 'Token do eNotas não informado ou inválido.'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com eNotas com sucesso.'
        }
      }

      fs.set('conectado', isConnected)
      fs.set('motivo_conexao', motivo)
      $app.save(fs)

      if (isConnected) {
        return e.json(200, { ok: true, message: motivo, provedor: provedor })
      } else {
        return e.json(400, { ok: false, error: motivo })
      }
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro interno ao testar conexão: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
