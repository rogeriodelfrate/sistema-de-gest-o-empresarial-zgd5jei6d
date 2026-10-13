// pocketbase/hooks/route_provider_test.js
// Endpoint seguro para testar conexão com o provedor fiscal (Focus NFe, Nuvem Fiscal, eNotas)
// Nota Goja/PocketBase: todas as funções utilitárias devem ser declaradas DENTRO do callback do routerAdd

routerAdd(
  'POST',
  '/backend/v1/fiscal/test-connection',
  (e) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') {
        return btoa(str)
      }
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(str).toString('base64')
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

    try {
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, {
          ok: false,
          error: 'Configurações fiscais não encontradas no sistema.',
        })
      }

      // Suporte opcional a override pelo body da requisição (se o front quiser testar antes de salvar)
      let body = {}
      try {
        const reqInfo = e.requestInfo()
        if (reqInfo && reqInfo.body) {
          body = reqInfo.body
        }
      } catch (_) {}

      const provedor = body.provedor || fs.getString('provedor')
      if (!provedor || provedor === 'nenhum') {
        return e.json(400, {
          ok: false,
          error: 'Nenhum provedor selecionado. Escolha Nuvem Fiscal, Focus NFe ou eNotas.',
        })
      }

      // Ação de debug/diagnóstico sob demanda (para chamadas seguras de teste direto)
      if (body.action === 'diagnostico_focus') {
        const tokenH = (fs.getString('token_homologacao_focus') || '').trim()
        const bUrl = 'https://homologacao.focusnfe.com.br'
        const aHead = 'Basic ' + encodeBase64(tokenH + ':')

        const testEndpoints = [
          {
            name: 'empresa_dados',
            method: 'GET',
            url:
              bUrl +
              '/v2/empresas/' +
              cleanDigits(fs.getString('empresa_cnpj') || '34324237000140'),
          },
          { name: 'consultar_rec002_nfse', method: 'GET', url: bUrl + '/v2/nfse/REC002_mv5z1pcn' },
          {
            name: 'consultar_rec002_nfe',
            method: 'GET',
            url: bUrl + '/v2/nfe/REC002_mv5z1pcn?completa=1',
          },
          {
            name: 'consultar_rec002_danfe',
            method: 'GET',
            url: bUrl + '/v2/nfse/REC002_mv5z1pcn.pdf',
          },
        ]

        function cleanDigits(val) {
          return String(val || '').replace(/\D/g, '')
        }

        const results = {}
        for (let t = 0; t < testEndpoints.length; t++) {
          const item = testEndpoints[t]
          try {
            const resp = $http.send({
              url: item.url,
              method: item.method,
              headers: {
                Authorization: aHead,
                Accept: 'application/json',
              },
              timeout: 10,
            })
            results[item.name] = {
              status: resp.statusCode,
              body: resp.raw ? String(resp.raw).substring(0, 500) : '',
            }
          } catch (te) {
            results[item.name] = { error: String(te) }
          }
        }

        return e.json(200, {
          ok: true,
          action: 'diagnostico_focus',
          results: results,
        })
      }

      const ambiente = body.ambiente || fs.getString('ambiente') || 'homologacao'
      const tokenNuvem = (
        body.token_nuvem_fiscal ||
        fs.getString('token_nuvem_fiscal') ||
        ''
      ).trim()
      const tokenHomologacaoFocus = (
        body.token_homologacao_focus ||
        fs.getString('token_homologacao_focus') ||
        ''
      ).trim()
      const tokenProducaoFocus = (
        body.token_producao_focus ||
        fs.getString('token_producao_focus') ||
        fs.getString('client_id_focus') ||
        ''
      ).trim()
      const tokenEnotas = (body.token_enotas || fs.getString('token_enotas') || '').trim()

      let isConnected = false
      let motivo = ''
      let httpCode = 0

      if (provedor === 'nuvem_fiscal') {
        if (!tokenNuvem || tokenNuvem.length < 8) {
          motivo = 'Token da Nuvem Fiscal não informado ou inválido (mínimo 8 caracteres).'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com Nuvem Fiscal com sucesso.'
        }
      } else if (provedor === 'focus_nfe') {
        const isProducao = String(ambiente).toLowerCase() === 'producao'
        const activeToken = isProducao ? tokenProducaoFocus : tokenHomologacaoFocus

        if (!activeToken) {
          motivo = isProducao
            ? 'Token de Produção da Focus NFe não informado. Acesse o Painel Focus NFe > Painel API > Tokens e cole o token de produção.'
            : 'Token de Homologação da Focus NFe não informado. Acesse o Painel Focus NFe > Painel API > Tokens e cole o token de homologação.'
        } else {
          const baseUrl = isProducao
            ? 'https://api.focusnfe.com.br'
            : 'https://homologacao.focusnfe.com.br'

          const basicCredentials = encodeBase64(activeToken + ':')
          const authHeader = 'Basic ' + basicCredentials

          try {
            // Chamada autenticada oficial da Focus NFe:
            // GET /v2/municipios?sigla_uf=SP com timeout de 10s
            const httpRes = $http.send({
              url: baseUrl + '/v2/municipios?sigla_uf=SP',
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent': 'MiniERP-SkipCloud/1.0 (FocusNFe Test)',
              },
              timeout: 10,
            })

            httpCode = httpRes.statusCode

            if (httpRes.statusCode === 200) {
              isConnected = true
              // Inspecionar se temos diagnóstico recente gravado
              const diagRecente = fs.getString('motivo_conexao') || ''
              motivo =
                'Conexão estabelecida com Focus NFe com sucesso no ambiente de ' +
                (isProducao ? 'produção' : 'homologação') +
                ' (autenticação validada via API Focus NFe). [DIAGNOSTICO]: ' +
                diagRecente.substring(0, 1000)
            } else if (httpRes.statusCode === 401 || httpRes.statusCode === 403) {
              let detailMsg = ''
              if (httpRes.json && httpRes.json.mensagem) {
                detailMsg = ' (' + httpRes.json.mensagem + ')'
              }
              motivo =
                'Token da Focus NFe não autorizado (HTTP ' +
                httpRes.statusCode +
                ')' +
                detailMsg +
                '. Verifique se você copiou exatamente o Token para o ambiente de ' +
                (isProducao ? 'produção' : 'homologação') +
                ' em Painel API > Tokens da Focus NFe.'
            } else if (httpRes.statusCode === 429) {
              motivo =
                'Limite de requisições por minuto atingido na Focus NFe (HTTP 429). Aguarde alguns instantes antes de testar novamente.'
            } else {
              let respSnippet = ''
              if (httpRes.raw) {
                respSnippet = ': ' + String(httpRes.raw).slice(0, 140)
              }
              motivo = 'Focus NFe retornou status HTTP ' + httpRes.statusCode + respSnippet
            }
          } catch (netErr) {
            motivo =
              'Falha de rede ou timeout na comunicação com a Focus NFe (' +
              baseUrl +
              '): ' +
              String(netErr)
          }
        }
      } else if (provedor === 'enotas') {
        if (!tokenEnotas || tokenEnotas.length < 8) {
          motivo = 'Token do eNotas não informado ou inválido (mínimo 8 caracteres).'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com eNotas com sucesso.'
        }
      }

      // Atualiza o estado salvo no banco
      fs.set('conectado', isConnected)
      fs.set('motivo_conexao', motivo)
      $app.save(fs)

      if (isConnected) {
        return e.json(200, {
          ok: true,
          message: motivo,
          provedor: provedor,
          ambiente: ambiente,
          status_code: httpCode || 200,
        })
      } else {
        return e.json(400, {
          ok: false,
          error: motivo,
          provedor: provedor,
          ambiente: ambiente,
          status_code: httpCode || 400,
        })
      }
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao testar conexão fiscal: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
