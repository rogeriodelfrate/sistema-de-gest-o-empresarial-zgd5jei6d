// pocketbase/hooks/route_dfe_tracking.js
// Rastreamento de Notas Fiscais emitidas contra a empresa (Focus NFe API v2)
// Manifestação do Destinatário e download de XML com degradação elegante
// Todas as funções utilitárias ficam declaradas dentro dos handlers para compatibilidade com o motor Goja

// 1. Endpoint: GET /backend/v1/fiscal/dfe/recebidas - Busca notas emitidas contra o CNPJ
routerAdd(
  'GET',
  '/backend/v1/fiscal/dfe/recebidas',
  (e) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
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
        return e.json(200, {
          ok: false,
          disponivel: false,
          motivo: 'Configurações fiscais não localizadas no sistema.',
          notas: [],
        })
      }

      const provedor = fs.getString('provedor')
      const ambiente = fs.getString('ambiente') || 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()

      if (provedor !== 'focus_nfe') {
        return e.json(200, {
          ok: false,
          disponivel: false,
          provedor: provedor || 'nenhum',
          motivo:
            'Provedor fiscal ativo não é Focus NFe. Ative o Focus NFe em Configurações Fiscais ou importe o XML da nota recebida manualmente.',
          notas: [],
        })
      }

      if (!token) {
        return e.json(200, {
          ok: false,
          disponivel: false,
          motivo:
            'Token da Focus NFe (' +
            (isProducao ? 'Produção' : 'Homologação') +
            ') não configurado.',
          notas: [],
        })
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'

      // CNPJ da empresa cadastrado (apenas números para parâmetro query)
      const rawCnpj = (fs.getString('empresa_cnpj') || '').replace(/\D/g, '')
      if (!rawCnpj) {
        return e.json(200, {
          ok: false,
          disponivel: false,
          motivo: 'CNPJ da empresa não cadastrado nas Configurações Fiscais.',
          notas: [],
        })
      }

      const basicCredentials = encodeBase64(token + ':')
      const authHeader = 'Basic ' + basicCredentials

      const targetUrl = baseUrl + '/v2/nfes_recebidas?cnpj=' + encodeURIComponent(rawCnpj)

      let resFocus
      try {
        resFocus = $http.send({
          url: targetUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (DF-e Tracking)',
          },
          timeout: 15,
        })
      } catch (netErr) {
        return e.json(200, {
          ok: false,
          disponivel: false,
          motivo:
            'Falha de comunicação ou timeout ao consultar Focus NFe (' +
            String(netErr) +
            '). Use a importação de XML manual.',
          notas: [],
        })
      }

      if (resFocus.statusCode === 200) {
        let items = []
        try {
          items = JSON.parse(resFocus.raw)
        } catch (_) {
          items = resFocus.json || []
        }
        if (!Array.isArray(items)) {
          items = []
        }
        const ambLabel = isProducao ? 'produção' : 'homologação'
        return e.json(200, {
          ok: true,
          disponivel: true,
          ambiente: ambiente,
          provedor: 'focus_nfe',
          cnpj_consultado: rawCnpj,
          total: items.length,
          notas: items,
          mensagem:
            items.length > 0
              ? items.length +
                ' nota(s) encontrada(s) no ambiente de ' +
                ambLabel +
                ' da Focus NFe.'
              : 'Consulta realizada com sucesso no ambiente de ' +
                ambLabel +
                ' da Focus NFe (CNPJ ' +
                rawCnpj +
                '). Nenhuma nota fiscal nova emitida contra a empresa no momento.',
        })
      } else if (resFocus.statusCode === 401 || resFocus.statusCode === 403) {
        return e.json(200, {
          ok: false,
          disponivel: false,
          ambiente: ambiente,
          provedor: 'focus_nfe',
          statusCode: resFocus.statusCode,
          motivo:
            'Acesso não autorizado na Focus NFe (' +
            (isProducao ? 'Produção' : 'Homologação') +
            '). Verifique o token inserido em Configurações > Fiscal ou se o recurso de NF-e Recebidas/DF-e está ativo no seu plano Focus.',
          notas: [],
        })
      } else if (resFocus.statusCode === 404) {
        // Sem notas encontradas para o CNPJ
        const ambLabel = isProducao ? 'produção' : 'homologação'
        return e.json(200, {
          ok: true,
          disponivel: true,
          ambiente: ambiente,
          provedor: 'focus_nfe',
          cnpj_consultado: rawCnpj,
          total: 0,
          notas: [],
          mensagem:
            'Consulta realizada com sucesso no ambiente de ' +
            ambLabel +
            ' da Focus NFe (CNPJ ' +
            rawCnpj +
            '). Nenhuma nota fiscal pendente emitida contra este CNPJ no momento.',
        })
      } else {
        let detalhe = ''
        try {
          if (resFocus.raw) {
            detalhe = ' Resposta: ' + String(resFocus.raw).slice(0, 160)
          }
        } catch (_) {}
        return e.json(200, {
          ok: false,
          disponivel: false,
          statusCode: resFocus.statusCode,
          motivo:
            'Detecção automática indisponível no provedor (HTTP ' +
            resFocus.statusCode +
            ').' +
            detalhe +
            ' Você pode importar o XML da nota recebida manualmente.',
          notas: [],
        })
      }
    } catch (globalErr) {
      return e.json(200, {
        ok: false,
        disponivel: false,
        motivo: 'Erro inesperado ao consultar notas recebidas: ' + String(globalErr),
        notas: [],
      })
    }
  },
  $apis.requireAuth(),
)

