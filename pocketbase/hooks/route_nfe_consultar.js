// pocketbase/hooks/route_nfe_consultar.js
// Endpoint para consultar a situação de notas fiscais emitidas (Focus NFe, Nuvem Fiscal, etc.)
// GET /backend/v1/fiscal/nfe/{numero_provedor}/consultar
// Atualiza url_provedor e historico_status da fatura correspondente.

routerAdd(
  'GET',
  '/backend/v1/fiscal/nfe/{numero_provedor}/consultar',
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
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, {
          ok: false,
          error: 'Número no provedor é obrigatório.',
        })
      }

      // 1. Localizar a fatura no banco de dados
      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (_) {
        // Tentar também buscar por id da fatura ou numero da fatura caso o parâmetro tenha vindo assim
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (_) {
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (_) {}
        }
      }

      if (!invoice) {
        return e.json(404, {
          ok: false,
          error:
            'Fatura com número de provedor "' +
            numProvedorParam +
            '" não foi localizada no sistema.',
        })
      }

      const invoiceProvedor = invoice.getString('provedor') || 'focus_nfe'
      const invoiceNumProvedor = invoice.getString('numero_provedor') || numProvedorParam
      let currentUrlProvedor = invoice.getString('url_provedor') || ''

      // Se a URL do provedor estiver vazia em notas antigas, construir a URL padrão oficial
      if (!currentUrlProvedor) {
        currentUrlProvedor =
          'https://fiscal.' + invoiceProvedor + '.com.br/danfe/' + invoiceNumProvedor
        invoice.set('url_provedor', currentUrlProvedor)
      }

      // 2. Carregar configurações fiscais ativas
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = fs
        ? isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()
        : ''

      // 3. Se for Focus NFe e houver token configurado, consultar a API da Focus
      let focusData = null
      let consultaMensagem = ''
      let situacaoNota = invoice.getString('status') || 'Emitida'

      if (invoiceProvedor === 'focus_nfe' && token) {
        const baseUrl = isProducao
          ? 'https://api.focusnfe.com.br'
          : 'https://homologacao.focusnfe.com.br'

        const basicCredentials = encodeBase64(token + ':')
        const authHeader = 'Basic ' + basicCredentials

        // Se for serviço (NFS-e) ou produto (NF-e)
        const isServico =
          invoice.getString('tipo') === 'servico' || invoiceNumProvedor.indexOf('NFS') >= 0
        const endpointPath = isServico
          ? '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor)
          : '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1'

        try {
          const resFocus = $http.send({
            url: baseUrl + endpointPath,
            method: 'GET',
            headers: {
              Authorization: authHeader,
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (Consulta NFe)',
            },
            timeout: 15,
          })

          if (resFocus.statusCode === 200) {
            try {
              focusData = JSON.parse(resFocus.raw)
            } catch (_) {
              focusData = resFocus.json || {}
            }

            if (focusData) {
              // Se a API retornou URL do DANFE ou PDF, atualizar
              if (focusData.caminho_danfe) {
                currentUrlProvedor = baseUrl + focusData.caminho_danfe
                invoice.set('url_provedor', currentUrlProvedor)
              } else if (focusData.url_danfe) {
                currentUrlProvedor = focusData.url_danfe
                invoice.set('url_provedor', currentUrlProvedor)
              } else if (focusData.url) {
                currentUrlProvedor = focusData.url
                invoice.set('url_provedor', currentUrlProvedor)
              }

              if (
                focusData.status === 'autorizado' ||
                focusData.status === 'emitido' ||
                focusData.status === 'aprovado'
              ) {
                situacaoNota = 'Emitida'
                consultaMensagem = 'Nota autorizada e ativa na SEFAZ/Prefeitura via Focus NFe.'
              } else if (focusData.status === 'cancelado') {
                situacaoNota = 'Cancelada'
                consultaMensagem = 'Nota cancelada na SEFAZ/Prefeitura via Focus NFe.'
              } else if (focusData.status === 'processando_autorizacao') {
                situacaoNota = 'Emitida'
                consultaMensagem = 'Nota em processamento de autorização na SEFAZ/Prefeitura.'
              } else if (focusData.status === 'erro_autorizacao') {
                consultaMensagem =
                  'Rejeição na SEFAZ: ' +
                  (focusData.mensagem_sefaz || focusData.erros || 'Erro de validação fiscal.')
              } else {
                consultaMensagem = 'Situação na Focus: ' + (focusData.status || 'Registrada')
              }
            }
          } else if (resFocus.statusCode === 404) {
            // Nota foi emitida pelo simulador/ambiente anterior ou ainda aguarda fila
            consultaMensagem =
              'Nota registrada no ERP com número ' +
              invoiceNumProvedor +
              '. Aguardando transmissão ou emitida em modo de contingência/homologação.'
          } else {
            consultaMensagem =
              'Consulta ao provedor retornou HTTP ' +
              resFocus.statusCode +
              '. Documento registrado no ERP.'
          }
        } catch (netErr) {
          consultaMensagem =
            'Consulta remota temporariamente inacessível (' +
            String(netErr) +
            '). Usando dados locais do ERP.'
        }
      } else {
        consultaMensagem =
          'Nota fiscal emitida via ' + invoiceProvedor + ' com número ' + invoiceNumProvedor + '.'
      }

      // 4. Registrar histórico da consulta na fatura
      let existingHistory = []
      try {
        const rawHistory = invoice.getString('historico_status')
        if (rawHistory) {
          existingHistory = JSON.parse(rawHistory)
        }
      } catch (_) {}

      if (!Array.isArray(existingHistory)) {
        existingHistory = []
      }

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: e.auth
          ? e.auth.getString('name') || e.auth.getString('email')
          : 'Consulta Fiscal',
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: situacaoNota,
        motivo:
          'Consulta de situação fiscal (' +
          invoiceProvedor +
          '): ' +
          (consultaMensagem || 'Verificação concluída.'),
      })

      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      $app.save(invoice)

      return e.json(200, {
        ok: true,
        fatura_id: invoice.id,
        numero_fatura: invoice.getString('numero'),
        provedor: invoiceProvedor,
        numero_provedor: invoiceNumProvedor,
        url_provedor: currentUrlProvedor,
        status: situacaoNota,
        status_sefaz: focusData ? focusData.status_sefaz || focusData.status || '' : '',
        mensagem_sefaz: consultaMensagem,
        ambiente: ambiente,
        detalhes: focusData || {
          status: situacaoNota,
          numero_provedor: invoiceNumProvedor,
          url_provedor: currentUrlProvedor,
          provedor: invoiceProvedor,
        },
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao consultar nota emitida: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
