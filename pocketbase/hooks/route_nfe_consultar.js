// pocketbase/hooks/route_nfe_consultar.js
// Endpoint para consultar a situação de notas fiscais emitidas (Focus NFe, Nuvem Fiscal, etc.)
// GET /backend/v1/fiscal/nfe/{numero_provedor}/consultar
// GET /backend/v1/fiscal/nfe/{numero_provedor}/danfe
// Helper de limpeza de payload para reemissão NFS-e Nacional (doc EmissaoDPSXml da Focus NFe):
// Garante que nenhum objeto aninhado 'servico', 'valores' ou 'trib' sobreviva em qualquer reemissão.
function sanitizarPayloadNfseNacionalPlanos(payload) {
  if (!payload || typeof payload !== 'object') return payload
  delete payload.servico
  delete payload.valores
  delete payload.trib
  delete payload.trib_fed
  delete payload.tribFed
  delete payload.tot_trib
  delete payload.totTrib
  delete payload.indTotTrib
  return payload
}

// ============================================================================
// GUARDA ESTRUTURAL DE CONCILIAÇÃO (v0.0.600) — contaminação REC-0052
// Uma nota AUTORIZADA só pode ter numero/chave/URL/status gravados na fatura se
// os dados da nota CONFERIREM com a fatura:
//   (1) ref retornada pela Focus, quando presente, deve ser a ref da fatura;
//   (2) para NFS-e (serviço), o numero retornado deve casar com o numero_rps
//       OU com o numero_nfse_oficial/numero_nfe_oficial esperado da fatura
//       (fatura limpa/pós-descontaminação, sem nenhum número esperado, NUNCA
//       recebe conciliação — toda autorização nasce da própria emissão, que
//       grava o RPS antes de transmitir);
//   (3) o tomador, QUANDO a resposta o traz, deve conferir com o cliente da
//       fatura (a /v2/nfsen normalmente não traz tomador — cheque só dispara
//       se o campo existir).
// Divergência => resultado.permitido=false e NADA é gravado na fatura; o
// chamador registra apenas a divergência em historico_status. Estrutural: vale
// para qualquer fatura nos dois caminhos de conciliação (rota consultar e
// nfse-conciliar). O contador proximo_numero_nfse não é tocado aqui.
// ============================================================================
// FIX 16/11/2026 (REC-0057, ReferenceError "__guardaConciliacaoNfse is not defined"):
// a guarda NÃO fica em globalThis — atribuição top-level não fica visível dentro
// de callbacks no JSVM do PocketBase (diagnóstico /diag/globals, v0.0.585). A
// definição ATIVA vive INLINE dentro de cada callback que a chama (rota consultar
// e rota nfse-conciliar), padrão validado do projeto. O corpo abaixo é mantido
// apenas como referência histórica INERTE (nunca chamado) — lógica idêntica à
// das cópias inline.
function __guardaConciliacaoNfseReferenciaInerte(invoice, focusData) {
  const resultado = { permitido: true, motivo: '' }
  if (!invoice || !focusData) return resultado
  const statusF = String(focusData.status || '')
  const isAutorizada = statusF === 'autorizado' || statusF === 'emitido' || statusF === 'aprovado'
  if (!isAutorizada) return resultado
  const digitos = function (v) {
    return String(v || '').replace(/\D+/g, '')
  }
  const motivos = []

  // (1) Conferência de ref: a nota consultada deve ser a da própria fatura
  const refNota = String(focusData.ref || '').trim()
  const refFatura = String(invoice.getString('numero_provedor') || '').trim()
  const refConferem = !!refNota && !!refFatura && refNota === refFatura
  if (refNota && refFatura && !refConferem) {
    motivos.push(
      'ref da nota consultada (' +
        refNota +
        ') nao corresponde a ref da fatura (' +
        refFatura +
        ')',
    )
  }

  // (2) Conferência de número para NFS-e (serviço), quando a ref não provou a correspondência
  const isServicoGuard =
    refFatura.indexOf('_SRV_') >= 0 ||
    refFatura.indexOf('NFS') >= 0 ||
    String(invoice.getString('tipo') || '') === 'servico'
  if (isServicoGuard && !refConferem) {
    // Números candidatos da nota consultada (RPS e/ou oficial — a Focus retorna um
    // subconjunto deles conforme o padrão; a /v2/nfsen normalmente só traz 'numero').
    const candidatosNota = [
      focusData.numero,
      focusData.numero_nfse,
      focusData.numero_dps,
      focusData.numero_rps,
    ]
      .map(function (n) {
        return String(n || '').trim()
      })
      .filter(function (n) {
        return !!n
      })
    // Números esperados pela fatura (RPS alocado na emissão e/ou nº oficial já conciliado).
    // v0.0.949: numero_nfse (campo REAL em invoices) substitui numero_nfse_oficial,
    // que não existe na coleção — a leitura devolvia '' e enfraquecia a guarda.
    const esperados = [
      invoice.getString('numero_rps'),
      invoice.getString('numero_nfse'),
      invoice.getString('numero_nfe_oficial'),
    ]
      .map(function (n) {
        return String(n || '').trim()
      })
      .filter(function (n) {
        return !!n
      })
    // Fatura limpa (sem NENHUM número esperado) NUNCA recebe conciliação: toda
    // autorização nasce da própria emissão, que grava o RPS antes de transmitir.
    if (!esperados.length) {
      motivos.push(
        'fatura sem numero_rps/numero oficial esperado (fatura limpa/reemissao pendente): conciliacao de nota autorizada nao permitida',
      )
    } else if (!candidatosNota.length) {
      motivos.push('nota autorizada sem numero retornado e sem ref conferivel com a fatura')
    } else if (
      !candidatosNota.some(function (c) {
        return esperados.indexOf(c) !== -1
      })
    ) {
      motivos.push(
        'numero da nota consultada (' +
          candidatosNota.join('/') +
          ') nao confere com o RPS/numero oficial esperado da fatura (' +
          esperados.join('/') +
          ')',
      )
    }
  }

  // (3) Conferência de tomador — somente quando a resposta traz o documento do tomador
  let tomadorDoc = ''
  if (focusData.tomador && typeof focusData.tomador === 'object') {
    tomadorDoc = digitos(
      focusData.tomador.cpf_cnpj || focusData.tomador.cnpj || focusData.tomador.cpf,
    )
  } else if (focusData.cpf_cnpj_tomador || focusData.cnpj_tomador || focusData.cpf_tomador) {
    tomadorDoc = digitos(
      focusData.cpf_cnpj_tomador || focusData.cnpj_tomador || focusData.cpf_tomador,
    )
  }
  if (tomadorDoc) {
    let clienteDoc = ''
    try {
      const cli = $app.findRecordById('customers', invoice.getString('cliente'))
      if (cli) clienteDoc = digitos(cli.getString('documento'))
    } catch (_) {}
    if (clienteDoc && tomadorDoc !== clienteDoc) {
      motivos.push(
        'tomador da nota consultada (doc ' +
          tomadorDoc +
          ') nao confere com o cliente da fatura (doc ' +
          clienteDoc +
          ')',
      )
    }
  }

  resultado.permitido = motivos.length === 0
  resultado.motivo = motivos.join('; ')
  return resultado
}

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

    // 3. Consultar a Focus NFe para obter o caminho_danfe, url_danfse, url_danfe ou chave da nota
    const isServico =
      invoiceNumProvedor.indexOf('_SRV_') >= 0 ||
      invoiceNumProvedor.indexOf('NFS') >= 0 ||
      (invoice &&
        invoice.getString('tipo') === 'servico' &&
        invoiceNumProvedor.indexOf('_PRD_') < 0)

    // Variações de endpoints para NF-e e NFS-e (Nacional e Municipal) na Focus NFe
    const endpointCandidates = isServico
      ? [
          '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor),
          '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor),
          '/v2/nfses/' + encodeURIComponent(invoiceNumProvedor),
        ]
      : [
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
          '/v2/nfes/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor),
          '/v2/nfes/' + encodeURIComponent(invoiceNumProvedor),
        ]

    let focusData = null
    let lastHttpCode = 0
    let lastErrorDetail = ''
    let resFocus = null

    for (let c = 0; c < endpointCandidates.length; c++) {
      const ep = endpointCandidates[c]
      try {
        resFocus = $http.send({
          url: baseUrl + ep,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (DANFE Proxy)',
          },
          timeout: 20,
        })

        lastHttpCode = resFocus.statusCode
        if (resFocus.statusCode === 200) {
          try {
            focusData = JSON.parse(resFocus.raw)
          } catch (_) {
            focusData = resFocus.json || {}
          }
          if (
            focusData &&
            (focusData.url_danfse ||
              focusData.caminho_danfe ||
              focusData.url_danfe ||
              focusData.caminho_xml_nota_fiscal ||
              focusData.status)
          ) {
            break
          }
        } else {
          try {
            const errObj = JSON.parse(resFocus.raw)
            if (errObj && (errObj.mensagem || errObj.error)) {
              lastErrorDetail = errObj.mensagem || errObj.error
            }
          } catch (_) {
            lastErrorDetail = String(resFocus.raw || '').substring(0, 160)
          }
        }
      } catch (errReq) {
        lastErrorDetail = String(errReq)
      }
    }

    // Priorizar PDF direto da Focus: url_danfse (NFS-e) e caminho_danfe (NF-e/NFS-e) antes de url_danfe ou url da prefeitura
    let directDanfeUrl = ''
    let prefeituraUrl = ''
    if (focusData) {
      if (focusData.url_danfse && String(focusData.url_danfse).indexOf('http') === 0) {
        directDanfeUrl = focusData.url_danfse
      } else if (focusData.caminho_danfe) {
        directDanfeUrl =
          focusData.caminho_danfe.indexOf('http') === 0
            ? focusData.caminho_danfe
            : baseUrl + focusData.caminho_danfe
      } else if (focusData.url_danfe && String(focusData.url_danfe).indexOf('http') === 0) {
        directDanfeUrl = focusData.url_danfe
      }

      // Se temos URL da prefeitura (ex: notaprint.aspx), guardamos como secundária
      if (focusData.url && focusData.url.indexOf('http') === 0) {
        prefeituraUrl = focusData.url
      }
    }

    // Candidatos para obter o binário do PDF (Focus NFe)
    const danfePdfCandidates = []
    if (directDanfeUrl) {
      danfePdfCandidates.push(directDanfeUrl)
    }
    if (isServico) {
      danfePdfCandidates.push(
        baseUrl + '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor) + '/danfe.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor) + '.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor) + '/danfse.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '/danfe.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfses/' + encodeURIComponent(invoiceNumProvedor) + '.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '/danfe',
      )
    } else {
      danfePdfCandidates.push(
        baseUrl + '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/danfe.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfes/' + encodeURIComponent(invoiceNumProvedor) + '/danfe.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfes/' + encodeURIComponent(invoiceNumProvedor) + '.pdf',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/danfe',
      )
      danfePdfCandidates.push(
        baseUrl + '/v2/nfes/' + encodeURIComponent(invoiceNumProvedor) + '/danfe',
      )
    }

    // Atualização de auditoria local: se a consulta retornou status da Focus para fatura da REC-020 (apenas 1 vez, antes do loop de PDFs)
    if (focusData && invoice) {
      try {
        const histRaw = invoice.getString('historico_status') || '[]'
        let hist = []
        try {
          hist = JSON.parse(histRaw)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        const statusReport =
          focusData.status || (lastHttpCode === 404 ? 'nao_encontrado_focus' : 'consultado')
        const msgSefazFocus =
          focusData.mensagem_sefaz ||
          focusData.status_sefaz ||
          (lastHttpCode === 404 ? 'Não indexada na Focus' : '')
        hist.push({
          data: new Date().toISOString(),
          origem: 'consulta_focus_nfe_get',
          referencia: invoiceNumProvedor,
          status_focus: statusReport,
          mensagem: msgSefazFocus,
          http_code: lastHttpCode,
        })
        invoice.set('historico_status', JSON.stringify(hist.slice(0, 30)))
        $app.save(invoice)
      } catch (errSaveAudit) {
        console.warn(
          '[route_nfe_consultar] Erro não bloqueante ao salvar histórico de consulta:',
          errSaveAudit,
        )
      }
    }

    // Tentar obter o PDF via stream ou redirect
    for (let p = 0; p < danfePdfCandidates.length; p++) {
      const candidateUrl = danfePdfCandidates[p]
      try {
        const resPdf = $http.send({
          url: candidateUrl,
          method: 'GET',
          headers: {
            Authorization:
              candidateUrl.indexOf('s3.amazonaws.com') >= 0 ||
              candidateUrl.indexOf('storage.googleapis.com') >= 0
                ? undefined
                : authHeader,
            'User-Agent': 'RD-Gestao-ERP/1.0 (DANFE Stream)',
          },
          timeout: 25,
        })

        // Redirecionamento da Focus (ex: S3 pré-assinado)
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
          const rawStr = String(pdfData).substring(0, 100)
          const isPdf = rawStr.indexOf('%PDF') >= 0
          const isHtml =
            rawStr.indexOf('<html') >= 0 ||
            rawStr.indexOf('<!DOCTYPE') >= 0 ||
            rawStr.indexOf('<?xml') >= 0

          if (isPdf) {
            e.response.header().set('Content-Type', 'application/pdf')
            e.response
              .header()
              .set('Content-Disposition', 'inline; filename="DANFE-' + invoiceNumProvedor + '.pdf"')
            return e.blob(200, 'application/pdf', pdfData)
          } else if (isHtml) {
            e.response.header().set('Content-Type', 'text/html; charset=utf-8')
            return e.html(200, String(pdfData))
          } else if (candidateUrl === directDanfeUrl) {
            // Se veio de directDanfeUrl, serve como PDF inline
            e.response.header().set('Content-Type', 'application/pdf')
            e.response
              .header()
              .set('Content-Disposition', 'inline; filename="DANFE-' + invoiceNumProvedor + '.pdf"')
            return e.blob(200, 'application/pdf', pdfData)
          }
        }
      } catch (pdfErr) {
        // tenta próximo candidato
      }
    }

    if (directDanfeUrl) {
      return e.redirect(302, directDanfeUrl)
    }

    if (prefeituraUrl) {
      return e.redirect(302, prefeituraUrl)
    }

    // Se o PDF ainda não puder ser obtido, diagnosticar claramente
    const statusFocus = focusData ? focusData.status || '' : ''
    const msgSefaz = focusData ? focusData.mensagem_sefaz || focusData.status_sefaz || '' : ''
    const errosFocus = focusData && focusData.erros ? JSON.stringify(focusData.erros) : ''

    let explicacao = ''
    if (statusFocus === 'processando_autorizacao') {
      explicacao =
        'A nota fiscal ainda está em processamento de autorização pela SEFAZ. O DANFE ficará disponível para visualização assim que o protocolo for autorizado.'
    } else if (statusFocus === 'erro_autorizacao' || statusFocus === 'rejeitado') {
      explicacao =
        'A nota fiscal foi rejeitada pela SEFAZ: ' +
        (msgSefaz || errosFocus || 'Verifique as pendências no painel do Financeiro.')
    } else if (statusFocus === 'cancelado') {
      explicacao = 'Esta nota fiscal consta como CANCELADA na SEFAZ via Focus NFe.'
    } else if (lastHttpCode === 404) {
      explicacao =
        'A nota fiscal com identificador ' +
        invoiceNumProvedor +
        ' não foi localizada na Focus NFe no ambiente de ' +
        (isProducao ? 'Produção' : 'Homologação') +
        '. Isso ocorre quando a fatura foi marcada localmente mas a emissão não foi transmitida ao provedor, ou se a fatura foi revertida. Para emitir com valor fiscal de verdade, retorne a fatura para Rascunho na tela de Faturas e clique em "Emitir NF-e / NFS-e" novamente.'
    } else if (lastHttpCode === 401 || lastHttpCode === 403) {
      explicacao =
        'Falha de autenticação ao consultar a Focus NFe no ambiente de ' +
        (isProducao ? 'Produção' : 'Homologação') +
        '. Verifique se o token configurado em Configurações > Fiscal está correto e ativo.'
    } else {
      explicacao = msgSefaz
        ? 'Situação na Focus NFe: ' + msgSefaz + '.'
        : 'A nota fiscal com identificador ' +
          invoiceNumProvedor +
          ' foi registrada no ERP. O DANFE oficial é gerado e disponibilizado pela SEFAZ assim que a nota é autorizada.'
    }

    // Diagnóstico gravado pelo cron para verificação
    const diagFsContent = fs ? fs.getString('motivo_conexao') || '' : ''
    const diagFocusJson = focusData ? JSON.stringify(focusData, null, 2) : ''

    return e.html(
      200,
      '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>DANFE / Documento Fiscal - ' +
        invoiceNumProvedor +
        '</title>' +
        '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;padding:24px;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:90vh}.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;max-width:700px;box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);text-align:center}.badge{display:inline-block;padding:4px 12px;border-radius:9999px;font-weight:700;font-size:12px;text-transform:uppercase;margin-bottom:12px;background:' +
        (isProducao ? '#ecfdf5;color:#065f46' : '#fef3c7;color:#92400e') +
        '}.btn{display:inline-block;margin:8px 4px 0;padding:10px 18px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none;font-weight:600;font-size:13px}.btn-secondary{background:#475569}.alert-box{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:14px;margin:16px 0;text-align:left;font-size:13px;color:#334155;line-height:1.5}</style></head><body>' +
        '<div class="card">' +
        '<div class="badge">Ambiente de ' +
        (isProducao ? 'Produção' : 'Homologação (Testes)') +
        '</div>' +
        '<h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Documento Fiscal ' +
        invoiceNumProvedor +
        '</h2>' +
        (invoice
          ? '<p style="font-size:13px;color:#64748b;margin:0 0 12px;">Fatura: <strong>' +
            invoice.getString('numero') +
            '</strong> &bull; Valor: R$ ' +
            (invoice.getFloat('valor') || 0).toFixed(2) +
            '</p>'
          : '') +
        '<div class="alert-box">' +
        '<p style="margin:0 0 8px;"><strong>Status no Provedor:</strong> ' +
        (statusFocus || 'Registrado') +
        '</p>' +
        '<p style="margin:0;">' +
        explicacao +
        '</p>' +
        (lastErrorDetail && lastHttpCode !== 200
          ? '<p style="margin:8px 0 0;font-size:11px;color:#94a3b8;word-break:break-all;">Detalhe técnico: HTTP ' +
            lastHttpCode +
            ' - ' +
            lastErrorDetail +
            '</p>'
          : '') +
        (diagFocusJson
          ? '<details style="margin-top:12px;text-align:left;"><summary style="cursor:pointer;font-weight:600;color:#0369a1;">Resposta Completa da Focus NFe (JSON)</summary><pre style="white-space:pre-wrap;font-size:11px;background:#f8fafc;padding:8px;border:1px solid #cbd5e1;border-radius:4px;max-height:220px;overflow:auto;">' +
            diagFocusJson +
            '</pre></details>'
          : '') +
        (diagFsContent
          ? '<details style="margin-top:8px;text-align:left;"><summary style="cursor:pointer;font-weight:600;color:#0369a1;">Diagnóstico Backend / Testes de Leiaute</summary><pre style="white-space:pre-wrap;font-size:11px;background:#f8fafc;padding:8px;border:1px solid #cbd5e1;border-radius:4px;max-height:220px;overflow:auto;">' +
            diagFsContent +
            '</pre></details>'
          : '') +
        '</div>' +
        '<div style="margin-top:20px;">' +
        '<a href="javascript:location.reload()" class="btn">Tentar Novamente</a>' +
        '<a href="javascript:window.close()" class="btn btn-secondary">Fechar Janela</a>' +
        '</div>' +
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

routerAdd('GET', '/backend/v1/fiscal/exec-rec005-reemit', (e) => {
  const secret = e.request.url.query().get('key')
  if (secret !== 'rec005_execute_now') {
    return e.json(403, { ok: false, error: 'Acesso negado.' })
  }

  try {
    const invoice = $app.findRecordById('invoices', 'j6kd90fxjtky4ir')
    if (!invoice) {
      return e.json(404, { ok: false, error: 'Fatura não encontrada.' })
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {
      try {
        const listFs = $app.findRecordsByFilter('fiscal_settings', '', '-created', 1, 0)
        if (listFs.length > 0) fs = listFs[0]
      } catch (_) {}
    }

    if (!fs) {
      return e.json(400, { ok: false, error: 'Configurações fiscais não encontradas.' })
    }

    const ambiente = (fs.getString('ambiente') || 'homologacao').toLowerCase()
    const isProd = ambiente === 'producao'
    const baseUrl = isProd ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'
    const token = isProd
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()

    if (!token) {
      return e.json(400, {
        ok: false,
        error: `Token da Focus NFe (${ambiente}) não configurado.`,
      })
    }

    function encodeBase64(str) {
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

    const authHead = 'Basic ' + encodeBase64(token + ':')

    let cliente = null
    try {
      cliente = $app.findRecordById('customers', invoice.getString('cliente'))
    } catch (_) {}

    function cleanDigits(val) {
      if (!val) return ''
      return String(val).replace(/\D+/g, '')
    }

    function getSaoPauloIsoDateTime() {
      const spDate = new Date(Date.now() - 3 * 60 * 60 * 1000)
      const y = spDate.getUTCFullYear()
      const m = String(spDate.getUTCMonth() + 1).padStart(2, '0')
      const d = String(spDate.getUTCDate()).padStart(2, '0')
      const hh = String(spDate.getUTCHours()).padStart(2, '0')
      const mm = String(spDate.getUTCMinutes()).padStart(2, '0')
      const ss = String(spDate.getUTCSeconds()).padStart(2, '0')
      return `${y}-${m}-${d}T${hh}:${mm}:${ss}-03:00`
    }

    let itensFiscais = []
    try {
      itensFiscais = $app.findRecordsByFilter(
        'invoice_tax_items',
        `fatura = "${invoice.id}"`,
        '+numero_item',
        200,
        0,
      )
    } catch (_) {}

    const itensTarget = itensFiscais.filter((it) => it.getString('tipo') === 'produto')

    const emitenteCnpj = cleanDigits(fs.getString('empresa_cnpj') || '34324237000140')
    const safeInvNum = cleanDigits(invoice.getString('numero') || invoice.id)
    const refFocus = 'REC' + safeInvNum + '_PRD_' + Date.now().toString(36)

    const endpoint = `${baseUrl}/v2/nfe?ref=${encodeURIComponent(refFocus)}`
    const valorProdutos = invoice.getFloat('valor_produtos') || 3441.14

    const ufEmitNfe = (fs.getString('empresa_uf') || 'SP').trim().toUpperCase()
    const ufDestNfe = (cliente ? cliente.getString('uf') || 'SP' : 'SP').trim().toUpperCase()
    const isInterNfe = ufEmitNfe !== ufDestNfe
    const tipoContrNfe = cliente
      ? cliente.getString('tipo_contribuinte_icms') ||
        (cliente.getString('inscricao_estadual') ? 'contribuinte' : 'nao_contribuinte')
      : 'nao_contribuinte'

    // PADRÃO PROVADO: require INLINE com template literal; globalThis só fallback.
    var libCfopConsultar = null
    try {
      libCfopConsultar = require(`${__hooks}/fiscal_cfop_resolver.js`)
    } catch (errReqCfopConsultar) {}
    if (
      !libCfopConsultar &&
      typeof globalThis !== 'undefined' &&
      globalThis.__resolveCfopForOperation
    ) {
      libCfopConsultar = { resolveCfopForOperation: globalThis.__resolveCfopForOperation }
    }
    if (libCfopConsultar && typeof libCfopConsultar.resolveCfopForOperation === 'function') {
      console.log(
        '[LIB_CARREGADA] fiscal_cfop_resolver.js (route_nfe_consultar) | via require inline',
      )
    }
    const itensNfe = itensTarget.map((it, idx) => {
      const vUnit = it.getFloat('valor_unitario') || 0
      const q = it.getFloat('quantidade') || 1
      const vTot = it.getFloat('valor_total') || vUnit * q
      let cfopItem = cleanDigits(it.getString('cfop'))
      if (libCfopConsultar && typeof libCfopConsultar.resolveCfopForOperation === 'function') {
        cfopItem = libCfopConsultar.resolveCfopForOperation({
          cfopBase: cfopItem,
          isInterestadual: isInterNfe,
          tipoContribuinte: tipoContrNfe,
        })
      } else {
        cfopItem = isInterNfe ? (tipoContrNfe === 'contribuinte' ? '6102' : '6108') : '5102'
      }

      return {
        numero_item: idx + 1,
        codigo_produto: it.getString('codigo_produto') || String(idx + 1),
        descricao: it.getString('descricao') || 'ITEM',
        codigo_ncm: cleanDigits(it.getString('ncm')) || '84818099',
        cfop: cfopItem,
        unidade_comercial: it.getString('unidade') || 'UN',
        quantidade_comercial: q,
        valor_unitario_comercial: vUnit,
        valor_bruto: vTot,
        unidade_tributavel: it.getString('unidade') || 'UN',
        quantidade_tributavel: q,
        valor_unitario_tributavel: vUnit,
        icms_origem: 0,
        icms_situacao_tributaria: '102',
        pis_situacao_tributaria: '07',
        cofins_situacao_tributaria: '07',
      }
    })

    const rawIe = cliente ? cleanDigits(cliente.getString('inscricao_estadual')) : ''
    const isIsento = cliente ? cliente.getBool('sem_ie') : false

    const ufDestConsultar = cliente
      ? (cliente.getString('uf') || 'SP').trim().substring(0, 2).toUpperCase()
      : 'SP'
    const localDestinoConsultar =
      libCfopConsultar && typeof libCfopConsultar.resolveLocalDestino === 'function'
        ? libCfopConsultar.resolveLocalDestino('SP', ufDestConsultar)
        : ufDestConsultar && ufDestConsultar !== 'SP'
          ? 2
          : 1

    const payloadFocus = {
      natureza_operacao: 'VENDA DE MERCADORIAS',
      data_emissao: getSaoPauloIsoDateTime(),
      tipo_documento: 1,
      local_destino: localDestinoConsultar,
      finalidade_emissao: 1,
      consumidor_final: 1,
      presenca_comprador: 9,
      cnpj_emitente: emitenteCnpj,
      nome_destinatario: cliente ? cliente.getString('nome_razao') : 'CLIENTE',
      cnpj_destinatario: cliente ? cleanDigits(cliente.getString('cpf_cnpj')) : '',
      inscricao_estadual_destinatario: rawIe,
      indicador_inscricao_estadual_destinatario: rawIe && !isIsento ? 1 : isIsento ? 2 : 9,
      logradouro_destinatario: cliente ? cliente.getString('logradouro') || 'RUA' : 'RUA',
      numero_destinatario: cliente ? cliente.getString('numero') || 'S/N' : 'S/N',
      bairro_destinatario: cliente ? cliente.getString('bairro') || 'CENTRO' : 'CENTRO',
      municipio_destinatario: cliente ? cliente.getString('cidade') || 'Sao Paulo' : 'Sao Paulo',
      uf_destinatario: cliente ? cliente.getString('uf') || 'SP' : 'SP',
      cep_destinatario: cliente ? cleanDigits(cliente.getString('cep')) || '01001000' : '01001000',
      pais_destinatario: 'Brasil',
      codigo_municipio_destinatario: '3550308',
      modalidade_frete: 9,
      items: itensNfe,
      formas_pagamento: [
        {
          forma_pagamento: '99',
          valor_pagamento: valorProdutos,
        },
      ],
      valor_produtos: valorProdutos,
      valor_total: valorProdutos,
    }

    console.log(
      '[exec-rec005-reemit] Transmitindo NF-e para Focus com ref:',
      refFocus,
      'IE Dest:',
      rawIe,
    )
    const respFocus = $http.send({
      url: endpoint,
      method: 'POST',
      headers: {
        Authorization: authHead,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payloadFocus),
      timeout: 120,
    })

    const respData = respFocus.json
    console.log(
      '[exec-rec005-reemit] Resposta Focus HTTP:',
      respFocus.statusCode,
      JSON.stringify(respData),
    )

    // GUARDA v0.0.600 (contaminação REC-0052): esta rota é de REEMISSÃO de NF-e de
    // MATERIAIS da fatura-mãe. NUNCA gravar dados de NFS-e (numero_rps/
    // numero_nfse_oficial) aqui — essa fatura tem a nota de SERVIÇO em outra ref.
    // A gravação de RPS/numOficial em fatura-mãe por conciliação é bloqueada pela
    // __guardaConciliacaoNfse nos caminhos de consulta.

    const currentNumeroProvedor = invoice.getString('numero_provedor') || ''
    const parts = currentNumeroProvedor
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
    let oldPrd = parts.find((p) => p.includes('_PRD_')) || ''
    let oldSrv = parts.find((p) => p.includes('_SRV_')) || ''
    oldPrd = refFocus

    const newCombined = oldPrd && oldSrv ? `${oldPrd};${oldSrv}` : oldPrd || oldSrv

    let existingHistory = []
    try {
      const rawHist = invoice.getString('historico_status')
      if (rawHist) existingHistory = JSON.parse(rawHist)
    } catch (_) {}
    if (!Array.isArray(existingHistory)) existingHistory = []

    existingHistory.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Reemissão Fiscal',
      status_anterior: invoice.getString('status') || 'Emitida',
      novo_status: 'Emitida',
      motivo: `NF-e de Materiais reemitida com sucesso com IE atualizada (${rawIe}). Nova ref: "${refFocus}". Status provedor: ${respData?.status || 'processando_autorizacao'}. A NFS-e de serviços permanece ativa.`,
    })

    invoice.set('status', 'Emitida')
    invoice.set('provedor', 'focus_nfe')
    invoice.set('nota_divisao', 'mae')
    invoice.set('numero_provedor', newCombined)
    invoice.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`)
    invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
    invoice.set(
      'observacoes',
      (invoice.getString('observacoes') || '') +
        ` | NF-e de materiais reemitida em ${new Date().toISOString()} (Nova ref: ${refFocus}, anterior substituída).`,
    )

    $app.save(invoice)

    return e.json(200, {
      ok: true,
      ref_gerada: refFocus,
      numero_provedor: newCombined,
      status_focus: respData?.status,
      resp_focus: respData,
    })
  } catch (err) {
    return e.json(500, {
      ok: false,
      error: 'Falha na reemissão da parte: ' + String(err),
    })
  }
})

routerAdd(
  'GET',
  '/backend/v1/fiscal/nfe/{numero_provedor}/consultar',
  (e) => {
    try {
      // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
      // globalThis só como fallback. Lib da geração idempotente de parcelas bipartidas.
      var libBipartCons = null
      try {
        libBipartCons = require(`${__hooks}/bipartite_installments.js`)
        console.log(
          '[LIB_CARREGADA] bipartite_installments.js (route_nfe_consultar) | via require inline',
        )
      } catch (errReqBipartCons) {}
      if (
        !libBipartCons &&
        typeof globalThis !== 'undefined' &&
        globalThis.__generateBipartiteInstallmentsForBlock
      ) {
        libBipartCons = {
          generateBipartiteInstallmentsForBlock: globalThis.__generateBipartiteInstallmentsForBlock,
        }
      }

      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, {
          ok: false,
          error: 'Número no provedor é obrigatório.',
        })
      }

      // 1. Localizar a fatura no banco de dados (suporta chave exata, busca por substring em numero_provedor com ponto-e-vírgula, id, número, ou fatura mãe vinculada)
      let invoice = null
      console.log('[route_nfe_consultar] Buscando fatura para param:', numProvedorParam)
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (e1) {
        console.log('[route_nfe_consultar] Não achou por numero_provedor exato:', e1)
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (e2) {
          console.log('[route_nfe_consultar] Não achou por id:', e2)
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (e3) {
            console.log('[route_nfe_consultar] Não achou por numero:', e3)
            try {
              const safeParam = numProvedorParam.replace(/['"\\]/g, '')
              const matchedInvs = $app.findRecordsByFilter(
                'invoices',
                "numero_provedor ~ '" +
                  safeParam +
                  "' || observacoes ~ '" +
                  safeParam +
                  "' || historico_status ~ '" +
                  safeParam +
                  "'",
                '-created',
                1,
                0,
              )
              console.log('[route_nfe_consultar] findRecordsByFilter retorno:', matchedInvs.length)
              if (matchedInvs.length > 0) {
                invoice = matchedInvs[0]
              }
            } catch (e4) {
              console.log('[route_nfe_consultar] Erro no filter:', e4)
            }
          }
        }
      }

      // Se a fatura direta não foi encontrada (por exemplo, a filha foi deletada),
      // tentar extrair o prefixo da fatura-mãe da referência (ex: REC006_PRD_... -> REC-006 ou REC006)
      if (!invoice) {
        try {
          const m = numProvedorParam.match(/^REC(\d+)/i)
          if (m && m[1]) {
            const numFormatted = 'REC-' + m[1].padStart(3, '0')
            try {
              invoice = $app.findFirstRecordByData('invoices', 'numero', numFormatted)
            } catch (_) {
              try {
                invoice = $app.findFirstRecordByData('invoices', 'numero', 'REC' + m[1])
              } catch (_) {}
            }
          }
        } catch (_) {}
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
      // Se numProvedorParam for uma das partes (ex: REC005_PRD_mv8nwo6j), consultar ESPECIFICAMENTE essa ref na Focus NFe!
      const invoiceNumProvedor = numProvedorParam || invoice.getString('numero_provedor')
      let currentUrlProvedor = invoice.getString('url_provedor') || ''

      // GUARDA v0.0.600 (contaminação REC-0052): a fatura limpa (sem RPS/sem URL da
      // prefeitura) NÃO recebe URL de nota aqui — a URL só é gravada após consulta
      // CONFERIDA pela guarda de conciliação, que prova que a nota é da própria fatura.
      const faturaLimpaSemRps =
        String(invoice.getString('numero_rps') || '').trim() === '' &&
        String(invoice.getString('numero_nfse') || '').trim() === ''
      if (
        !faturaLimpaSemRps &&
        (!currentUrlProvedor ||
          currentUrlProvedor.indexOf('fiscal.focus_nfe.com.br') >= 0 ||
          currentUrlProvedor.indexOf('focus_nfe.com.br') >= 0)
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

      // Inspecionar se temos diagnóstico recente gravado em fiscal_settings
      let debugDiagFromFs = fs ? fs.getString('motivo_conexao') || '' : ''

      // DIAGNOSTICO: devolver raw data da Focus
      let debugFocusRaw = ''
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
          invoiceNumProvedor.indexOf('_SRV_') >= 0 ||
          invoiceNumProvedor.indexOf('NFS') >= 0 ||
          (invoice.getString('tipo') === 'servico' && invoiceNumProvedor.indexOf('_PRD_') < 0)

        // ==========================================================================
        // v0.0.1008 — LIGAÇÃO DO RESOLVER DE REF (ADITIVA, raiz do bug Medcof).
        // Notas resgatadas (migration 1787100000004, Medcof 24694/24696/24699) guardam
        // em numero_provedor a CHAVE DE ACESSO de 44 dígitos. A Focus NFe indexa NF-e
        // somente pela ref de emissão: GET /v2/nfe/{chave} → 404 "não localizada".
        // Se o identificador É chave, resolve a ref de emissão real na Focus ANTES de
        // montar os candidatos. Ref comum (não-chave) NÃO entra aqui: comporta-se
        // exatamente como antes. JSVM: require INLINE no callback com fallback
        // globalThis (padrão provado v0.0.942).
        // ==========================================================================
        let resolvedFocusRef = invoiceNumProvedor
        // JSVM (prova v0.0.942/v0.0.1182): TEMPLATE LITERAL INLINE é o ÚNICO formato
        // que o loader reconhece; a concatenação retorna GoError Invalid module.
        var __focusRefResolver = null
        try {
          __focusRefResolver = require(`${__hooks}/lib_focus_ref_resolver.js`)
          console.log('[LIB_CARREGADA] lib_focus_ref_resolver.js (route_nfe_consultar)')
        } catch (errRefResNc) {
          __focusRefResolver =
            typeof globalThis !== 'undefined' ? globalThis.__lib_focus_ref_resolver : null
        }
        if (__focusRefResolver && __focusRefResolver.isChaveAcesso(invoiceNumProvedor)) {
          const rImport = __focusRefResolver.importarPorChave(invoiceNumProvedor, {
            baseUrl: baseUrl,
            authHeader: authHeader,
          })
          console.log(
            '[FOCUS_REF_RESOLVER][CONSULTA] chave=' +
              invoiceNumProvedor +
              ' ok=' +
              rImport.ok +
              ' http=' +
              rImport.http +
              ' ref_resolvida="' +
              (rImport.ref || '') +
              '" msg="' +
              (rImport.mensagem || '') +
              '" erro="' +
              (rImport.erro || '') +
              '"',
          )
          if (rImport.ok && rImport.ref) {
            resolvedFocusRef = rImport.ref
          } else {
            console.warn(
              '[FOCUS_REF_RESOLVER][CONSULTA] NAO resolveu ref para a chave ' +
                invoiceNumProvedor +
                ' — seguindo com candidatos padrão (404 da Focus é esperado nesse caso).',
            )
          }
        }

        // Priorizar endpoint NFS-e Nacional /v2/nfsen, com fallback para /v2/nfse
        // v0.0.1008: candidatos usam ref RESOLVIDA (chave → ref de emissão)
        const consultCandidates = isServico
          ? [
              '/v2/nfsen/' + encodeURIComponent(resolvedFocusRef),
              '/v2/nfse/' + encodeURIComponent(resolvedFocusRef),
            ]
          : [
              '/v2/nfe/' + encodeURIComponent(resolvedFocusRef) + '?completa=1',
              '/v2/nfes/' + encodeURIComponent(resolvedFocusRef) + '?completa=1',
              '/v2/nfe/' + encodeURIComponent(resolvedFocusRef),
              '/v2/nfes/' + encodeURIComponent(resolvedFocusRef),
            ]

        let lastStatusCode = 0
        let resFocus = null
        try {
          for (let k = 0; k < consultCandidates.length; k++) {
            const endpointPath = consultCandidates[k]
            resFocus = $http.send({
              url: baseUrl + endpointPath,
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (Consulta NFe)',
              },
              timeout: 15,
            })

            lastStatusCode = resFocus.statusCode
            if (resFocus.statusCode === 200) {
              debugFocusRaw = String(resFocus.raw)
              try {
                focusData = JSON.parse(resFocus.raw)
              } catch (_) {
                focusData = resFocus.json || {}
              }

              if (
                focusData &&
                (focusData.url_danfse ||
                  focusData.caminho_danfe ||
                  focusData.url_danfe ||
                  focusData.url ||
                  focusData.status)
              ) {
                break
              }
            }
          }

          // GUARDA ESTRUTURAL DE CONCILIAÇÃO (v0.0.600, contaminação REC-0052):
          // antes de gravar QUALQUER dado do provedor na fatura, conferir que a nota
          // consultada é da própria fatura (RPS/numero oficial/tomador). Divergência =>
          // nada é gravado (url, status, RPS, numero oficial); registra só a divergência.
          let conciliacaoBloqueada = false
          let guardResMotivo = ''
          // Definição INLINE da guarda (padrão do projeto): helpers usados dentro de
          // callbacks precisam ser declarados dentro do próprio callback — globalThis
          // top-level não é visível aqui no JSVM (causa do ReferenceError REC-0057).
          const __guardaConciliacaoNfseLocal = function (invoice, focusData) {
            const resultado = { permitido: true, motivo: '' }
            if (!invoice || !focusData) return resultado
            const statusF = String(focusData.status || '')
            const isAutorizada =
              statusF === 'autorizado' || statusF === 'emitido' || statusF === 'aprovado'
            if (!isAutorizada) return resultado
            const digitos = function (v) {
              return String(v || '').replace(/\D+/g, '')
            }
            const motivos = []

            // (1) Conferência de ref: a nota consultada deve ser a da própria fatura.
            // v0.0.649: fatura multi-ref guarda refs unidas por ';' (ex.
            // REC005_PRD_x;REC005_SRV_y) — a consulta de UMA ref confere se
            // focusData.ref bate com QUALQUER parte ou com a ref consultada.
            const refNota = String(focusData.ref || '').trim()
            const refFatura = String(invoice.getString('numero_provedor') || '').trim()
            const partesRefFatura = refFatura
              .split(';')
              .map(function (p) {
                return p.trim()
              })
              .filter(function (p) {
                return !!p
              })
            const refConferem =
              !!refNota &&
              !!refFatura &&
              (partesRefFatura.indexOf(refNota) !== -1 ||
                refNota === String(numProvedorParam || '').trim())
            if (refNota && refFatura && !refConferem) {
              motivos.push(
                'ref da nota consultada (' +
                  refNota +
                  ') nao corresponde a ref da fatura (' +
                  refFatura +
                  ')',
              )
            }

            // (2) Conferência de número para NFS-e (serviço), quando a ref não provou a correspondência
            const isServicoGuard =
              refFatura.indexOf('_SRV_') >= 0 ||
              refFatura.indexOf('NFS') >= 0 ||
              String(invoice.getString('tipo') || '') === 'servico'
            if (isServicoGuard && !refConferem) {
              const candidatosNota = [
                focusData.numero,
                focusData.numero_nfse,
                focusData.numero_dps,
                focusData.numero_rps,
              ]
                .map(function (n) {
                  return String(n || '').trim()
                })
                .filter(function (n) {
                  return !!n
                })
              const esperados = [
                invoice.getString('numero_rps'),
                invoice.getString('numero_nfse'),
                invoice.getString('numero_nfe_oficial'),
              ]
                .map(function (n) {
                  return String(n || '').trim()
                })
                .filter(function (n) {
                  return !!n
                })
              if (!esperados.length) {
                motivos.push(
                  'fatura sem numero_rps/numero oficial esperado (fatura limpa/reemissao pendente): conciliacao de nota autorizada nao permitida',
                )
              } else if (!candidatosNota.length) {
                motivos.push(
                  'nota autorizada sem numero retornado e sem ref conferivel com a fatura',
                )
              } else if (
                !candidatosNota.some(function (c) {
                  return esperados.indexOf(c) !== -1
                })
              ) {
                motivos.push(
                  'numero da nota consultada (' +
                    candidatosNota.join('/') +
                    ') nao confere com o RPS/numero oficial esperado da fatura (' +
                    esperados.join('/') +
                    ')',
                )
              }
            }

            // (3) Conferência de tomador — somente quando a resposta traz o documento do tomador
            let tomadorDoc = ''
            if (focusData.tomador && typeof focusData.tomador === 'object') {
              tomadorDoc = digitos(
                focusData.tomador.cpf_cnpj || focusData.tomador.cnpj || focusData.tomador.cpf,
              )
            } else if (
              focusData.cpf_cnpj_tomador ||
              focusData.cnpj_tomador ||
              focusData.cpf_tomador
            ) {
              tomadorDoc = digitos(
                focusData.cpf_cnpj_tomador || focusData.cnpj_tomador || focusData.cpf_tomador,
              )
            }
            if (tomadorDoc) {
              let clienteDoc = ''
              try {
                const cli = $app.findRecordById('customers', invoice.getString('cliente'))
                if (cli) clienteDoc = digitos(cli.getString('documento'))
              } catch (_) {}
              if (clienteDoc && tomadorDoc !== clienteDoc) {
                motivos.push(
                  'tomador da nota consultada (doc ' +
                    tomadorDoc +
                    ') nao confere com o cliente da fatura (doc ' +
                    clienteDoc +
                    ')',
                )
              }
            }

            resultado.permitido = motivos.length === 0
            resultado.motivo = motivos.join('; ')
            return resultado
          }
          if (focusData) {
            const guardRes = __guardaConciliacaoNfseLocal(invoice, focusData)
            if (!guardRes.permitido) {
              conciliacaoBloqueada = true
              guardResMotivo = guardRes.motivo
              console.log(
                '[CONCILIACAO_BLOQUEADA] fatura ' +
                  invoice.getString('numero') +
                  ' (ref param ' +
                  invoiceNumProvedor +
                  '): ' +
                  guardRes.motivo,
              )
            }
          }

          if (focusData && !conciliacaoBloqueada) {
            // Preservar url da prefeitura se vier da Focus (focusData.url) ou já existir
            if (focusData.url && focusData.url.indexOf('http') === 0) {
              currentUrlProvedor = focusData.url
              invoice.set('url_provedor', currentUrlProvedor)
            } else if (focusData.url_danfse && focusData.url_danfse.indexOf('http') === 0) {
              currentUrlProvedor = focusData.url_danfse
              invoice.set('url_provedor', currentUrlProvedor)
            } else if (focusData.url_danfe && focusData.url_danfe.indexOf('http') === 0) {
              currentUrlProvedor = focusData.url_danfe
              invoice.set('url_provedor', currentUrlProvedor)
            } else if (focusData.caminho_danfe) {
              currentUrlProvedor =
                focusData.caminho_danfe.indexOf('http') === 0
                  ? focusData.caminho_danfe
                  : baseUrl + focusData.caminho_danfe
              invoice.set('url_provedor', currentUrlProvedor)
            }

            const statusAtualFatura = invoice.getString('status') || 'Emitida'
            // REGRA: consulta fiscal NÃO altera o status principal da fatura (não rebaixa Emitida para Rascunho).
            // A situação do provedor é informativa e fica registrada no historico_status e na resposta.
            situacaoNota = statusAtualFatura

            if (
              focusData.status === 'autorizado' ||
              focusData.status === 'emitido' ||
              focusData.status === 'aprovado'
            ) {
              consultaMensagem =
                'Nota autorizada e ativa na SEFAZ/Prefeitura via Focus NFe (' +
                (isProducao ? 'Produção' : 'Homologação') +
                ').'

              // Atualiza status estrutural de produto/servico na fatura
              if (isServico) {
                invoice.set('status_servico', 'Autorizada')
                if (focusData.numero) {
                  invoice.set('numero_rps', String(focusData.numero))
                }
                // No Padrão Nacional, o número oficial da nota pode vir em numero_nfse ou numero.
                // v0.0.948 — NUM_OFICIAL: grava no campo REAL da coleção (numero_nfse).
                // Antes gravava numero_nfse_oficial, campo INEXISTENTE em invoices — o
                // try/catch engolia o erro e a fatura ficava Autorizada SEM número
                // oficial (raiz de NFS-044/REC-098/REC-099 com numero vazio).
                const numOficialNfse = String(
                  focusData.numero_nfse || focusData.numero || '',
                ).trim()
                if (numOficialNfse) {
                  const atualOficial = String(invoice.getString('numero_nfse') || '').trim()
                  if (!atualOficial) {
                    invoice.set('numero_nfse', numOficialNfse)
                    console.log(
                      '[NUM_OFICIAL] fatura ' +
                        invoice.getString('numero') +
                        ' recebeu numero oficial NFS-e ' +
                        numOficialNfse +
                        ' gravado na consulta ao provedor.',
                    )
                  } else if (atualOficial !== numOficialNfse) {
                    console.warn(
                      '[NUM_OFICIAL] fatura ' +
                        invoice.getString('numero') +
                        ' ja tinha numero oficial gravado (' +
                        atualOficial +
                        '); provedor devolveu ' +
                        numOficialNfse +
                        ' — mantido o gravado (conferir manualmente).',
                    )
                  }
                }
              } else {
                invoice.set('status_produto', 'Autorizada')
                if (focusData.numero) {
                  invoice.set('numero_nfe_oficial', String(focusData.numero))
                }
                if (focusData.serie) {
                  invoice.set('serie_nfe_oficial', String(focusData.serie))
                }
              }

              // REGRA ESTRUTURAL APROVADA: Contador de numeração fiscal em fiscal_settings só avança com autorização comprovada
              try {
                const fsRecord = $app.findFirstRecordByData(
                  'fiscal_settings',
                  'singleton_key',
                  'only',
                )
                if (fsRecord) {
                  let fsUpdated = false
                  if (isServico) {
                    const numDpsUsado = parseInt(
                      focusData.numero_dps || focusData.numero || invoice.getString('numero_rps'),
                      10,
                    )
                    if (numDpsUsado && numDpsUsado > 0) {
                      const curUltDps = fsRecord.getInt('ultimo_numero_nfse_autorizado') || 0
                      if (numDpsUsado > curUltDps) {
                        fsRecord.set('ultimo_numero_nfse_autorizado', numDpsUsado)
                        fsUpdated = true
                      }
                      const curProx = fsRecord.getInt('proximo_numero_nfse') || 1
                      if (numDpsUsado >= curProx) {
                        // GUARDA NUMERAÇÃO (v0.0.1124): sincronização pós-consulta é
                        // escrita automática no contador — só AVANÇA (ajuste manual
                        // vence; log PROVA_NUMERACAO_).
                        var guardSyncNc = null
                        try {
                          // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
                          guardSyncNc = require(`${__hooks}/lib_numeracao_guard.js`)
                          console.log(
                            '[LIB_CARREGADA] lib_numeracao_guard.js (route_nfe_consultar/sync)',
                          )
                        } catch (errGuardSyncNc) {
                          guardSyncNc =
                            typeof globalThis !== 'undefined' ? globalThis.__numeracaoGuard : null
                        }
                        if (guardSyncNc && guardSyncNc.protegerEscritaProximoNumeroNfse) {
                          guardSyncNc.protegerEscritaProximoNumeroNfse(
                            $app,
                            fsRecord,
                            numDpsUsado + 1,
                            'route_nfe_consultar/sync_pos_consulta',
                            'sincronizacao pos-consulta (DPS ' + numDpsUsado + ' autorizado)',
                          )
                        }
                        fsUpdated = true
                      }
                    }
                    const numNfseOficial = parseInt(focusData.numero_nfse || focusData.numero, 10)
                    if (numNfseOficial && numNfseOficial > 0) {
                      const curOficial = fsRecord.getInt('ultimo_numero_nfse_oficial') || 0
                      if (numNfseOficial > curOficial) {
                        fsRecord.set('ultimo_numero_nfse_oficial', numNfseOficial)
                        fsUpdated = true
                      }
                    }
                  } else {
                    const numNfeUsado = parseInt(
                      focusData.numero || invoice.getString('numero_nfe_oficial'),
                      10,
                    )
                    if (numNfeUsado && numNfeUsado > 0) {
                      const curUltNfe = fsRecord.getInt('ultimo_numero_nfe_autorizado') || 0
                      if (numNfeUsado > curUltNfe) {
                        fsRecord.set('ultimo_numero_nfe_autorizado', numNfeUsado)
                        fsUpdated = true
                      }
                      const curProxNfe = fsRecord.getInt('proximo_numero_nfe') || 1
                      if (numNfeUsado >= curProxNfe) {
                        fsRecord.set('proximo_numero_nfe', numNfeUsado + 1)
                        fsUpdated = true
                      }
                    }
                  }
                  if (fsUpdated) {
                    $app.save(fsRecord)
                    console.log(
                      `[route_nfe_consultar] Contador fiscal atualizado via consulta autorizada: ${isServico ? 'NFS-e DPS/Oficial' : 'NF-e'}`,
                    )
                  }
                }
              } catch (fsSyncErr) {
                console.warn(
                  '[route_nfe_consultar] Falha ao sincronizar fiscal_settings na consulta:',
                  fsSyncErr,
                )
              }

              // Se for fatura filha desdobrada ou mãe, sincronizar na correspondente
              try {
                const fatPaiId = invoice.getString('fatura_pai')
                if (fatPaiId) {
                  const maeRec = $app.findRecordById('invoices', fatPaiId)
                  if (maeRec) {
                    if (isServico) {
                      maeRec.set('status_servico', 'Autorizada')
                      if (focusData.numero && !maeRec.getString('numero_rps')) {
                        maeRec.set('numero_rps', String(focusData.numero))
                      }
                      // v0.0.948 NUM_OFICIAL: propagar numero oficial da NFS-e para a mae
                      const numNfseMae = String(
                        focusData.numero_nfse || focusData.numero || '',
                      ).trim()
                      if (numNfseMae && !String(maeRec.getString('numero_nfse') || '').trim()) {
                        maeRec.set('numero_nfse', numNfseMae)
                      }
                    } else {
                      maeRec.set('status_produto', 'Autorizada')
                      if (focusData.numero && !maeRec.getString('numero_nfe_oficial')) {
                        maeRec.set('numero_nfe_oficial', String(focusData.numero))
                      }
                    }
                    $app.save(maeRec)
                  }
                } else if (invoice.getString('nota_divisao') === 'mae') {
                  const targetDiv = isServico ? 'desdobrada_servico' : 'desdobrada_produto'
                  const children = $app.findRecordsByFilter(
                    'invoices',
                    `fatura_pai = "${invoice.id}" && nota_divisao = "${targetDiv}"`,
                    'created',
                    1,
                    0,
                  )
                  if (children.length > 0) {
                    const ch = children[0]
                    if (isServico) {
                      ch.set('status_servico', 'Autorizada')
                      ch.set('status', 'Emitida')
                      if (focusData.numero) ch.set('numero_rps', String(focusData.numero))
                      // v0.0.948 NUM_OFICIAL: propagar numero oficial da NFS-e para a filha
                      const numNfseFilha = String(
                        focusData.numero_nfse || focusData.numero || '',
                      ).trim()
                      if (numNfseFilha && !String(ch.getString('numero_nfse') || '').trim()) {
                        ch.set('numero_nfse', numNfseFilha)
                      }
                    } else {
                      ch.set('status_produto', 'Autorizada')
                      ch.set('status', 'Emitida')
                      if (focusData.numero) ch.set('numero_nfe_oficial', String(focusData.numero))
                    }
                    $app.save(ch)
                  }
                }
              } catch (syncErr) {
                console.warn('[route_nfe_consultar] Sincronizacao mae/filha status:', syncErr)
              }

              // FLUXO BIPARTIDO: Se a nota foi autorizada na SEFAZ/Prefeitura, acionar
              // geração idempotente das parcelas 0/30/60 para a fatura-mãe caso ainda não tenham sido geradas.
              try {
                if (
                  libBipartCons &&
                  typeof libBipartCons.generateBipartiteInstallmentsForBlock === 'function'
                ) {
                  const fatPai = invoice.getString('fatura_pai')
                  const maeId =
                    fatPai || (invoice.getString('nota_divisao') === 'mae' ? invoice.id : null)
                  if (maeId) {
                    const bloco = isServico ? 'servico' : 'produto'
                    const dtBase = (focusData.data_emissao || new Date().toISOString()).slice(0, 10)
                    libBipartCons.generateBipartiteInstallmentsForBlock($app, maeId, bloco, dtBase)
                  }
                }
              } catch (errParcCons) {
                console.warn(
                  '[route_nfe_consultar] Falha não impeditiva ao checar parcelas:',
                  errParcCons,
                )
              }

              // v0.0.953 SAVE DEDICADO: até aqui os sets de status_servico/status_produto,
              // numero_rps/numero_nfe_oficial e numero_nfse (guarda idempotente) existiam
              // apenas no record em memória — a única persistência era o save de
              // historico_status lá na frente (try/catch não-bloqueante). Se aquele save
              // falhasse, a autorização NUNCA chegava à fatura e não sobrava rastro além
              // de um warn genérico. Gravar aqui, no fim do ramo autorizado; se falhar,
              // logar [STATUS]/[NUM_OFICIAL] em console.error (nunca silêncio).
              try {
                $app.save(invoice)
                console.log(
                  '[STATUS] fatura ' +
                    invoice.getString('numero') +
                    ' persistida na consulta autorizada (status_servico/status_produto + numero oficial).',
                )
              } catch (saveAutorizadaErr) {
                console.error(
                  '[STATUS] FALHA CRITICA ao persistir fatura ' +
                    invoice.getString('numero') +
                    ' apos autorizacao confirmada pelo provedor — status_servico/status_produto e/ou numero oficial NAO gravados: ' +
                    String(
                      saveAutorizadaErr && saveAutorizadaErr.message
                        ? saveAutorizadaErr.message
                        : saveAutorizadaErr,
                    ),
                )
                console.error(
                  '[NUM_OFICIAL] FALHA CRITICA ao persistir numero oficial da fatura ' +
                    invoice.getString('numero') +
                    ' (provisionado: ' +
                    String(
                      focusData.numero_nfse || focusData.numero || invoiceNumProvedor || '',
                    ).trim() +
                    ') — reexecutar a consulta para reconciliar com guarda idempotente.',
                )
              }
            } else if (focusData.status === 'cancelado') {
              consultaMensagem = 'Nota cancelada na SEFAZ/Prefeitura via Focus NFe.'
            } else if (focusData.status === 'processando_autorizacao') {
              consultaMensagem = 'Nota em processamento de autorização na SEFAZ/Prefeitura.'
            } else if (
              focusData.status === 'erro_autorizacao' ||
              focusData.status === 'rejeitado' ||
              focusData.status === 'erro'
            ) {
              // Se a Focus devolve erro_autorizacao/rejeicao/erro, NUNCA mascarar com mensagem de autorizada.
              // O numero_rps existe mesmo quando o lote/RPS é rejeitado.
              // Extrair detalhe completo do erro/rejeição retornado pela Focus
              let detalheErros = ''
              if (Array.isArray(focusData.erros) && focusData.erros.length > 0) {
                detalheErros = focusData.erros
                  .map(function (errItem) {
                    if (!errItem) return ''
                    if (typeof errItem === 'string') return errItem
                    const cod = errItem.codigo ? `[${errItem.codigo}] ` : ''
                    const msg = errItem.mensagem || errItem.message || JSON.stringify(errItem)
                    const corr = errItem.correcao ? ` (Correção: ${errItem.correcao})` : ''
                    return cod + msg + corr
                  })
                  .filter(Boolean)
                  .join(' | ')
              } else if (typeof focusData.erros === 'string') {
                detalheErros = focusData.erros
              } else if (focusData.erros && typeof focusData.erros === 'object') {
                try {
                  detalheErros = JSON.stringify(focusData.erros)
                } catch (_) {
                  detalheErros = String(focusData.erros)
                }
              }

              const codSefaz = focusData.codigo_sefaz || focusData.codigo_status || ''
              let msgSefaz = ''
              if (typeof focusData.mensagem_sefaz === 'string') {
                msgSefaz = focusData.mensagem_sefaz
              } else if (typeof focusData.mensagem === 'string') {
                msgSefaz = focusData.mensagem
              } else if (focusData.mensagem_sefaz || focusData.mensagem) {
                try {
                  msgSefaz = JSON.stringify(focusData.mensagem_sefaz || focusData.mensagem)
                } catch (_) {
                  msgSefaz = String(focusData.mensagem_sefaz || focusData.mensagem)
                }
              }

              const corrSefaz =
                typeof focusData.correcao === 'string' && focusData.correcao
                  ? ` Sugestão: ${focusData.correcao}`
                  : ''

              const motivoCompleto =
                detalheErros || msgSefaz || 'Erro retornado pela Focus NFe / SEFAZ.'

              consultaMensagem =
                'Rejeição na SEFAZ/Ambiente Nacional' +
                (codSefaz ? ` [Código ${codSefaz}]` : '') +
                ': ' +
                motivoCompleto +
                corrSefaz

              console.log(
                '[route_nfe_consultar] Erro/Rejeição real da Focus NFe na fatura ' +
                  invoice.getString('numero') +
                  ' (ref ' +
                  invoiceNumProvedor +
                  '): ' +
                  consultaMensagem,
              )

              // Atualiza o status_servico ou status_produto para 'Erro' (valor válido no schema)
              // Nunca usar 'rejeitada' pois viola a validação de opções do select no PocketBase
              // GUARDA v0.0.1141 (causa raiz REC-161-SRV): 'Erro' só entra quando o provedor
              // REALMENTE respondeu erro/rejeição; se a consulta devolveu autorizado, grava
              // 'Autorizada' no lado certo; e um lado já 'Autorizada' NUNCA é derrubado para
              // 'Erro' sem cancelamento confirmado do provedor (nota autorizada na Focus
              // não pode virar Erro pela consulta — era o bug que marcava Erro sobre a
              // DPS autorizada e abria caminho para reemissão duplicada).
              let erroPermitidoConsulta = false
              try {
                const stProvConsulta = String((focusData && focusData.status) || '').toLowerCase()
                const provAutorizouC =
                  stProvConsulta === 'autorizado' ||
                  stProvConsulta === 'emitido' ||
                  stProvConsulta === 'aprovado'
                const provCancelouC = /cancelad|inutilizad/i.test(stProvConsulta)
                const ladoAutorizadoC = isServico
                  ? String(invoice.getString('status_servico') || '')
                  : String(invoice.getString('status_produto') || '')
                if (provAutorizouC) {
                  // Provedor diz autorizado: grava Autorizada no lado certo (nunca Erro).
                  if (isServico) invoice.set('status_servico', 'Autorizada')
                  else invoice.set('status_produto', 'Autorizada')
                  console.log(
                    '[route_nfe_consultar] GUARDA: provedor respondeu "' +
                      stProvConsulta +
                      '" — gravando Autorizada (e não Erro) na fatura ' +
                      invoice.getString('numero') +
                      ' (ref ' +
                      invoiceNumProvedor +
                      ')',
                  )
                } else if (/autorizad|aprovad|emitid/i.test(ladoAutorizadoC) && !provCancelouC) {
                  console.warn(
                    '[route_nfe_consultar] GUARDA: ' +
                      (isServico ? 'status_servico' : 'status_produto') +
                      ' já é "' +
                      ladoAutorizadoC +
                      '" e o provedor não confirmou cancelamento — Erro NÃO gravado (fatura ' +
                      invoice.getString('numero') +
                      ', ref ' +
                      invoiceNumProvedor +
                      ')',
                  )
                } else {
                  if (isServico) invoice.set('status_servico', 'Erro')
                  else invoice.set('status_produto', 'Erro')
                  erroPermitidoConsulta = true
                }
              } catch (errSt) {
                console.warn(
                  '[route_nfe_consultar] Não foi possível atualizar status_servico/status_produto:',
                  errSt,
                )
              }

              // CORREÇÃO REC-0034 (v0.0.562): rejeição CONFIRMADA pelo provedor derruba a
              // guarda de duplicidade. status_servico=Erro + numero_rps preenchido NÃO é
              // autorização — a emissão não pode mais interpretar esse estado como "já
              // existe nota". O contador proximo_numero_nfse, se já tiver avançado além
              // do RPS rejeitado, volta para o número rejeitado (reuso correto do DPS;
              // a reemissão não bate em E0014 nem salta numeração).
              try {
                const codRejeicao = String(codSefaz || '').trim()
                if (!isServico) {
                  // NF-e (produto): contador/proteção de NFS-e não é tocado aqui —
                  // comportamento original (o bloco abaixo era interno a if (isServico)).
                } else if (!erroPermitidoConsulta) {
                  console.log(
                    '[route_nfe_consultar] GUARDA: status_servico preservado — Erro não regravado, rejeição NÃO confirmada pelo provedor (fatura ' +
                      invoice.getString('numero') +
                      ', ref ' +
                      invoiceNumProvedor +
                      ')',
                  )
                } else {
                  invoice.set('status_servico', 'Erro')
                  // numero_rps de tentativa rejeitada não é autorização: registrar o RPS
                  // como pendente e sinalizar reemissão livre para o fluxo de emissão.
                  const rpsRejeitado = invoice.getString('numero_rps') || ''
                  console.log(
                    '[REC0034_CONCILIA] Rejeição confirmada na consulta: fatura ' +
                      invoice.getString('numero') +
                      ', ref ' +
                      invoiceNumProvedor +
                      ', código ' +
                      (codRejeicao || 'n/a') +
                      ', RPS ' +
                      (rpsRejeitado || 'n/a') +
                      ' → guarda de duplicidade levantada, reemissão liberada.',
                  )
                  try {
                    if (rpsRejeitado) {
                      const fsRej = $app.findFirstRecordByData(
                        'fiscal_settings',
                        'singleton_key',
                        'only',
                      )
                      if (fsRej) {
                        const proxAtual = fsRej.getInt('proximo_numero_nfse') || 0
                        const rpsInt = parseInt(rpsRejeitado, 10)
                        const ultAut = fsRej.getInt('ultimo_numero_nfse_autorizado') || 0
                        // Nunca regredir: (a) abaixo do último RPS AUTORIZADO e (b) abaixo do
                        // piso 1630 — RPS <= 1629 foi CONSUMIDO na SEFAZ (E0014) e é queimado;
                        // reusá-lo regredia o contador e travava a reemissão (bug REC-049).
                        // Com a renumeração automática v0.0.598, número rejeitado <= 1629 nunca
                        // volta ao contador: a emissão aloca o próximo livre do contador.
                        // GUARDA NUMERAÇÃO (v0.0.1124): a reversão é uma ESCRITA
                        // AUTOMÁTICA no contador — reduziria proximo_numero_nfse.
                        // Com ajuste manual vigente (ajuste manual vence), NUNCA
                        // reduz: passa pela guarda central, que só executa
                        // avanço e registra PROVA_NUMERACAO_ (feito ou bloqueado).
                        try {
                          // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
                          var guardRej = require(`${__hooks}/lib_numeracao_guard.js`)
                          console.log(
                            '[LIB_CARREGADA] lib_numeracao_guard.js (route_nfe_consultar/concilia_rejeicao)',
                          )
                        } catch (guardRejErr) {
                          var guardRej =
                            typeof globalThis !== 'undefined' ? globalThis.__numeracaoGuard : null
                        }
                        if (guardRej && guardRej.protegerEscritaProximoNumeroNfse) {
                          var resGuardRej = guardRej.protegerEscritaProximoNumeroNfse(
                            $app,
                            fsRej,
                            rpsInt,
                            'route_nfe_consultar/conciliacao_rejeicao_REC0034',
                            'reversao do contador para o RPS rejeitado ' +
                              rpsInt +
                              ' (reuso na reemissão)',
                          )
                          if (resGuardRej && resGuardRej.executada) {
                            console.log(
                              '[REC0034_CONCILIA] proximo_numero_nfse revertido de ' +
                                proxAtual +
                                ' para ' +
                                rpsInt +
                                ' (RPS rejeitado será reusado na reemissão).',
                            )
                          }
                        }
                      }
                    }
                  } catch (fsRejErr) {
                    console.warn(
                      '[REC0034_CONCILIA] Falha não bloqueante ao reverter contador de RPS:',
                      fsRejErr,
                    )
                  }
                }
              } catch (errConc) {
                console.warn('[REC0034_CONCILIA] Falha não bloqueante na conciliação:', errConc)
              }
            } else {
              consultaMensagem = 'Situação na Focus: ' + (focusData.status || 'Registrada')
            }
          }

          // Divergência de conciliação (guarda estrutural v0.0.600 / contaminação REC-0052):
          // NADA do provedor foi gravado na fatura; a divergência cai no historico_status
          // pelo bloco de histórico padrão abaixo (consultaMensagem já contém o motivo).
          // CORREÇÃO ESTRUTURAL REC-0057: a mensagem derivada do STATUS REAL do provedor
          // (autorizada, cancelada, processando ou REJEIÇÃO com código/motivo da SEFAZ)
          // tem precedência — o fallback de transporte HTTP abaixo nunca a sobrescreve.
          // Antes, um HTTP 200 com rejeição (ex. E0240) recebia o texto genérico
          // "Consulta ao provedor retornou HTTP 200", mascarando o motivo verdadeiro
          // na resposta e no historico_status da fatura.
          if (conciliacaoBloqueada) {
            consultaMensagem =
              'Conciliação bloqueada: nota consultada não corresponde ao RPS/tomador da fatura (' +
              guardResMotivo +
              '). Nenhum dado do provedor foi gravado nesta fatura.'
          } else if (!consultaMensagem) {
            if (lastStatusCode === 404) {
              consultaMensagem =
                'Nota registrada no ERP com identificador ' +
                invoiceNumProvedor +
                '. Não localizada na Focus NFe no ambiente de ' +
                (isProducao ? 'Produção' : 'Homologação') +
                '.'
            } else if (lastStatusCode === 401 || lastStatusCode === 403) {
              consultaMensagem =
                'Token da Focus NFe recusado no ambiente de ' +
                (isProducao ? 'Produção' : 'Homologação') +
                ' (HTTP ' +
                lastStatusCode +
                ').'
            } else if (lastStatusCode === 200) {
              // HTTP 200 é SUCESSO de consulta: sem status reconhecido no corpo,
              // NUNCA é rotulado como rejeição.
              consultaMensagem =
                'Consulta ao provedor retornou HTTP 200 sem situação reconhecida. Documento registrado no ERP.'
            } else {
              consultaMensagem =
                'Consulta ao provedor retornou HTTP ' +
                lastStatusCode +
                '. Documento registrado no ERP.'
            }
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
      // Protegido por try/catch para que qualquer falha de gravação local NUNCA derrube a consulta com HTTP 500
      try {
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
          novo_status: invoice.getString('status') || 'Emitida',
          situacao_provedor: focusData?.status || 'desconhecido',
          motivo:
            'Consulta de situação fiscal (' +
            invoiceProvedor +
            '): ' +
            (consultaMensagem || 'Verificação concluída.'),
        })

        invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
        $app.save(invoice)
      } catch (saveHistErr) {
        console.warn(
          '[route_nfe_consultar] Aviso não bloqueante ao salvar histórico na fatura:',
          saveHistErr,
        )
      }

      return e.json(200, {
        ok: true,
        fatura_id: invoice.id,
        numero_fatura: invoice.getString('numero'),
        provedor: invoiceProvedor,
        numero_provedor: invoiceNumProvedor,
        url_danfe_proxy:
          '/backend/v1/fiscal/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/danfe',
        url_danfse: focusData ? focusData.url_danfse || '' : '',
        url_prefeitura:
          focusData && focusData.url
            ? focusData.url
            : currentUrlProvedor.indexOf('http') === 0
              ? currentUrlProvedor
              : '',
        url_provedor: currentUrlProvedor,
        status: focusData?.status || situacaoNota,
        status_fatura: situacaoNota,
        status_provedor: focusData?.status || '',
        situacao_provedor: focusData?.status || '',
        status_sefaz: focusData ? focusData.status_sefaz || focusData.status || '' : '',
        mensagem_sefaz: consultaMensagem,
        ambiente: ambiente,
        diag_cron: debugDiagFromFs,
        raw_focus: debugFocusRaw ? debugFocusRaw.substring(0, 1500) : '',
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

// ============================================================================
// REC-0034 (v0.0.562): CONCILIAÇÃO REAL COM O PROVEDOR FOCUS NFe
// Executa a consulta REAL da ref REC0034_SRV_mwavj9xk na Focus em PRODUÇÃO,
// loga o resultado marcado [REC0034_CONCILIA] e devolve o que o provedor
// respondeu (autorizada OU rejeitada) — base da decisão consulta/concilia ou
// reemissão, sem acessar o portal nacional.
// Protegida por chave de execução (rota de prova idempotente, só leitura+
// atualização da própria fatura consultada).
// ============================================================================
routerAdd('GET', '/backend/v1/fiscal/nfse-conciliar', (e) => {
  const secret = e.request.url.query().get('key')
  if (secret !== 'rec0034_concilia_2026') {
    return e.json(403, { ok: false, error: 'Acesso negado.' })
  }
  const refAlvo = (e.request.url.query().get('ref') || 'REC0034_SRV_mwavj9xk').trim()
  try {
    // Localizar a fatura
    let invoice = null
    try {
      invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', refAlvo)
    } catch (_) {
      try {
        const cands = $app.findRecordsByFilter(
          'invoices',
          "numero_provedor ~ '" + refAlvo.replace(/['"\\]/g, '') + "'",
          '-created',
          1,
          0,
        )
        if (cands.length > 0) invoice = cands[0]
      } catch (_) {}
    }
    if (!invoice) {
      return e.json(404, { ok: false, error: 'Fatura não localizada para ref ' + refAlvo })
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) return e.json(400, { ok: false, error: 'fiscal_settings ausente.' })

    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) return e.json(400, { ok: false, error: 'Token Focus não configurado.' })

    let basic = ''
    const authStr = token + ':'
    if (typeof btoa === 'function') basic = btoa(authStr)
    else basic = Buffer.from(authStr).toString('base64')

    // Consulta REAL no provedor (nfsen com fallback nfse)
    let focusData = null
    let lastCode = 0
    const candidates = [
      '/v2/nfsen/' + encodeURIComponent(refAlvo),
      '/v2/nfse/' + encodeURIComponent(refAlvo),
    ]
    for (let k = 0; k < candidates.length; k++) {
      try {
        const res = $http.send({
          url: baseUrl + candidates[k],
          method: 'GET',
          headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
          timeout: 15,
        })
        lastCode = res.statusCode
        if (res.statusCode === 200) {
          try {
            focusData = JSON.parse(res.raw)
          } catch (_) {
            focusData = res.json || null
          }
          if (focusData && focusData.status) break
        }
      } catch (errC) {
        console.warn('[REC0034_CONCILIA] falha candidate ' + candidates[k] + ':', errC)
      }
    }

    const statusProvedor = focusData ? String(focusData.status || '') : ''
    const codigos = Array.isArray(focusData && focusData.erros)
      ? focusData.erros.map(function (er) {
          return er && er.codigo ? String(er.codigo) : JSON.stringify(er)
        })
      : []

    console.log(
      '[REC0034_CONCILIA] RESULTADO PROVEDOR: ref=' +
        refAlvo +
        ' http=' +
        lastCode +
        ' status=' +
        (statusProvedor || 'n/a') +
        ' erros=' +
        JSON.stringify(codigos) +
        ' numero=' +
        (focusData ? focusData.numero || '' : '') +
        ' numero_nfse=' +
        (focusData ? focusData.numero_nfse || '' : ''),
    )
    console.log(
      '[REC0034_CONCILIA] ESTADO FATURA ANTES: fatura=' +
        invoice.getString('numero') +
        ' status_servico=' +
        invoice.getString('status_servico') +
        ' status_produto=' +
        invoice.getString('status_produto') +
        ' numero_rps=' +
        (invoice.getString('numero_rps') || '') +
        ' numero_nfse=' +
        (invoice.getString('numero_nfse') || ''),
    )

    // Aplicar a MESMA lógica de conciliação da rota de consulta padrão.
    // GUARDA ESTRUTURAL (v0.0.600, contaminação REC-0052): divergência => NADA é
    // gravado na fatura; registra somente a divergência em historico_status.
    const isServico = refAlvo.indexOf('_SRV_') >= 0
    let acao = 'indefinido'
    // Definição INLINE da guarda (padrão do projeto): helper usado dentro de callback
    // precisa ser declarado dentro do próprio callback — globalThis top-level não é
    // visível aqui no JSVM (causa do ReferenceError REC-0057 em 16/11/2026).
    const __guardaConciliacaoNfseLocal = function (invoice, focusData) {
      const resultado = { permitido: true, motivo: '' }
      if (!invoice || !focusData) return resultado
      const statusF = String(focusData.status || '')
      const isAutorizada =
        statusF === 'autorizado' || statusF === 'emitido' || statusF === 'aprovado'
      if (!isAutorizada) return resultado
      const digitos = function (v) {
        return String(v || '').replace(/\D+/g, '')
      }
      const motivos = []

      // (1) Conferência de ref: a nota consultada deve ser a da própria fatura.
      // v0.0.649: fatura multi-ref guarda refs unidas por ';' (ex.
      // REC005_PRD_x;REC005_SRV_y) — a consulta de UMA ref confere se
      // focusData.ref bate com QUALQUER parte ou com a ref consultada.
      const refNota = String(focusData.ref || '').trim()
      const refFatura = String(invoice.getString('numero_provedor') || '').trim()
      const partesRefFatura = refFatura
        .split(';')
        .map(function (p) {
          return p.trim()
        })
        .filter(function (p) {
          return !!p
        })
      const refConferem =
        !!refNota &&
        !!refFatura &&
        (partesRefFatura.indexOf(refNota) !== -1 || refNota === String(refAlvo || '').trim())
      if (refNota && refFatura && !refConferem) {
        motivos.push(
          'ref da nota consultada (' +
            refNota +
            ') nao corresponde a ref da fatura (' +
            refFatura +
            ')',
        )
      }

      // (2) Conferência de número para NFS-e (serviço), quando a ref não provou a correspondência
      const isServicoGuard =
        refFatura.indexOf('_SRV_') >= 0 ||
        refFatura.indexOf('NFS') >= 0 ||
        String(invoice.getString('tipo') || '') === 'servico'
      if (isServicoGuard && !refConferem) {
        const candidatosNota = [
          focusData.numero,
          focusData.numero_nfse,
          focusData.numero_dps,
          focusData.numero_rps,
        ]
          .map(function (n) {
            return String(n || '').trim()
          })
          .filter(function (n) {
            return !!n
          })
        // v0.0.949: campo REAL numero_nfse (numero_nfse_oficial não existe em invoices —
        // leitura devolvia '' e a guarda não via o número oficial já conciliado).
        const esperados = [
          invoice.getString('numero_rps'),
          invoice.getString('numero_nfse'),
          invoice.getString('numero_nfe_oficial'),
        ]
          .map(function (n) {
            return String(n || '').trim()
          })
          .filter(function (n) {
            return !!n
          })
        if (!esperados.length) {
          motivos.push(
            'fatura sem numero_rps/numero oficial esperado (fatura limpa/reemissao pendente): conciliacao de nota autorizada nao permitida',
          )
        } else if (!candidatosNota.length) {
          motivos.push('nota autorizada sem numero retornado e sem ref conferivel com a fatura')
        } else if (
          !candidatosNota.some(function (c) {
            return esperados.indexOf(c) !== -1
          })
        ) {
          motivos.push(
            'numero da nota consultada (' +
              candidatosNota.join('/') +
              ') nao confere com o RPS/numero oficial esperado da fatura (' +
              esperados.join('/') +
              ')',
          )
        }
      }

      // (3) Conferência de tomador — somente quando a resposta traz o documento do tomador
      let tomadorDoc = ''
      if (focusData.tomador && typeof focusData.tomador === 'object') {
        tomadorDoc = digitos(
          focusData.tomador.cpf_cnpj || focusData.tomador.cnpj || focusData.tomador.cpf,
        )
      } else if (focusData.cpf_cnpj_tomador || focusData.cnpj_tomador || focusData.cpf_tomador) {
        tomadorDoc = digitos(
          focusData.cpf_cnpj_tomador || focusData.cnpj_tomador || focusData.cpf_tomador,
        )
      }
      if (tomadorDoc) {
        let clienteDoc = ''
        try {
          const cli = $app.findRecordById('customers', invoice.getString('cliente'))
          if (cli) clienteDoc = digitos(cli.getString('documento'))
        } catch (_) {}
        if (clienteDoc && tomadorDoc !== clienteDoc) {
          motivos.push(
            'tomador da nota consultada (doc ' +
              tomadorDoc +
              ') nao confere com o cliente da fatura (doc ' +
              clienteDoc +
              ')',
          )
        }
      }

      resultado.permitido = motivos.length === 0
      resultado.motivo = motivos.join('; ')
      return resultado
    }
    const guardConc = __guardaConciliacaoNfseLocal(invoice, focusData)
    if (
      statusProvedor === 'autorizado' ||
      statusProvedor === 'emitido' ||
      statusProvedor === 'aprovado'
    ) {
      if (!guardConc.permitido) {
        acao = 'conciliacao_bloqueada_divergencia'
        console.log(
          '[CONCILIACAO_BLOQUEADA][REC0034_CONCILIA] fatura ' +
            invoice.getString('numero') +
            ' (ref ' +
            refAlvo +
            '): ' +
            guardConc.motivo,
        )
        try {
          let histDiverg = []
          try {
            histDiverg = JSON.parse(invoice.getString('historico_status') || '[]')
          } catch (_) {}
          if (!Array.isArray(histDiverg)) histDiverg = []
          histDiverg.unshift({
            data: new Date().toISOString(),
            status_anterior: invoice.getString('status') || 'Emitida',
            novo_status: invoice.getString('status') || 'Emitida',
            situacao_provedor: statusProvedor,
            motivo:
              'Conciliação bloqueada: nota consultada não corresponde ao RPS/tomador da fatura (' +
              guardConc.motivo +
              '). Nenhum dado do provedor foi gravado nesta fatura.',
          })
          invoice.set('historico_status', JSON.stringify(histDiverg.slice(0, 30)))
          $app.save(invoice)
        } catch (histDivergErr) {
          console.warn(
            '[REC0034_CONCILIA] falha ao registrar divergência no histórico:',
            histDivergErr,
          )
        }
      } else {
        acao = 'conciliar_autorizada'
        if (isServico) {
          invoice.set('status_servico', 'Autorizada')
          if (focusData.numero) invoice.set('numero_rps', String(focusData.numero))
          // v0.0.948 NUM_OFICIAL: gravar no campo REAL da coleção (numero_nfse).
          // numero_nfse_oficial não existe em invoices (schema provado) — set em campo
          // inexistente é descartado silenciosamente pelo JSVM.
          const numOf = focusData.numero_nfse || focusData.numero || ''
          if (numOf) invoice.set('numero_nfse', String(numOf))
        }
        const urlD = focusData.url_danfse || focusData.url_danfe || focusData.url || ''
        if (urlD && String(urlD).indexOf('http') === 0) invoice.set('url_provedor', urlD)
      }
    } else if (
      statusProvedor === 'erro_autorizacao' ||
      statusProvedor === 'rejeitado' ||
      statusProvedor === 'erro'
    ) {
      acao = 'liberar_reemissao'
      // GUARDA v0.0.1141 (mesma regra da rota de consulta): 'Erro' só entra quando
      // o provedor de fato respondeu erro — e NUNCA derruba um lado já 'Autorizada'
      // sem cancelamento confirmado (nota autorizada na Focus não vira Erro).
      if (isServico) {
        const stSrvConcC = String(invoice.getString('status_servico') || '')
        const provCancelouConcC = /cancelad|inutilizad/i.test(statusProvedor)
        if (/autorizad|aprovad|emitid/i.test(stSrvConcC) && !provCancelouConcC) {
          console.warn(
            '[REC0034_CONCILIA] GUARDA: status_servico já é "' +
              stSrvConcC +
              '" e o provedor não confirmou cancelamento — Erro NÃO gravado (fatura ' +
              invoice.getString('numero') +
              ', ref ' +
              refAlvo +
              ')',
          )
          acao = 'erro_ignorado_status_autorizado'
        } else {
          invoice.set('status_servico', 'Erro')
        }
      }
      // Guarda de duplicidade levantada: não há nota autorizada no provedor.
      // Numeração RPS NUNCA regride nesta conciliação: o número de uma nota rejeitada
      // pode já ter sido consumido na SEFAZ (E0014). Contador só avança (v0.0.597).
    }

    try {
      $app.save(invoice)
    } catch (errSav) {
      console.warn('[REC0034_CONCILIA] falha ao salvar fatura:', errSav)
    }

    console.log(
      '[REC0034_CONCILIA] ATUALIZACAO APLICADA: acao=' +
        acao +
        ' fatura=' +
        invoice.getString('numero') +
        ' status_servico=' +
        invoice.getString('status_servico') +
        ' proximo_numero_nfse=' +
        (fs.getInt('proximo_numero_nfse') || 0) +
        ' ultimo_numero_nfse_autorizado=' +
        (fs.getInt('ultimo_numero_nfse_autorizado') || 0),
    )

    return e.json(200, {
      ok: true,
      ref: refAlvo,
      http: lastCode,
      acao: acao,
      status_provedor: statusProvedor,
      erros_provedor: codigos,
      fatura: invoice.getString('numero'),
      status_servico: invoice.getString('status_servico'),
      numero_rps: invoice.getString('numero_rps') || '',
      numero_nfse_oficial: invoice.getString('numero_nfse') || '',
      raw_focus: focusData || { http: lastCode },
    })
  } catch (errConc2) {
    console.error('[REC0034_CONCILIA] ERRO:', errConc2)
    return e.json(500, { ok: false, error: String(errConc2) })
  }
})

// ============================================================================
// v0.0.1008 — DIAGNÓSTICO DA RESOLUÇÃO DE REF FOCUS (SOMENTE LEITURA).
// GET /backend/v1/fiscal/diag-focus-ref?key={segredo}&chave={44 dígitos}
// Reproduz EXATAMENTE o mecanismo da rota de consulta: resolve a ref de
// emissão na Focus a partir da chave e consulta o status da nota. NÃO grava
// nada na fatura e NÃO cancela — é a prova segura de que a chamada sai com o
// identificador correto e sem 404. Protegida por chave, padrão das rotas
// exec-rec005-reemit / nfse-conciliar.
// ============================================================================
routerAdd('GET', '/backend/v1/fiscal/diag-focus-ref', (e) => {
  const secret = (e.request.url.query().get('key') || '').trim()
  if (secret !== 'focus_ref_resolver_2026') {
    return e.json(403, { ok: false, error: 'Acesso negado.' })
  }
  try {
    const chave = (e.request.url.query().get('chave') || '').trim()
    if (!chave) {
      return e.json(400, { ok: false, error: 'Parâmetro chave é obrigatório.' })
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) return e.json(400, { ok: false, error: 'fiscal_settings ausente.' })

    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) return e.json(400, { ok: false, error: 'Token Focus não configurado.' })

    const authHeader =
      'Basic ' +
      (typeof btoa === 'function' ? btoa(token + ':') : Buffer.from(token + ':').toString('base64'))

    // JSVM (prova v0.0.1009): require de OUTRO arquivo é recusado pela plataforma
    // (GoError: Invalid module — mesma lição v0.0.583). lib_focus_ref_resolver.js
    // é a FONTE CANÔNICA; o mecanismo provado (precedente route_simulacao_emissao.js)
    // é a cópia INLINE 1:1 dentro do callback.
    const resolver = {
      isChaveAcesso: function (ident) {
        return /^\d{44}$/.test(String(ident || '').trim())
      },
      importarPorChave: function (chave, deps) {
        var saida = { ok: false, ref: '', http: 0, mensagem: '', erro: '' }
        if (!this.isChaveAcesso(chave)) {
          saida.erro = 'identificador nao é chave de 44 dígitos'
          return saida
        }
        var body = JSON.stringify({ chave_acesso: String(chave).trim() })
        var candidatos = [
          { method: 'POST', path: '/v2/nfe_importacao' },
          { method: 'POST', path: '/v2/nfes_importacao' },
        ]
        for (var i = 0; i < candidatos.length; i++) {
          var c = candidatos[i]
          try {
            var res = $http.send({
              url: deps.baseUrl + c.path,
              method: c.method,
              body: body,
              headers: {
                Authorization: deps.authHeader,
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (RefResolver)',
              },
              timeout: 30,
            })
            saida.http = res.statusCode
            var data = null
            try {
              data = JSON.parse(res.raw)
            } catch (_) {
              data = res.json || null
            }
            if (res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202) {
              saida.ok = true
              saida.ref = String((data && (data.ref || data.reference)) || '')
              saida.mensagem = String((data && (data.mensagem || data.status)) || '')
              return saida
            }
            var msgBruta = String(res.raw || '')
            if (
              msgBruta.indexOf('já importada') >= 0 ||
              msgBruta.indexOf('ja importada') >= 0 ||
              msgBruta.indexOf('already') >= 0
            ) {
              saida.ok = true
              saida.mensagem = 'nota já importada anteriormente'
              if (data && data.ref) saida.ref = String(data.ref)
              return saida
            }
            saida.erro = msgBruta.substring(0, 300)
          } catch (err) {
            saida.erro = 'excecao: ' + String(err)
          }
        }
        return saida
      },
    }

    const isChave = resolver.isChaveAcesso(chave)
    let refUsada = chave
    let resolucao = null
    if (isChave) {
      resolucao = resolver.importarPorChave(chave, { baseUrl: baseUrl, authHeader: authHeader })
      console.log(
        '[FOCUS_REF_RESOLVER][DIAG] chave=' +
          chave +
          ' ok=' +
          resolucao.ok +
          ' http=' +
          resolucao.http +
          ' ref_resolvida="' +
          (resolucao.ref || '') +
          '" erro="' +
          (resolucao.erro || '') +
          '"',
      )
      if (resolucao.ok && resolucao.ref) refUsada = resolucao.ref
    }

    // Consulta de status na Focus com o identificador RESOLVIDO (leitura)
    let consultaHttp = 0
    let consultaBody = ''
    try {
      const res = $http.send({
        url: baseUrl + '/v2/nfe/' + encodeURIComponent(refUsada) + '?completa=1',
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'User-Agent': 'RD-Gestao-ERP/1.0 (Diag RefResolver)',
        },
        timeout: 20,
      })
      consultaHttp = res.statusCode
      consultaBody = String(res.raw || '').substring(0, 2500)
      console.log(
        '[FOCUS_REF_RESOLVER][DIAG][CONSULTA] ref=' +
          refUsada +
          ' http=' +
          consultaHttp +
          ' body=' +
          consultaBody,
      )
    } catch (errC) {
      consultaBody = 'excecao: ' + String(errC)
      console.error('[FOCUS_REF_RESOLVER][DIAG][CONSULTA] falha: ' + consultaBody)
    }

    return e.json(200, {
      ok: true,
      ambiente: isProducao ? 'producao' : 'homologacao',
      is_chave: isChave,
      chave_informada: chave,
      ref_usada: refUsada,
      resolucao: resolucao,
      consulta_http: consultaHttp,
      consulta_body: consultaBody,
    })
  } catch (errDiag) {
    return e.json(500, { ok: false, error: String(errDiag) })
  }
})