// 2. Endpoint: POST /backend/v1/fiscal/dfe/manifestar - Manifestar uma nota recebida
routerAdd(
  'POST',
  '/backend/v1/fiscal/dfe/manifestar',
  (e) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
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
      let body = {}
      try {
        const reqInfo = e.requestInfo()
        if (reqInfo && reqInfo.body) body = reqInfo.body
      } catch (_) {}

      const chave = (body.chave || '').replace(/\D/g, '').trim()
      const tipoManifesto = (body.tipo || 'ciencia').trim() // 'ciencia' | 'confirmacao' | 'desconhecimento' | 'nao_realizada'
      const justificativa = (body.justificativa || '').trim()

      if (!chave || chave.length !== 44) {
        return e.json(400, {
          ok: false,
          error: 'Chave de acesso inválida (deve conter 44 dígitos).',
        })
      }

      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, {
          ok: false,
          error: 'Configurações fiscais não encontradas no sistema.',
        })
      }

      const ambiente = fs.getString('ambiente') || 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não configurado para o ambiente ativo.',
        })
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'

      const basicCredentials = encodeBase64(token + ':')
      const authHeader = 'Basic ' + basicCredentials

      const targetUrl = baseUrl + '/v2/nfes_recebidas/' + encodeURIComponent(chave) + '/manifesto'

      const payloadToSend = {
        tipo: tipoManifesto,
      }
      if (tipoManifesto === 'nao_realizada' && justificativa) {
        payloadToSend.justificativa = justificativa
      }

      let resFocus
      try {
        resFocus = $http.send({
          url: targetUrl,
          method: 'POST',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (DF-e Manifesto)',
          },
          body: JSON.stringify(payloadToSend),
          timeout: 20,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          error: 'Falha de rede ao conectar com a Focus NFe: ' + String(netErr),
        })
      }

      let jsonRes = null
      try {
        jsonRes = JSON.parse(resFocus.raw)
      } catch (_) {
        jsonRes = resFocus.json || {}
      }

      if (resFocus.statusCode === 200) {
        // Evento registrado com sucesso na SEFAZ pela Focus
        return e.json(200, {
          ok: true,
          status: jsonRes.status || 'evento_registrado',
          status_sefaz: jsonRes.status_sefaz || '',
          mensagem_sefaz: jsonRes.mensagem_sefaz || 'Manifestação registrada com sucesso.',
          protocolo: jsonRes.protocolo || '',
          data_manifesto: jsonRes.data_manifesto || new Date().toISOString(),
          tipo: tipoManifesto,
        })
      } else {
        const erroMsg =
          jsonRes.mensagem ||
          jsonRes.error ||
          jsonRes.mensagem_sefaz ||
          'Focus NFe retornou status HTTP ' + resFocus.statusCode
        return e.json(400, {
          ok: false,
          error: erroMsg,
          statusCode: resFocus.statusCode,
          details: jsonRes,
        })
      }
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao processar manifestação: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// 3. Endpoint: GET /backend/v1/fiscal/dfe/xml/{chave} - Baixa XML completo da nota
routerAdd(
  'GET',
  '/backend/v1/fiscal/dfe/xml/{chave}',
  (e) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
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
      const chaveParam = (e.request.pathValue('chave') || '').replace(/\D/g, '').trim()
      if (!chaveParam || chaveParam.length !== 44) {
        return e.json(400, {
          ok: false,
          error: 'Chave de NF-e inválida.',
        })
      }

      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, {
          ok: false,
          error: 'Configurações fiscais não encontradas.',
        })
      }

      const ambiente = fs.getString('ambiente') || 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token fiscal não configurado.',
        })
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'

      const basicCredentials = encodeBase64(token + ':')
      const authHeader = 'Basic ' + basicCredentials

      const targetUrl = baseUrl + '/v2/nfes_recebidas/' + encodeURIComponent(chaveParam) + '.xml'

      let resFocus
      try {
        resFocus = $http.send({
          url: targetUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/xml, text/xml',
            'User-Agent': 'RD-Gestao-ERP/1.0 (DF-e XML Download)',
          },
          timeout: 25,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          error: 'Falha de comunicação ao obter XML na Focus NFe: ' + String(netErr),
        })
      }

      if (resFocus.statusCode === 200 && resFocus.raw) {
        return e.json(200, {
          ok: true,
          chave: chaveParam,
          xml: String(resFocus.raw),
        })
      } else {
        return e.json(400, {
          ok: false,
          statusCode: resFocus.statusCode,
          error:
            'XML completo ainda não disponível no provedor para esta nota (a nota precisa ser manifestada antes com ciência ou confirmação para a SEFAZ liberar o XML integral).',
        })
      }
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao baixar XML: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
