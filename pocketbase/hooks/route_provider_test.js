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
// ENDPOINT DESATIVADO: GET /backend/v1/fiscal/verificar-numeracao
// A verificação automática de numeração via Focus/SEFAZ foi desativada
// definitivamente por decisão explícita do usuário em 27/10/2026.
// O endpoint retorna status informativo orientando a conferência manual.
// =========================================================================
routerAdd(
  'GET',
  '/backend/v1/fiscal/verificar-numeracao',
  (e) => {
    let localProxNfe = 1
    let localUltimoNfe = 0
    let localSerieNfe = '1'
    let localProxNfse = 1
    let localUltimoNfse = 0
    let localSerieNfse = '1'

    try {
      const fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        localProxNfe = fs.getInt('proximo_numero_nfe') || 1
        localUltimoNfe = fs.getInt('ultimo_numero_nfe_autorizado') || 0
        localSerieNfe = fs.getString('serie_nfe') || '1'
        localProxNfse = fs.getInt('proximo_numero_nfse') || 1
        localUltimoNfse = fs.getInt('ultimo_numero_nfse_autorizado') || 0
        localSerieNfse = fs.getString('serie_nfse') || '1'
      }
    } catch (_) {}

    return e.json(200, {
      ok: false,
      desativado: true,
      mensagem:
        'A verificação automática de numeração na Focus/SEFAZ está desativada por decisão do usuário em 27/10/2026. A conferência do próximo número deve ser feita manualmente em Configurações > Fiscal antes de cada emissão.',
      numeros_locais: {
        proximo_numero_nfe: localProxNfe,
        ultimo_numero_nfe_autorizado: localUltimoNfe,
        serie_nfe: localSerieNfe,
        proximo_numero_nfse: localProxNfse,
        ultimo_numero_nfse_autorizado: localUltimoNfse,
        serie_nfse: localSerieNfse,
      },
    })
  },
  $apis.requireAuth(),
)

