// pocketbase/hooks/route_nfe_consultar.js
// Endpoint para consultar a situação de notas fiscais emitidas (Focus NFe, Nuvem Fiscal, etc.)
// GET /backend/v1/fiscal/nfe/{numero_provedor}/consultar
// GET /backend/v1/fiscal/nfe/{numero_provedor}/danfe

routerAdd('GET', '/backend/v1/fiscal/nfe/{numero_provedor}/danfe', (e) => {
  try {
    const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
    if (!numProvedorParam) {
      return e.json(400, { ok: false, error: 'Número de referência da nota é obrigatório.' })
    }

    // 1. Localizar a fatura no sistema
    let invoice = null
    try {
      invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
    } catch (_) {
      try {
        invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
        } catch (_) {}
      }
    }

    const invoiceNumProvedor = invoice
      ? invoice.getString('numero_provedor') || numProvedorParam
      : numProvedorParam
    const invoiceProvedor = invoice ? invoice.getString('provedor') || 'focus_nfe' : 'focus_nfe'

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

    if (!token && invoiceProvedor === 'focus_nfe') {
      return e.html(
        400,
        '<html><body style="font-family:sans-serif;padding:30px;text-align:center;">' +
          '<h2 style="color:#b91c1c;">Token Fiscal não Configurado</h2>' +
          '<p>Configure o token da Focus NFe nas configurações fiscais do ERP para visualizar a DANFE.</p>' +
          '</body></html>',
      )
    }

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'

    // Encode Basic Auth inline
    let authHeader = ''
    if (token) {
      const authStr = token + ':'
      let encoded = ''
      if (typeof btoa === 'function') {
        encoded = btoa(authStr)
      } else if (typeof Buffer !== 'undefined') {
        encoded = Buffer.from(authStr).toString('base64')
      } else {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
        let i = 0
        while (i < authStr.length) {
          const chr1 = authStr.charCodeAt(i++)
          const chr2 = authStr.charCodeAt(i++)
          const chr3 = authStr.charCodeAt(i++)
          const enc1 = chr1 >> 2
          const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
          const enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
          const enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
          encoded +=
            chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
        }
      }
      authHeader = 'Basic ' + encoded
    }

    // 3. Consultar a Focus NFe para obter o caminho_danfe, url_danfe ou chave da nota
    const isServico =
      (invoice && invoice.getString('tipo') === 'servico') || invoiceNumProvedor.indexOf('NFS') >= 0
    const endpointPath = isServico
      ? '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor)
      : '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1'

    let focusData = null
    try {
      const resFocus = $http.send({
        url: baseUrl + endpointPath,
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'User-Agent': 'RD-Gestao-ERP/1.0 (DANFE Proxy)',
        },
        timeout: 20,
      })

      if (resFocus.statusCode === 200) {
        try {
          focusData = JSON.parse(resFocus.raw)
        } catch (_) {
          focusData = resFocus.json || {}
        }
      }
    } catch (errReq) {
      console.warn('[danfe_proxy] Erro na requisição à Focus NFe:', errReq)
    }

    // Se temos URL direta (ex: S3 presigned url_danfe ou url do espelho da NFSe)
    let directDanfeUrl = ''
    if (focusData) {
      if (focusData.url_danfe) {
        directDanfeUrl = focusData.url_danfe
      } else if (focusData.caminho_danfe) {
        directDanfeUrl = baseUrl + focusData.caminho_danfe
      } else if (focusData.url && focusData.url.indexOf('http') === 0) {
        directDanfeUrl = focusData.url
      }
    }

    // Se obtivemos uma URL externa completa e válida
    if (directDanfeUrl) {
      // Tentar baixar o arquivo para servir diretamente em stream/inline PDF
      try {
        const resPdf = $http.send({
          url: directDanfeUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            'User-Agent': 'RD-Gestao-ERP/1.0 (DANFE Stream)',
          },
          timeout: 25,
        })

        // Se a Focus retornar redirect 302 com o Location do S3
        if (
          (resPdf.statusCode === 301 || resPdf.statusCode === 302 || resPdf.statusCode === 307) &&
          resPdf.headers
        ) {
          const loc = resPdf.headers.Location || resPdf.headers.location || ''
          if (loc) {
            return e.redirect(302, loc)
          }
        }

        if (resPdf.statusCode === 200 && resPdf.raw) {
          const pdfData = resPdf.raw
          const isHtml =
            String(pdfData).indexOf('<html') >= 0 || String(pdfData).indexOf('<!DOCTYPE') >= 0
          if (isHtml) {
            e.response.header().set('Content-Type', 'text/html; charset=utf-8')
            return e.html(200, String(pdfData))
          }

          e.response.header().set('Content-Type', 'application/pdf')
          e.response
            .header()
            .set('Content-Disposition', 'inline; filename="DANFE-' + invoiceNumProvedor + '.pdf"')
          return e.blob(200, 'application/pdf', pdfData)
        }
      } catch (streamErr) {
        console.warn('[danfe_proxy] Falha no streaming direto, tentando redirect:', streamErr)
      }

      // Fallback de redirecionamento para o link obtido da Focus
      return e.redirect(302, directDanfeUrl)
    }

    // Se a nota não foi localizada na API da Focus ou ainda está sem DANFE disponível
    const msgSefaz = focusData ? focusData.mensagem_sefaz || focusData.status || '' : ''
    return e.html(
      200,
      '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>DANFE / Documento Fiscal - ' +
        invoiceNumProvedor +
        '</title>' +
        '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;padding:24px;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:90vh}.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;max-width:520px;box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);text-align:center}.badge{display:inline-block;padding:4px 12px;border-radius:9999px;font-weight:700;font-size:12px;text-transform:uppercase;margin-bottom:12px;background:#fef3c7;color:#92400e}.btn{display:inline-block;margin-top:20px;padding:10px 20px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px}</style></head><body>' +
        '<div class="card">' +
        '<div class="badge">Ambiente de ' +
        (isProducao ? 'Produção' : 'Homologação') +
        '</div>' +
        '<h2 style="margin:0 0 8px;font-size:20px;color:#134e4a;">Documento Fiscal ' +
        invoiceNumProvedor +
        '</h2>' +
        '<p style="font-size:14px;color:#475569;line-height:1.5;">' +
        (msgSefaz
          ? 'Situação na Focus NFe: <strong>' +
            msgSefaz +
            '</strong>.<br/>O DANFE é gerado automaticamente assim que a SEFAZ conclui a autorização do protocolo.'
          : 'Nota fiscal registrada no ERP com identificador <strong>' +
            invoiceNumProvedor +
            '</strong>. Em ambiente de homologação, consulte a situação na Focus pelo painel do Financeiro.') +
        '</p>' +
        (invoice
          ? '<p style="font-size:12px;color:#94a3b8;margin-top:16px;">Fatura ' +
            invoice.getString('numero') +
            ' &bull; Valor: R$ ' +
            (invoice.getFloat('valor') || 0).toFixed(2) +
            '</p>'
          : '') +
        '<a href="javascript:window.close()" class="btn">Fechar Janela</a>' +
        '</div></body></html>',
    )
  } catch (err) {
    return e.html(
      500,
      '<html><body style="font-family:sans-serif;padding:30px;text-align:center;">' +
        '<h3 style="color:#b91c1c;">Erro ao consultar DANFE</h3>' +
        '<p>' +
        String(err) +
        '</p>' +
        '</body></html>',
    )
  }
})

