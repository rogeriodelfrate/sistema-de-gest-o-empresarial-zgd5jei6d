// pocketbase/hooks/route_cnpj_lookup.js
// Endpoint seguro para consulta de dados cadastrais de CNPJ no backend Skip Cloud
// Suporta múltiplos provedores públicos em cascata (BrasilAPI, ReceitaWS, CNPJ.ws, MinhaReceita)
// Evita bloqueios de CORS e SSL no navegador do cliente

routerAdd(
  'GET',
  '/backend/v1/cnpj/{cnpj}',
  (e) => {
    const rawCnpj = e.request.pathValue('cnpj') || ''
    const cleanCnpj = String(rawCnpj).replace(/\D/g, '')

    if (cleanCnpj.length !== 14) {
      return e.json(400, {
        ok: false,
        error: 'CNPJ inválido. Envie exatamente os 14 dígitos numéricos.',
      })
    }

    let result = null
    let providerUsed = ''
    let lastError = ''

    // Helper para tentar chamar cada provedor com timeout de 8 segundos
    // Provedor 1: BrasilAPI
    try {
      const res = $http.send({
        url: 'https://brasilapi.com.br/api/cnpj/v1/' + cleanCnpj,
        method: 'GET',
        headers: {
          'User-Agent': 'MiniERP-SkipCloud/1.0 (Consulta Cadastral)',
          Accept: 'application/json',
        },
        timeout: 8,
      })

      if (res.statusCode === 200 && res.json) {
        const data = res.json
        result = {
          razao_social: data.razao_social || '',
          nome_fantasia: data.nome_fantasia || '',
          logradouro: data.logradouro || '',
          numero: data.numero || '',
          complemento: data.complemento || '',
          bairro: data.bairro || '',
          municipio: data.municipio || '',
          uf: data.uf || '',
          cep: data.cep || '',
          codigo_municipio_ibge: data.codigo_municipio_ibge
            ? String(data.codigo_municipio_ibge)
            : '',
          email: data.email || '',
          telefone: data.ddd_telefone_1 || '',
          contato_nome:
            data.qsa && data.qsa.length > 0 && data.qsa[0].nome_socio ? data.qsa[0].nome_socio : '',
          situacao_cadastral: data.descricao_situacao_cadastral || '',
        }
        providerUsed = 'BrasilAPI'
      } else if (res.statusCode === 404) {
        return e.json(404, {
          ok: false,
          error: 'CNPJ não encontrado na base pública da Receita Federal.',
        })
      } else {
        lastError = 'BrasilAPI retornou status ' + res.statusCode
      }
    } catch (err1) {
      lastError = 'BrasilAPI: ' + String(err1)
    }

    // Provedor 2: Minha Receita (minhareceita.org)
    if (!result) {
      try {
        const res = $http.send({
          url: 'https://minhareceita.org/' + cleanCnpj,
          method: 'GET',
          headers: {
            'User-Agent': 'MiniERP-SkipCloud/1.0 (Consulta Cadastral)',
            Accept: 'application/json',
          },
          timeout: 8,
        })

        if (res.statusCode === 200 && res.json) {
          const data = res.json
          result = {
            razao_social: data.razao_social || '',
            nome_fantasia: data.nome_fantasia || '',
            logradouro: data.logradouro || '',
            numero: data.numero || '',
            complemento: data.complemento || '',
            bairro: data.bairro || '',
            municipio: data.municipio || '',
            uf: data.uf || '',
            cep: data.cep || '',
            codigo_municipio_ibge: data.codigo_municipio_ibge
              ? String(data.codigo_municipio_ibge)
              : '',
            email: data.email || '',
            telefone: data.ddd_telefone_1 || '',
            contato_nome:
              data.qsa && data.qsa.length > 0 && data.qsa[0].nome_socio
                ? data.qsa[0].nome_socio
                : '',
            situacao_cadastral: data.descricao_situacao_cadastral || '',
          }
          providerUsed = 'MinhaReceita'
        } else if (res.statusCode === 404) {
          return e.json(404, {
            ok: false,
            error: 'CNPJ não encontrado na base de dados.',
          })
        }
      } catch (err2) {
        lastError = 'MinhaReceita: ' + String(err2)
      }
    }

    // Provedor 3: ReceitaWS (receitaws.com.br)
    if (!result) {
      try {
        const res = $http.send({
          url: 'https://receitaws.com.br/v1/cnpj/' + cleanCnpj,
          method: 'GET',
          headers: {
            'User-Agent': 'MiniERP-SkipCloud/1.0 (Consulta Cadastral)',
            Accept: 'application/json',
          },
          timeout: 8,
        })

        if (res.statusCode === 200 && res.json) {
          const data = res.json
          if (data.status === 'OK') {
            result = {
              razao_social: data.nome || '',
              nome_fantasia: data.fantasia || '',
              logradouro: data.logradouro || '',
              numero: data.numero || '',
              complemento: data.complemento || '',
              bairro: data.bairro || '',
              municipio: data.municipio || '',
              uf: data.uf || '',
              cep: data.cep || '',
              codigo_municipio_ibge: data.ibge ? String(data.ibge) : '',
              email: data.email || '',
              telefone: data.telefone || '',
              contato_nome:
                data.qsa && data.qsa.length > 0 && data.qsa[0].nome ? data.qsa[0].nome : '',
              situacao_cadastral: data.situacao || '',
            }
            providerUsed = 'ReceitaWS'
          } else if (data.message) {
            lastError = data.message
          }
        }
      } catch (err3) {
        lastError = 'ReceitaWS: ' + String(err3)
      }
    }

    // Provedor 4: CNPJ.ws (publica.cnpj.ws)
    if (!result) {
      try {
        const res = $http.send({
          url: 'https://publica.cnpj.ws/cnpj/' + cleanCnpj,
          method: 'GET',
          headers: {
            'User-Agent': 'MiniERP-SkipCloud/1.0 (Consulta Cadastral)',
            Accept: 'application/json',
          },
          timeout: 8,
        })

        if (res.statusCode === 200 && res.json) {
          const data = res.json
          const est = data.estabelecimento || {}
          result = {
            razao_social: data.razao_social || '',
            nome_fantasia: est.nome_fantasia || '',
            logradouro:
              (est.tipo_logradouro ? est.tipo_logradouro + ' ' : '') + (est.logradouro || ''),
            numero: est.numero || '',
            complemento: est.complemento || '',
            bairro: est.bairro || '',
            municipio: est.cidade && est.cidade.nome ? est.cidade.nome : '',
            uf: est.estado && est.estado.sigla ? est.estado.sigla : '',
            cep: est.cep || '',
            codigo_municipio_ibge:
              est.cidade && est.cidade.ibge_id ? String(est.cidade.ibge_id) : '',
            email: est.email || '',
            telefone: (est.ddd1 ? est.ddd1 : '') + (est.telefone1 ? est.telefone1 : ''),
            contato_nome:
              data.socios && data.socios.length > 0 && data.socios[0].nome
                ? data.socios[0].nome
                : '',
            situacao_cadastral: est.situacao_cadastral || '',
            inscricao_estadual:
              est.inscricoes_estaduais &&
              est.inscricoes_estaduais.length > 0 &&
              est.inscricoes_estaduais[0].inscricao_estadual
                ? est.inscricoes_estaduais[0].inscricao_estadual
                : '',
          }
          providerUsed = 'CNPJ.ws'
        }
      } catch (err4) {
        lastError = 'CNPJ.ws: ' + String(err4)
      }
    }

    // Se encontrou dados mas o código IBGE do município veio vazio ou '0',
    // tenta obter o código IBGE através do CEP via BrasilAPI CEP v2
    if (result) {
      const hasIbge =
        result.codigo_municipio_ibge &&
        result.codigo_municipio_ibge !== '0' &&
        result.codigo_municipio_ibge.trim() !== ''

      if (!hasIbge && result.cep) {
        const cleanCep = String(result.cep).replace(/\D/g, '')
        if (cleanCep.length === 8) {
          try {
            const cepRes = $http.send({
              url: 'https://brasilapi.com.br/api/cep/v2/' + cleanCep,
              method: 'GET',
              headers: {
                'User-Agent': 'MiniERP-SkipCloud/1.0 (Consulta Cadastral)',
                Accept: 'application/json',
              },
              timeout: 5,
            })
            if (cepRes.statusCode === 200 && cepRes.json) {
              const cepData = cepRes.json
              let ibgeFromCep = ''
              if (cepData.ibge && cepData.ibge.city) {
                ibgeFromCep = String(cepData.ibge.city)
              } else if (cepData.city_ibge_code) {
                ibgeFromCep = String(cepData.city_ibge_code)
              } else if (cepData.ibge && typeof cepData.ibge === 'string') {
                ibgeFromCep = cepData.ibge
              }
              if (ibgeFromCep && ibgeFromCep !== '0') {
                result.codigo_municipio_ibge = ibgeFromCep
              }
            }
          } catch (cepErr) {
            // falha silenciosa no enriquecimento do CEP, segue com o resultado
          }
        }
      }

      return e.json(200, {
        ok: true,
        provedor: providerUsed,
        dados: result,
      })
    }

    return e.json(502, {
      ok: false,
      error:
        'Não foi possível consultar o CNPJ nos provedores públicos no momento. ' +
        (lastError
          ? '(' + lastError + ')'
          : 'Por favor, tente novamente ou preencha os dados manualmente.'),
    })
  },
  $apis.requireAuth(),
)