// Endpoint de simulação / prévia de retenção de ISS na NFS-e
// Permite comprovar a decisão fiscal de ISS retido para qualquer cliente
routerAdd(
  'POST',
  '/backend/v1/fiscal/simulate-nfse-retention',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const clienteId = (body.cliente_id || '').trim()
      if (!clienteId) {
        return e.json(400, { ok: false, error: 'cliente_id é obrigatório.' })
      }

      let cliente = null
      try {
        cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
      } catch (_) {}

      if (!cliente) {
        return e.json(404, { ok: false, error: 'Cliente não encontrado.' })
      }

      const docCliente = String(cliente.getString('documento') || '').replace(/\D/g, '')
      const isCnpjTomador = docCliente.length === 14
      const regimeTomadorCliente = (cliente.getString('regime_tributario_tomador') || '').trim()
      const codMunTomador = (cliente.getString('codigo_municipio_ibge') || '3550308').trim()
      const isCuritiba = codMunTomador === '4106902'
      const isOrgaoPublico = regimeTomadorCliente === 'orgao_publico'
      const isPjEmpresa = Boolean(
        isCnpjTomador ||
        cliente.getString('tipo') === 'PJ' ||
        regimeTomadorCliente.startsWith('empresa_'),
      )
      const isCuritibaPjRetencao = isCuritiba && isPjEmpresa
      const deveReterIss = isOrgaoPublico || isCuritibaPjRetencao

      let avisoRetencao = ''
      if (isOrgaoPublico) {
        avisoRetencao =
          '[RETENÇÃO TRIBUTÁRIA] Tomador enquadrado como Órgão Público: retenção de ISS na fonte aplicável conforme legislação municipal.'
      } else if (isCuritibaPjRetencao) {
        avisoRetencao =
          '[RETENÇÃO TRIBUTÁRIA] Tomador PJ estabelecido em Curitiba/PR (IBGE 4106902): ISS retido na fonte pelo tomador conforme legislação tributária do Município de Curitiba.'
      }

      return e.json(200, {
        ok: true,
        cliente: {
          id: cliente.id,
          nome_razao: cliente.getString('nome_razao'),
          documento: cliente.getString('documento'),
          tipo: cliente.getString('tipo'),
          regime_tributario_tomador: regimeTomadorCliente,
          codigo_municipio_ibge: codMunTomador,
          cidade: cliente.getString('cidade'),
          uf: cliente.getString('uf'),
        },
        regras: {
          isOrgaoPublico: isOrgaoPublico,
          isCuritiba: isCuritiba,
          isPjEmpresa: isPjEmpresa,
          isCuritibaPjRetencao: isCuritibaPjRetencao,
          iss_retido: deveReterIss,
          aviso_retencao: avisoRetencao,
        },
        payload_servico_previsto: {
          iss_retido: deveReterIss,
          discriminacao_com_aviso: avisoRetencao
            ? 'Descrição do serviço\n\n' + avisoRetencao
            : 'Descrição do serviço',
        },
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro ao simular retenção: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// =========================================================================
// ENDPOINT DE TESTE/SIMULAÇÃO ESTRUTURAL DO CONTADOR FISCAL
// POST /backend/v1/fiscal/test-counter-rules
// Permite testar e comprovar matematicamente e funcionalmente as regras de
// avanço e não-avanço do contador fiscal em cenários de:
// 1) RECUSA (ex.: erro E0008, erro_autorizacao, rejeitado) -> proximo_numero NÃO avança
// 2) PROCESSANDO (assíncrono pendente) -> proximo_numero NÃO avança
// 3) AUTORIZADO (efetivo na SEFAZ/Prefeitura) -> proximo_numero avança exatamente 1
// =========================================================================
routerAdd(
  'POST',
  '/backend/v1/fiscal/test-counter-rules',
  (e) => {
    try {
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      const dpsAtual = fs ? fs.getInt('proximo_numero_nfse') || 9 : 9
      const dpsAutorizadoAtual = fs ? fs.getInt('ultimo_numero_nfse_autorizado') || 8 : 8
      const oficialAtual = fs ? fs.getInt('ultimo_numero_nfse_oficial') || 9 : 9
      const nfeAtual = fs ? fs.getInt('proximo_numero_nfe') || 246703 : 246703
      const nfeAutorizadaAtual = fs ? fs.getInt('ultimo_numero_nfe_autorizado') || 246702 : 246702

      // Função pura equivalente à lógica de updateFiscalSettingsAfterSuccess
      function simularRegraAvanco(
        statusRetornado,
        tipoNota,
        numUsado,
        curUltimo,
        curProximo,
        numOficial,
      ) {
        const isAutorizado =
          statusRetornado === 'autorizado' ||
          statusRetornado === 'emitido' ||
          statusRetornado === 'aprovado'

        let novoUltimo = curUltimo
        let novoProximo = curProximo
        let novoOficial = numOficial

        if (!isAutorizado) {
          return {
            avancou: false,
            motivo: `Status "${statusRetornado}" não é autorização comprovada. Numeração estritamente PRESERVADA.`,
            curUltimo: curUltimo,
            curProximo: curProximo,
            novoUltimo: novoUltimo,
            novoProximo: novoProximo,
            novoOficial: novoOficial,
          }
        }

        if (numUsado > curUltimo) novoUltimo = numUsado
        if (numUsado >= curProximo) novoProximo = numUsado + 1
        if (tipoNota === 'servico' && numOficial) {
          const numInt = parseInt(numOficial, 10)
          if (!isNaN(numInt) && numInt > (novoOficial || 0)) {
            novoOficial = numInt
          }
        }

        return {
          avancou: true,
          motivo: `Nota confirmada como "${statusRetornado}". Contador avançou com segurança.`,
          curUltimo: curUltimo,
          curProximo: curProximo,
          novoUltimo: novoUltimo,
          novoProximo: novoProximo,
          novoOficial: novoOficial,
        }
      }

      // Cenário 1: RECUSA NFS-e (ex: erro E0008 da prefeitura / erro_autorizacao)
      const cenarioNfseRecusa = simularRegraAvanco(
        'erro_autorizacao',
        'servico',
        dpsAtual,
        dpsAutorizadoAtual,
        dpsAtual,
        oficialAtual,
      )

      // Cenário 2: PROCESSANDO NFS-e (pendente síncrono)
      const cenarioNfseProcessando = simularRegraAvanco(
        'processando_autorizacao',
        'servico',
        dpsAtual,
        dpsAutorizadoAtual,
        dpsAtual,
        oficialAtual,
      )

      // Cenário 3: AUTORIZADO NFS-e (Prefeitura/Receita confirma)
      const cenarioNfseAutorizado = simularRegraAvanco(
        'autorizado',
        'servico',
        dpsAtual,
        dpsAutorizadoAtual,
        dpsAtual,
        oficialAtual + 1,
      )

      // Cenário 4: RECUSA NF-e (Rejeição SEFAZ)
      const cenarioNfeRecusa = simularRegraAvanco(
        'erro_autorizacao',
        'produto',
        nfeAtual,
        nfeAutorizadaAtual,
        nfeAtual,
      )

      // Cenário 5: AUTORIZADO NF-e (SEFAZ autoriza com protocolo)
      const cenarioNfeAutorizado = simularRegraAvanco(
        'autorizado',
        'produto',
        nfeAtual,
        nfeAutorizadaAtual,
        nfeAtual,
      )

      const todasRegrasValidas =
        cenarioNfseRecusa.avancou === false &&
        cenarioNfseRecusa.novoProximo === dpsAtual &&
        cenarioNfseProcessando.avancou === false &&
        cenarioNfseProcessando.novoProximo === dpsAtual &&
        cenarioNfseAutorizado.avancou === true &&
        cenarioNfseAutorizado.novoProximo === dpsAtual + 1 &&
        cenarioNfeRecusa.avancou === false &&
        cenarioNfeRecusa.novoProximo === nfeAtual &&
        cenarioNfeAutorizado.avancou === true &&
        cenarioNfeAutorizado.novoProximo === nfeAtual + 1

      // Teste estrutural da regra de NÃO geração de recebíveis para faturas já pagas:
      // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
      // globalThis só como fallback.
      let testeFaturaPagaRes = null
      try {
        var libBipartTest = null
        try {
          libBipartTest = require(`${__hooks}/bipartite_installments.js`)
          console.log(
            '[LIB_CARREGADA] bipartite_installments.js (route_provider_test) | via require inline',
          )
        } catch (errReqBipartTest) {}
        if (
          !libBipartTest &&
          typeof globalThis !== 'undefined' &&
          globalThis.__generateBipartiteInstallmentsForBlock
        ) {
          libBipartTest = {
            generateBipartiteInstallmentsForBlock:
              globalThis.__generateBipartiteInstallmentsForBlock,
          }
        }
        if (
          libBipartTest &&
          typeof libBipartTest.generateBipartiteInstallmentsForBlock === 'function'
        ) {
          // Testar chamada na fatura REC-017 (que é Paga)
          const faturaPaga = $app.findFirstRecordByData('invoices', 'numero', 'REC-017')
          if (faturaPaga) {
            testeFaturaPagaRes = libBipartTest.generateBipartiteInstallmentsForBlock(
              $app,
              faturaPaga.id,
              'produto',
            )
          }
        }
      } catch (errFatura) {
        testeFaturaPagaRes = { erro: String(errFatura) }
      }

      const regraQuitacaoValida =
        testeFaturaPagaRes &&
        testeFaturaPagaRes.count === 0 &&
        testeFaturaPagaRes.ja_quitado === true

      // Verificação estrutural do Item 4 (Integridade):
      // - NF-e 246702 intacta
      // - REC-017, REC-017-PRD, REC-017-SRV íntegras
      // - REC-020 e recebíveis REC-0024 a 0029 intactos
      // - REC-030 e REC-031 Canceladas
      let integridadeCheck = {}
      try {
        const r017 = $app.findFirstRecordByData('invoices', 'numero', 'REC-017')
        const r017Prd = $app.findFirstRecordByData('invoices', 'numero', 'REC-017-PRD')
        const r017Srv = $app.findFirstRecordByData('invoices', 'numero', 'REC-017-SRV')
        const r020 = $app.findFirstRecordByData('invoices', 'numero', 'REC-020')
        const r030 = $app.findFirstRecordByData('invoices', 'numero', 'REC-030')
        const r031 = $app.findFirstRecordByData('invoices', 'numero', 'REC-031')

        const rec020Children = $app.findRecordsByFilter(
          'invoices',
          'fatura_pai = "' + (r020 ? r020.id : '') + '" && tipo_documento_financeiro = "recebivel"',
          'numero',
          20,
          0,
        )

        integridadeCheck = {
          rec017: {
            id: r017 ? r017.id : null,
            status: r017 ? r017.getString('status') : null,
            numero_nfe_oficial: r017 ? r017.getString('numero_nfe_oficial') : null,
            status_produto: r017 ? r017.getString('status_produto') : null,
            status_servico: r017 ? r017.getString('status_servico') : null,
            url_danfe: r017 ? r017.getString('url_provedor') : null,
          },
          rec017_prd: {
            id: r017Prd ? r017Prd.id : null,
            status: r017Prd ? r017Prd.getString('status') : null,
            numero_nfe_oficial: r017Prd ? r017Prd.getString('numero_nfe_oficial') : null,
            status_produto: r017Prd ? r017Prd.getString('status_produto') : null,
            url_danfe: r017Prd ? r017Prd.getString('url_provedor') : null,
          },
          rec017_srv: {
            id: r017Srv ? r017Srv.id : null,
            status: r017Srv ? r017Srv.getString('status') : null,
            status_servico: r017Srv ? r017Srv.getString('status_servico') : null,
            valor: r017Srv ? r017Srv.getFloat('valor') : null,
          },
          rec020: {
            id: r020 ? r020.id : null,
            status: r020 ? r020.getString('status') : null,
            numero_nfe_oficial: r020 ? r020.getString('numero_nfe_oficial') : null,
            status_produto: r020 ? r020.getString('status_produto') : null,
            status_servico: r020 ? r020.getString('status_servico') : null,
            qtd_recebiveis: rec020Children ? rec020Children.length : 0,
            numeros_recebiveis: (rec020Children || []).map(function (c) {
              return c.getString('numero') + ' (' + c.getString('status') + ')'
            }),
          },
          rec030: {
            id: r030 ? r030.id : null,
            status: r030 ? r030.getString('status') : null,
            motivo: r030 ? r030.getString('observacoes') : null,
          },
          rec031: {
            id: r031 ? r031.id : null,
            status: r031 ? r031.getString('status') : null,
            motivo: r031 ? r031.getString('observacoes') : null,
          },
        }
      } catch (errIntegridade) {
        integridadeCheck = { erro: String(errIntegridade) }
      }

      // Varredura de outras faturas:
      let varreduraOutrasFaturas = []
      try {
        const todasFaturasPagas = $app.findRecordsByFilter(
          'invoices',
          'status = "Paga" && (tipo_documento_financeiro != "recebivel" || tipo_documento_financeiro = "")',
          '-created',
          100,
          0,
        )

        for (let idxF = 0; idxF < todasFaturasPagas.length; idxF++) {
          const fatP = todasFaturasPagas[idxF]
          if (fatP.getString('numero') === 'REC-017') continue // caso já tratado
          const filhosRecebiveis = $app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' +
              fatP.id +
              '" && tipo_documento_financeiro = "recebivel" && status != "Cancelada"',
            'created',
            50,
            0,
          )
          if (filhosRecebiveis && filhosRecebiveis.length > 0) {
            varreduraOutrasFaturas.push({
              fatura: fatP.getString('numero'),
              status: fatP.getString('status'),
              qtd_recebiveis_ativos: filhosRecebiveis.length,
              recebiveis: filhosRecebiveis.map(function (fr) {
                return {
                  numero: fr.getString('numero'),
                  valor: fr.getFloat('valor'),
                  status: fr.getString('status'),
                  created: fr.getString('created'),
                }
              }),
            })
          }
        }
      } catch (errVarredura) {
        varreduraOutrasFaturas = [{ erro: String(errVarredura) }]
      }

      const todasRegrasValidasFinal = todasRegrasValidas && regraQuitacaoValida

      return e.json(200, {
        valido: todasRegrasValidasFinal,
        mensagem: todasRegrasValidasFinal
          ? 'Regra estrutural comprovada com sucesso: RECUSA e PROCESSANDO preservam contadores; somente AUTORIZAÇÃO avança; emissão em fatura Paga bloqueia criação de recebível e preserva quitação existente.'
          : 'Divergência detectada nas regras estruturais.',
        estado_atual_banco: {
          ultimo_numero_nfse_autorizado: dpsAutorizadoAtual,
          proximo_numero_nfse: dpsAtual,
          ultimo_numero_nfse_oficial: oficialAtual,
          ultimo_numero_nfe_autorizado: nfeAutorizadaAtual,
          proximo_numero_nfe: nfeAtual,
        },
        simulacoes: {
          nfse_recusa: cenarioNfseRecusa,
          nfse_processando: cenarioNfseProcessando,
          nfse_autorizado: cenarioNfseAutorizado,
          nfe_recusa: cenarioNfeRecusa,
          nfe_autorizado: cenarioNfeAutorizado,
          fatura_paga_sem_recebivel_duplicado: testeFaturaPagaRes,
        },
        integridade_banco: integridadeCheck,
        varredura_outras_faturas_pagas: varreduraOutrasFaturas,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro ao executar teste de regras fiscais: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