routerAdd(
  'GET',
  '/backend/v1/fiscal/nfe/{numero_provedor}/consultar',
  (e) => {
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

      if (
        !currentUrlProvedor ||
        currentUrlProvedor.indexOf('fiscal.focus_nfe.com.br') >= 0 ||
        currentUrlProvedor.indexOf('focus_nfe.com.br') >= 0
      ) {
        currentUrlProvedor =
          '/backend/v1/fiscal/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/danfe'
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

        const authStr = token + ':'
        let basicCredentials = ''
        if (typeof btoa === 'function') {
          basicCredentials = btoa(authStr)
        } else if (typeof Buffer !== 'undefined') {
          basicCredentials = Buffer.from(authStr).toString('base64')
        } else {
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
          let i = 0
          while (i < authStr.length) {
            const chr1 = authStr.charCodeAt(i++)
            const chr2 = authStr.charCodeAt(i++)
            const chr3 = authStr.charCodeAt(i++)
            const enc1 = chr1 >> 2
            const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
            const enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
            const enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
            basicCredentials +=
              chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
          }
        }
        const authHeader = 'Basic ' + basicCredentials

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
              if (focusData.url_danfe) {
                currentUrlProvedor = focusData.url_danfe
                invoice.set('url_provedor', currentUrlProvedor)
              } else if (focusData.url && focusData.url.indexOf('http') === 0) {
                currentUrlProvedor = focusData.url
                invoice.set('url_provedor', currentUrlProvedor)
              } else if (focusData.caminho_danfe) {
                currentUrlProvedor =
                  '/backend/v1/fiscal/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/danfe'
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
