// pocketbase/hooks/route_fiscal_operations.js
// Endpoints de Operações Fiscais para Faturas Emitidas:
// 1. DELETE /backend/v1/fiscal/nfe/{numero_provedor}/cancelar — Cancelamento com motivo e prazo legal
// 2. POST   /backend/v1/fiscal/nfe/{numero_provedor}/cce      — Carta de Correção Eletrônica (CC-e) (NF-e)
// 3. GET    /backend/v1/fiscal/nfe/{numero_provedor}/xml      — Download do XML oficial da nota autorizada
//
// Regras de negócio SEFAZ / Prefeitura SP:
// - NF-e (modelo 55): Cancelamento regular até 24h após autorização; após isso extemporâneo; CC-e permitida (mín 15 caracteres).
// - NFS-e (São Paulo): Cancelamento até o 10º dia do mês seguinte à emissão; CC-e NÃO adotada pela prefeitura de SP.

routerAdd(
  'DELETE',
  '/backend/v1/fiscal/nfe/{numero_provedor}/cancelar',
  (e) => {
    try {
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, { ok: false, error: 'Identificador da nota no provedor é obrigatório.' })
      }

      // Ler corpo com justificativa
      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}
      const justificativa = (body.justificativa || body.motivo || '').trim()
      if (!justificativa || justificativa.length < 15) {
        return e.json(400, {
          ok: false,
          error:
            'A justificativa do cancelamento é obrigatória e deve conter no mínimo 15 caracteres (exigência SEFAZ/Prefeitura).',
        })
      }

      // 1. Localizar fatura (suporta match exato, busca por id, por número ou por substring no par bipartido 'PRD;SRV')
      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (_) {
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (_) {
            try {
              const matchedInvs = $app.findRecordsByFilter(
                'invoices',
                "numero_provedor ~ '" + numProvedorParam + "'",
                '-created',
                1,
                0,
              )
              if (matchedInvs.length > 0) {
                invoice = matchedInvs[0]
              }
            } catch (_) {}
          }
        }
      }

      if (!invoice) {
        return e.json(404, {
          ok: false,
          error:
            'Fatura correspondente a "' + numProvedorParam + '" não foi localizada no sistema.',
        })
      }

      const invoiceNumProvedor = invoice.getString('numero_provedor') || numProvedorParam
      // Detectar se está cancelando apenas uma ref específica
      const isIndividualPart =
        numProvedorParam.includes('_PRD_') || numProvedorParam.includes('_SRV_')
      const targetCancelRef = isIndividualPart ? numProvedorParam : invoiceNumProvedor
      const isServico =
        targetCancelRef.indexOf('_SRV_') >= 0 ||
        targetCancelRef.indexOf('NFS') >= 0 ||
        (invoice.getString('tipo') === 'servico' && targetCancelRef.indexOf('_PRD_') < 0)

      // 2. Carregar configurações fiscais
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

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não está configurado em Configurações > Fiscal.',
        })
      }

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
          const c1 = authStr.charCodeAt(i++)
          const c2 = authStr.charCodeAt(i++)
          const c3 = authStr.charCodeAt(i++)
          const e1 = c1 >> 2
          const e2 = ((c1 & 3) << 4) | (c2 >> 4)
          const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
          const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
          basicCredentials +=
            chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
        }
      }
      const authHeader = 'Basic ' + basicCredentials

      // Endpoint Focus:
      // NF-e: DELETE /v2/nfe/{ref} com body { justificativa }
      // NFS-e: DELETE /v2/nfse/{ref} com body { justificativa }
      const endpoint = isServico
        ? '/v2/nfse/' + encodeURIComponent(targetCancelRef)
        : '/v2/nfe/' + encodeURIComponent(targetCancelRef)

      const cancelPayload = { justificativa: justificativa }

      console.log(
        '[route_fiscal_operations] Cancelando nota:',
        baseUrl + endpoint,
        'Motivo:',
        justificativa,
      )
      let resFocus = null
      try {
        resFocus = $http.send({
          url: baseUrl + endpoint,
          method: 'DELETE',
          body: JSON.stringify(cancelPayload),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Cancel NFe)',
          },
          timeout: 30,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          error: 'Falha de rede ao conectar com a Focus NFe para cancelamento: ' + String(netErr),
        })
      }

      let respData = null
      try {
        respData = JSON.parse(resFocus.raw)
      } catch (_) {
        respData = resFocus.json || {}
      }

      const statusCode = resFocus.statusCode
      console.log(
        '[route_fiscal_operations] Cancel response HTTP:',
        statusCode,
        'Raw:',
        String(resFocus.raw).substring(0, 400),
      )

      // Sucesso na Focus para cancelamento: HTTP 200 ou 202
      const isSuccess = statusCode === 200 || statusCode === 202

      if (!isSuccess) {
        let erroMsg =
          respData?.mensagem_sefaz ||
          respData?.mensagem ||
          respData?.error ||
          'Erro no cancelamento da nota'
        if (respData?.erros && Array.isArray(respData.erros)) {
          erroMsg +=
            ' — ' +
            respData.erros
              .map((er) => (typeof er === 'string' ? er : er.mensagem || JSON.stringify(er)))
              .join('; ')
        }
        return e.json(400, {
          ok: false,
          error: 'Focus NFe/SEFAZ recusou o cancelamento (HTTP ' + statusCode + '): ' + erroMsg,
          detalhes: respData,
        })
      }

      // Atualizar status e histórico da fatura no ERP
      let existingHistory = []
      try {
        const rawHistory = invoice.getString('historico_status')
        if (rawHistory) existingHistory = JSON.parse(rawHistory)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      const userNome = e.auth
        ? e.auth.getString('name') || e.auth.getString('email')
        : 'Cancelamento Fiscal'

      const isBipartida =
        invoice.getString('nota_divisao') === 'mae' ||
        (invoice.getString('numero_provedor') || '').includes(';')

      let finalInvoiceStatus = 'Cancelada'
      let cancellationTypeNote = ''

      if (isBipartida && isIndividualPart) {
        // Se cancelou só uma parte, a outra parte continua ativa! Mantém a fatura como 'Emitida'
        finalInvoiceStatus = 'Emitida'
        cancellationTypeNote = `Cancelamento INDIVIDUAL de ${isServico ? 'NFS-e de Serviços' : 'NF-e de Materiais'} (ref ${targetCancelRef}). A outra nota do par permanece ATIVA.`
      } else {
        cancellationTypeNote = `Cancelamento da nota fiscal ref ${targetCancelRef}.`
      }

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: userNome,
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: finalInvoiceStatus,
        motivo: `${cancellationTypeNote} Via Focus NFe (${ambiente}). Motivo SEFAZ/Prefeitura: "${justificativa}". Retorno: ${respData?.status || 'cancelado'}.`,
      })

      invoice.set('status', finalInvoiceStatus)
      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      invoice.set(
        'observacoes',
        (invoice.getString('observacoes') || '') +
          ` | [CANCELAMENTO ${targetCancelRef}] em ${new Date().toISOString()} por ${userNome}: ${justificativa}`,
      )
      $app.save(invoice)

      return e.json(200, {
        ok: true,
        message:
          isBipartida && isIndividualPart
            ? `Nota individual (${isServico ? 'NFS-e Serviços' : 'NF-e Materiais'}) cancelada com sucesso! A outra nota do par permanece ativa.`
            : 'Nota fiscal cancelada com sucesso junto à SEFAZ/Prefeitura!',
        fatura_id: invoice.id,
        numero_fatura: invoice.getString('numero'),
        ref_cancelada: targetCancelRef,
        is_individual: isBipartida && isIndividualPart,
        status: finalInvoiceStatus,
        status_provedor: respData?.status || 'cancelado',
        detalhes: respData,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao processar cancelamento fiscal: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// POST /backend/v1/fiscal/nfe/{numero_provedor}/cce — Carta de Correção Eletrônica (NF-e modelo 55)
routerAdd(
  'POST',
  '/backend/v1/fiscal/nfe/{numero_provedor}/cce',
  (e) => {
    try {
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, { ok: false, error: 'Identificador da nota no provedor é obrigatório.' })
      }

      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}
      const correcao = (body.correcao || body.texto || '').trim()
      if (!correcao || correcao.length < 15) {
        return e.json(400, {
          ok: false,
          error:
            'O texto da Carta de Correção (CC-e) deve conter no mínimo 15 caracteres (exigência do leiaute SEFAZ).',
        })
      }
      if (correcao.length > 1000) {
        return e.json(400, {
          ok: false,
          error: 'O texto da Carta de Correção não pode ultrapassar 1000 caracteres.',
        })
      }

      // 1. Localizar fatura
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
          error: 'Fatura com número no provedor "' + numProvedorParam + '" não foi localizada.',
        })
      }

      const invoiceNumProvedor = invoice.getString('numero_provedor') || numProvedorParam
      const isServico =
        invoice.getString('tipo') === 'servico' || invoiceNumProvedor.indexOf('NFS') >= 0

      // NFS-e de São Paulo não adota CC-e
      if (isServico) {
        return e.json(400, {
          ok: false,
          error:
            'A Prefeitura de São Paulo não adota Carta de Correção (CC-e) para NFS-e. Para corrigir erros em serviços de SP, é necessário cancelar e emitir nova nota.',
        })
      }

      // 2. Configurações fiscais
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

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não está configurado em Configurações > Fiscal.',
        })
      }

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
          const c1 = authStr.charCodeAt(i++)
          const c2 = authStr.charCodeAt(i++)
          const c3 = authStr.charCodeAt(i++)
          const e1 = c1 >> 2
          const e2 = ((c1 & 3) << 4) | (c2 >> 4)
          const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
          const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
          basicCredentials +=
            chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
        }
      }
      const authHeader = 'Basic ' + basicCredentials

      // Endpoint Focus: POST /v2/nfe/{ref}/carta_correcao com { correcao: "texto" }
      const endpoint = '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/carta_correcao'
      const ccePayload = { correcao: correcao }

      console.log(
        '[route_fiscal_operations] Enviando CC-e:',
        baseUrl + endpoint,
        'Texto:',
        correcao,
      )
      let resFocus = null
      try {
        resFocus = $http.send({
          url: baseUrl + endpoint,
          method: 'POST',
          body: JSON.stringify(ccePayload),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (CC-e NFe)',
          },
          timeout: 30,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          error: 'Falha de rede ao conectar com a Focus NFe para CC-e: ' + String(netErr),
        })
      }

      let respData = null
      try {
        respData = JSON.parse(resFocus.raw)
      } catch (_) {
        respData = resFocus.json || {}
      }

      const statusCode = resFocus.statusCode
      console.log(
        '[route_fiscal_operations] CC-e response HTTP:',
        statusCode,
        'Raw:',
        String(resFocus.raw).substring(0, 400),
      )

      const isSuccess = statusCode === 200 || statusCode === 201 || statusCode === 202
      if (!isSuccess) {
        let erroMsg =
          respData?.mensagem_sefaz ||
          respData?.mensagem ||
          respData?.error ||
          'Erro no envio da Carta de Correção'
        if (respData?.erros && Array.isArray(respData.erros)) {
          erroMsg +=
            ' — ' +
            respData.erros
              .map((er) => (typeof er === 'string' ? er : er.mensagem || JSON.stringify(er)))
              .join('; ')
        }
        return e.json(400, {
          ok: false,
          error:
            'Focus NFe/SEFAZ recusou a Carta de Correção (HTTP ' + statusCode + '): ' + erroMsg,
          detalhes: respData,
        })
      }

      // Gravar histórico
      let existingHistory = []
      try {
        const rawHistory = invoice.getString('historico_status')
        if (rawHistory) existingHistory = JSON.parse(rawHistory)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      const userNome = e.auth
        ? e.auth.getString('name') || e.auth.getString('email')
        : 'Operador Fiscal'
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: userNome,
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: invoice.getString('status') || 'Emitida',
        motivo: `Carta de Correção (CC-e) registrada na SEFAZ via Focus NFe (${ambiente}): "${correcao}". Status: ${respData?.status || 'registrado'}.`,
      })

      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      invoice.set(
        'observacoes',
        (invoice.getString('observacoes') || '') +
          ` | CC-e emitida em ${new Date().toISOString()}: ${correcao}`,
      )
      $app.save(invoice)

      return e.json(200, {
        ok: true,
        message: 'Carta de Correção (CC-e) transmitida e registrada com sucesso na SEFAZ!',
        fatura_id: invoice.id,
        numero_fatura: invoice.getString('numero'),
        status_provedor: respData?.status || 'autorizado',
        detalhes: respData,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao emitir Carta de Correção: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// GET /backend/v1/fiscal/nfe/{numero_provedor}/xml — Download do XML oficial da nota
routerAdd('GET', '/backend/v1/fiscal/nfe/{numero_provedor}/xml', (e) => {
  try {
    const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
    if (!numProvedorParam) {
      return e.string(400, 'Identificador da nota no provedor é obrigatório.')
    }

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
    const isServico = invoice
      ? invoice.getString('tipo') === 'servico' || invoiceNumProvedor.indexOf('NFS') >= 0
      : false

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

    if (!token) {
      return e.string(400, 'Token da Focus NFe não configurado.')
    }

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
        const c1 = authStr.charCodeAt(i++)
        const c2 = authStr.charCodeAt(i++)
        const c3 = authStr.charCodeAt(i++)
        const e1 = c1 >> 2
        const e2 = ((c1 & 3) << 4) | (c2 >> 4)
        const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
        const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
        basicCredentials +=
          chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
      }
    }
    const authHeader = 'Basic ' + basicCredentials

    // Endpoints Focus para XML:
    // NF-e: /v2/nfe/{ref}.xml ou /v2/nfe/{ref}/xml
    // NFS-e: /v2/nfse/{ref}.xml ou /v2/nfse/{ref}/xml
    const xmlCandidates = isServico
      ? [
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '.xml',
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '/xml',
        ]
      : [
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '.xml',
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/xml',
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
        ]

    for (let k = 0; k < xmlCandidates.length; k++) {
      const endpoint = xmlCandidates[k]
      try {
        const resFocus = $http.send({
          url: baseUrl + endpoint,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/xml, text/xml, application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (XML NFe)',
          },
          timeout: 20,
        })

        if (resFocus.statusCode === 200 && resFocus.raw) {
          const rawContent = String(resFocus.raw)
          if (rawContent.indexOf('<') >= 0 && rawContent.indexOf('xml') >= 0) {
            e.response
              .header()
              .set('Content-Disposition', 'attachment; filename="' + invoiceNumProvedor + '.xml"')
            return e.blob(200, 'application/xml', resFocus.raw)
          }
          // Se veio JSON com caminho_xml
          try {
            const j = JSON.parse(rawContent)
            if (j.caminho_xml_nota_fiscal || j.caminho_xml) {
              const xmlUrl = baseUrl + (j.caminho_xml_nota_fiscal || j.caminho_xml)
              return e.redirect(302, xmlUrl)
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    return e.html(
      404,
      '<html><body style="font-family:sans-serif;padding:30px;text-align:center;">' +
        '<h3 style="color:#b91c1c;">XML Não Disponível</h3>' +
        '<p>O XML da nota fiscal "' +
        invoiceNumProvedor +
        '" ainda não foi gerado ou a nota não está autorizada na SEFAZ.</p>' +
        '</body></html>',
    )
  } catch (err) {
    return e.string(500, 'Erro ao obter XML da nota: ' + String(err))
  }
})
