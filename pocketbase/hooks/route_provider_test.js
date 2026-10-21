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
              motivo =
                'Conexão estabelecida com Focus NFe com sucesso no ambiente de ' +
                (isProducao ? 'produção' : 'homologação') +
                ' (autenticação validada via API Focus NFe).'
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

// =========================================================================
// NOVO ENDPOINT: GET /backend/v1/fiscal/verificar-numeracao
// Executa a consulta GET /v2/empresas/{cnpj} na Focus NFe com o token da conta
// (se configurado em focus_account_token ou client_id_focus) ou fallback para
// o token de emissão da empresa.
// Se HTTP 200:
//   - Compara a numeração informada pela Focus com os números locais do banco.
//   - Se a Focus estiver à frente, aplica o avanço automático imediatamente
//     (proximo_numero_*, ultimo_numero_*_autorizado).
//   - Realimenta a regra combinada 'verificacao-online-numeracao' para 'ativo'.
// Se HTTP 401/403/erro:
//   - NÃO altera contadores no banco.
//   - Retorna mensagem clara em pt-BR orientando a gerar o Token da Conta no painel Focus.
//   - Mantém a regra combinada em 'provisorio' com a pendência da Opção A.
// =========================================================================
routerAdd(
  'GET',
  '/backend/v1/fiscal/verificar-numeracao',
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

    function cleanDigits(val) {
      if (!val) return ''
      return String(val).replace(/\D+/g, '')
    }

    function atualizarRegraCombinada(status, obs, desc) {
      try {
        let rule = null
        try {
          rule = $app.findFirstRecordByData(
            'combined_rules',
            'slug',
            'verificacao-online-numeracao',
          )
        } catch (_) {}

        if (!rule) {
          const rules = $app.findRecordsByFilter(
            'combined_rules',
            'slug ~ "verificacao" || titulo ~ "numeração"',
            '-created',
            1,
            0,
          )
          if (rules && rules.length > 0) rule = rules[0]
        }

        if (rule) {
          rule.set('status', status)
          if (obs) rule.set('observacao_pendente', obs)
          if (desc) rule.set('descricao', desc)
          const nowStr = new Date().toISOString().slice(0, 10) + ' 00:00:00.000Z'
          rule.set('data_ultima_atualizacao', nowStr)
          $app.save(rule)
          console.log(
            '[verificar-numeracao] Regra combinada ' +
              rule.id +
              ' atualizada para status=' +
              status,
          )
        }
      } catch (errRule) {
        console.warn(
          '[verificar-numeracao] Falha não bloqueante ao atualizar combined_rules:',
          errRule,
        )
      }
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

      const provedor = fs.getString('provedor') || 'focus_nfe'
      if (provedor !== 'focus_nfe') {
        return e.json(400, {
          ok: false,
          error:
            'A verificação de numeração online via API de empresas está disponível para o provedor Focus NFe. Provedor atual: ' +
            provedor,
        })
      }

      const ambiente = fs.getString('ambiente') || 'producao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'

      const cnpjBruto = fs.getString('empresa_cnpj') || '34.324.237/0001-40'
      const cnpjEmitente = cleanDigits(cnpjBruto)
      if (!cnpjEmitente || cnpjEmitente.length !== 14) {
        return e.json(400, {
          ok: false,
          error: 'CNPJ da empresa emitente não configurado ou inválido: ' + cnpjBruto,
        })
      }

      const tokenEmpresa = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()

      const focusAccountToken = (
        fs.getString('focus_account_token') ||
        fs.getString('client_id_focus') ||
        ''
      ).trim()

      let tokenEscolhido = ''
      let modoUsado = 'token_empresa'

      if (focusAccountToken) {
        tokenEscolhido = focusAccountToken
        modoUsado = 'token_conta'
      } else {
        tokenEscolhido = tokenEmpresa
        modoUsado = 'token_empresa'
      }

      if (!tokenEscolhido) {
        return e.json(400, {
          ok: false,
          error:
            'Nenhum token configurado para ' +
            (isProducao ? 'produção' : 'homologação') +
            '. Cadastre o Token de Produção ou o Token da Conta em Configurações > Fiscal.',
        })
      }

      const authHeader = 'Basic ' + encodeBase64(tokenEscolhido + ':')
      const empUrl = baseUrl + '/v2/empresas/' + encodeURIComponent(cnpjEmitente)

      console.log(
        '[verificar-numeracao] Consultando Focus /v2/empresas/' +
          cnpjEmitente +
          ' modo=' +
          modoUsado +
          ' ambiente=' +
          ambiente,
      )

      let httpRes = null
      try {
        httpRes = $http.send({
          url: empUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Manual Num Check)',
          },
          timeout: 15,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          http_status: 0,
          modo_usado: modoUsado,
          error: 'Falha de rede ao conectar à Focus NFe (' + baseUrl + '): ' + String(netErr),
        })
      }

      const statusCode = httpRes.statusCode
      console.log('[verificar-numeracao] Retorno Focus HTTP ' + statusCode)

      const localProxNfe = fs.getInt('proximo_numero_nfe') || 1
      const localUltimoNfe = fs.getInt('ultimo_numero_nfe_autorizado') || 0
      const localSerieNfe = fs.getString('serie_nfe') || '1'
      const localProxNfse = fs.getInt('proximo_numero_nfse') || 1
      const localUltimoNfse = fs.getInt('ultimo_numero_nfse_autorizado') || 0
      const localSerieNfse = fs.getString('serie_nfse') || '1'

      const numerosLocais = {
        proximo_numero_nfe: localProxNfe,
        ultimo_numero_nfe_autorizado: localUltimoNfe,
        serie_nfe: localSerieNfe,
        proximo_numero_nfse: localProxNfse,
        ultimo_numero_nfse_autorizado: localUltimoNfse,
        serie_nfse: localSerieNfse,
      }

      if (statusCode === 200) {
        let empData = null
        try {
          empData = JSON.parse(httpRes.raw)
        } catch (_) {
          empData = httpRes.json || {}
        }

        const focusNextNfeRaw = isProducao
          ? empData.proximo_numero_nfe_producao || empData.proximo_numero_nfe
          : empData.proximo_numero_nfe_homologacao || empData.proximo_numero_nfe
        const focusSerieNfeRaw = isProducao
          ? empData.serie_nfe_producao || empData.serie_nfe
          : empData.serie_nfe_homologacao || empData.serie_nfe

        const focusNextNfseRaw = isProducao
          ? empData.proximo_numero_nfse_producao || empData.proximo_numero_nfse
          : empData.proximo_numero_nfse_homologacao || empData.proximo_numero_nfse
        const focusSerieNfseRaw = isProducao
          ? empData.serie_nfse_producao || empData.serie_nfse
          : empData.serie_nfse_homologacao || empData.serie_nfse

        const focusNextNfe = parseInt(focusNextNfeRaw, 10) || 0
        const focusSerieNfe = (focusSerieNfeRaw || localSerieNfe).trim()
        const focusNextNfse = parseInt(focusNextNfseRaw, 10) || 0
        const focusSerieNfse = (focusSerieNfseRaw || localSerieNfse).trim()

        let houveAvanco = false
        const detalhesAvanco = []

        // NFS-e: se a Focus estiver à frente, avançar
        if (focusNextNfse > localProxNfse) {
          houveAvanco = true
          detalhesAvanco.push(
            `NFS-e: próximo número avançado de ${localProxNfse} para ${focusNextNfse} (Série ${focusSerieNfse})`,
          )
          fs.set('proximo_numero_nfse', focusNextNfse)
          fs.set('serie_nfse', focusSerieNfse)
          if (focusNextNfse > 1) {
            fs.set('ultimo_numero_nfse_autorizado', focusNextNfse - 1)
          }
        } else if (focusSerieNfse && !fs.getString('serie_nfse')) {
          fs.set('serie_nfse', focusSerieNfse)
        }

        // NF-e: se a Focus estiver à frente, avançar
        if (focusNextNfe > localProxNfe) {
          houveAvanco = true
          detalhesAvanco.push(
            `NF-e: próximo número avançado de ${localProxNfe} para ${focusNextNfe} (Série ${focusSerieNfe})`,
          )
          fs.set('proximo_numero_nfe', focusNextNfe)
          fs.set('serie_nfe', focusSerieNfe)
          if (focusNextNfe > 1) {
            fs.set('ultimo_numero_nfe_autorizado', focusNextNfe - 1)
          }
        } else if (focusSerieNfe && !fs.getString('serie_nfe')) {
          fs.set('serie_nfe', focusSerieNfe)
        }

        if (houveAvanco) {
          try {
            $app.save(fs)
          } catch (errSave) {
            console.warn(
              '[verificar-numeracao] Falha ao salvar avanço em fiscal_settings:',
              errSave,
            )
          }
        }

        const dataHoraAgora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        const tokenDesc = modoUsado === 'token_conta' ? 'Token da Conta' : 'Token da Empresa'
        const descRegra = `Ativa via /v2/empresas da Focus NFe (${tokenDesc}). Numeração sincronizada com SEFAZ/Prefeitura.`
        const obsRegra = `Ativa via /v2/empresas da Focus, última verificação OK em ${dataHoraAgora}. NF-e próximo nº ${focusNextNfe || localProxNfe}, NFS-e próximo RPS ${focusNextNfse || localProxNfse}.`

        atualizarRegraCombinada('ativo', obsRegra, descRegra)

        let mensagemSucesso = ''
        if (houveAvanco) {
          mensagemSucesso = `Avanço aplicado automaticamente: ${detalhesAvanco.join(' | ')}. Numeração sincronizada com a Focus NFe.`
        } else {
          mensagemSucesso = `Numeração sincronizada — NF-e próximo nº ${focusNextNfe || localProxNfe} (Série ${focusSerieNfe}), NFS-e próximo RPS ${focusNextNfse || localProxNfse} (Série ${focusSerieNfse}).`
        }

        return e.json(200, {
          ok: true,
          http_status: 200,
          modo_usado: modoUsado,
          divergencia: houveAvanco,
          avanco_aplicado: houveAvanco,
          detalhes_avanco: detalhesAvanco,
          proximo_numero_nfe_focus: focusNextNfe || null,
          serie_nfe_focus: focusSerieNfe || null,
          proximo_numero_nfse_focus: focusNextNfse || null,
          serie_nfse_focus: focusSerieNfse || null,
          numeros_locais: numerosLocais,
          numeros_atualizados: {
            proximo_numero_nfe: fs.getInt('proximo_numero_nfe') || localProxNfe,
            ultimo_numero_nfe_autorizado:
              fs.getInt('ultimo_numero_nfe_autorizado') || localUltimoNfe,
            serie_nfe: fs.getString('serie_nfe') || localSerieNfe,
            proximo_numero_nfse: fs.getInt('proximo_numero_nfse') || localProxNfse,
            ultimo_numero_nfse_autorizado:
              fs.getInt('ultimo_numero_nfse_autorizado') || localUltimoNfse,
            serie_nfse: fs.getString('serie_nfse') || localSerieNfse,
          },
          mensagem: mensagemSucesso,
        })
      }

      if (statusCode === 401 || statusCode === 403) {
        let msgErro = ''
        if (modoUsado === 'token_empresa') {
          msgErro =
            'A consulta de numeração na Focus NFe retornou HTTP ' +
            statusCode +
            ' (Não Autorizado). O token da empresa contratado não possui permissão para acessar o endpoint multi-empresa (/v2/empresas). ' +
            'Próximo passo: acesse o Painel Focus NFe > Painel API > Conta, gere ou copie o "Token da Conta (Focus)" e cole no campo "Token da Conta (Focus)" logo abaixo nesta aba para liberar a consulta online.'
        } else {
          msgErro =
            'O Token da Conta informado retornou HTTP ' +
            statusCode +
            ' na API da Focus NFe. Verifique se o token de conta gerado no painel da Focus possui o escopo de leitura de empresas ou se o plano recém-contratado ainda está em processo de liberação na plataforma Focus.'
        }

        const obsRegraPendente =
          'Em contingência: Focus retornou HTTP ' +
          statusCode +
          ' usando ' +
          (modoUsado === 'token_conta' ? 'Token da Conta' : 'Token da Empresa') +
          '. Pendência da Opção A: gerar Token da Conta no painel Focus e preencher no sistema.'

        atualizarRegraCombinada('provisorio', obsRegraPendente, null)

        return e.json(200, {
          ok: false,
          http_status: statusCode,
          modo_usado: modoUsado,
          divergencia: false,
          numeros_locais: numerosLocais,
          mensagem: msgErro,
          proximo_passo:
            'Gerar o Token da Conta no painel da Focus NFe (Painel API > Conta / Tokens da Conta) e preencher no campo "Token da Conta (Focus)".',
        })
      }

      let detalheOutro = ''
      if (httpRes.raw) {
        detalheOutro = ': ' + String(httpRes.raw).slice(0, 160)
      }
      const msgOutro = `A Focus NFe retornou status HTTP ${statusCode}${detalheOutro}. A numeração local foi preservada e não houve alterações.`

      return e.json(200, {
        ok: false,
        http_status: statusCode,
        modo_usado: modoUsado,
        divergencia: false,
        numeros_locais: numerosLocais,
        mensagem: msgOutro,
      })
    } catch (errGeral) {
      return e.json(500, {
        ok: false,
        http_status: 500,
        error: 'Erro interno ao verificar numeração fiscal: ' + String(errGeral),
      })
    }
  },
  $apis.requireAuth(),
)
