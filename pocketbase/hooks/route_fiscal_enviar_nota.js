//
// route_fiscal_enviar_nota.js — v0.0.753
// POST /backend/v1/fiscal/enviar-nota   { invoice_id, canal: 'email'|'whatsapp', destinatario, whatsapp_resultado? }
// GET  /backend/v1/fiscal/enviar-nota/pdf-base64?invoice_id=...
//
// REGRA JSVM (causa raiz do erro de QA da rodada anterior): callbacks de rota rodam em
// VM separada — NENHUMA função top-level é referenciada dentro dos callbacks. Toda a
// lógica (busca do PDF, montagem do anexo, envio, registro) vive DENTRO de cada callback.
//
// E-MAIL: SMTP de email_settings — padrão validado da rota de Documentos
// (route_corporate_doc_share.js): $app.settings() clone/merge, attachments como MAPA
// { "nome.pdf": reader }, reader de $filesystem.fileFromBytes(...).reader.open(),
// com checagem do header %PDF antes de anexar. O PDF vai ANEXADO — nunca um link.
// WHATSAPP: envio feito no FRONTEND pelo conector do PRÓPRIO USUÁRIO (users' own);
// este hook apenas REGISTRA o resultado reportado em fiscal_nota_envios.
// NUNCA altera estado fiscal da invoice.
//

routerAdd(
  'POST',
  '/backend/v1/fiscal/enviar-nota',
  (e) => {
    function logMsg(msg) {
      console.log('[fiscal/enviar-nota] ' + msg)
    }

    function slugNomeArquivo(numeroFatura, ref, tipo) {
      const numero = String(numeroFatura || '').replace(/[^0-9]/g, '') || 'nota'
      const refLimpa = String(ref || '').replace(/[^A-Za-z0-9._-]/g, '')
      return (tipo === 'servico' ? 'NFSe-' : 'NFe-') + (refLimpa || numero) + '.pdf'
    }

    // Baixa o PDF REAL da nota nos mesmos endpoints usados pelos botões "Ver DANFE".
    function obterPdfDaNota(fs, invoice, refsProvedor) {
      const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (!token) {
        throw new Error(
          'Token Focus NÃO configurado para o ambiente ' +
            (isProducao ? 'producao' : 'homologacao'),
        )
      }

      let basic = ''
      const authStr = token + ':'
      if (typeof btoa === 'function') basic = btoa(authStr)
      else basic = Buffer.from(authStr).toString('base64')
      const authHeader = 'Basic ' + basic

      let ultimoStatus = 0
      for (let r = 0; r < refsProvedor.length; r++) {
        const ref = refsProvedor[r]
        const isServico = ref.indexOf('_SRV_') >= 0 || ref.indexOf('NFS') >= 0
        const candidatos = isServico
          ? [
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
            ]
          : [
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfes/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.pdf',
            ]
        for (let c = 0; c < candidatos.length; c++) {
          try {
            const res = $http.send({
              url: candidatos[c],
              method: 'GET',
              headers: { Authorization: authHeader },
              timeout: 25,
            })
            ultimoStatus = res.statusCode
            if (res.statusCode === 200 && res.raw) {
              const head = String(res.raw).substring(0, 100)
              if (head.indexOf('%PDF') >= 0) {
                return {
                  bytes: res.raw,
                  nome: slugNomeArquivo(
                    invoice.getString('numero'),
                    ref,
                    isServico ? 'servico' : 'produto',
                  ),
                  tipo: isServico ? 'servico' : 'produto',
                  ref: ref,
                }
              }
            }
          } catch (_) {
            ultimoStatus = -1
          }
        }
      }
      throw new Error(
        'PDF da nota não obtido da Focus (último status ' +
          ultimoStatus +
          ') p/ ref ' +
          refsProvedor.join(','),
      )
    }

    // E-MAIL — mesmo padrão da rota validada de Documentos (doc_share).
    function enviarPorEmail(fsEmail, invoice, pdf, destinatario) {
      if (!fsEmail) {
        throw new Error(
          'Configurações de e-mail não encontradas. Configure o servidor em Configurações > E-mail.',
        )
      }
      if (!fsEmail.getBool('active')) {
        throw new Error(
          'O serviço de e-mail SMTP está desativado no sistema. Ative-o em Configurações > E-mail.',
        )
      }
      const host = (fsEmail.getString('host') || '').trim()
      const port = fsEmail.getInt('port') || 587
      const username = (fsEmail.getString('username') || '').trim()
      const password = (fsEmail.getString('password') || '').trim()
      const security = (fsEmail.getString('security') || 'TLS').toUpperCase()
      const senderName = (fsEmail.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
      const senderEmail = (fsEmail.getString('sender_email') || username).trim()
      if (!host || !username || !password) {
        throw new Error(
          'Configurações de SMTP incompletas (host, usuário ou senha ausente). Verifique Configurações > E-mail.',
        )
      }

      const numNota = String(invoice.getString('numero') || 'sem número')
      const numProvedor = String(invoice.getString('numero_provedor') || '').trim()
      const assunto = 'Nota Fiscal ' + numNota + ' (PDF anexo) — RD ENGENHARIA E SEGURANÇA'

      const html =
        '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
        '<h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Nota Fiscal Eletrônica</h2>' +
        '<p style="font-size: 14px; line-height: 1.6;">Olá.</p>' +
        '<p style="font-size: 14px; line-height: 1.6;">Segue em <strong>anexo</strong> o arquivo PDF do documento fiscal eletrônico emitido pela <strong>RD ENGENHARIA E SEGURANÇA</strong>.</p>' +
        '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">' +
        '<p style="margin: 0 0 6px; font-size: 13px;"><strong>Número da Fatura RD:</strong> ' +
        numNota +
        '</p>' +
        (numProvedor
          ? '<p style="margin: 0; font-size: 13px;"><strong>Referência no provedor:</strong> ' +
            numProvedor +
            '</p>'
          : '') +
        '</div>' +
        '<p style="font-size: 12px; color: #64748b; line-height: 1.5;">O PDF da nota segue anexo a este e-mail.</p>' +
        '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />' +
        '<p style="font-size: 11px; color: #94a3b8; margin: 0;">RD ENGENHARIA E SEGURANÇA LTDA &bull; CNPJ 38.309.845/0001-40<br/>E-mail enviado automaticamente pelo sistema corporativo de gestão.</p>' +
        '</div>'

      const originalSettings = $app.settings().clone()
      try {
        const appSet = $app.settings()
        appSet.smtp.enabled = true
        appSet.smtp.host = host
        appSet.smtp.port = port
        appSet.smtp.username = username
        appSet.smtp.password = password
        appSet.smtp.authMethod = 'PLAIN'
        appSet.smtp.tls = security === 'SSL' || port === 465
        if (senderEmail) appSet.meta.senderAddress = senderEmail
        if (senderName) appSet.meta.senderName = senderName

        const meta = $app.settings().meta || {}
        const mailClient = $app.newMailClient()
        const anexos = {}
        let reader = null
        try {
          const file = $filesystem.fileFromBytes(pdf.bytes, pdf.nome)
          reader = file.reader.open()
          anexos[pdf.nome] = reader

          const message = new MailerMessage({
            from: {
              address: senderEmail || meta.senderAddress || username,
              name: senderName || 'RD ENGENHARIA E SEGURANÇA',
            },
            to: [{ address: destinatario }],
            subject: assunto,
            html: html,
            attachments: anexos,
          })
          mailClient.send(message)
        } finally {
          if (reader) {
            try {
              reader.close()
            } catch (_) {}
          }
        }
      } finally {
        $app.settings().merge(originalSettings)
      }

      return { assunto: assunto, nomeArquivo: pdf.nome, tamanho: String(pdf.bytes).length }
    }

    const db = $app.db()
    const info = e.requestInfo()
    const body = info.body || {}
    const invoiceId = String(body.invoice_id || '')
    const canal = String(body.canal || '')
    const destinatario = String(body.destinatario || '').trim()

    if (!invoiceId || !destinatario || (canal !== 'email' && canal !== 'whatsapp')) {
      e.json(400, {
        valido: false,
        erro: 'invoice_id, canal (email|whatsapp) e destinatário são obrigatórios',
      })
      return
    }

    let invoice = null
    try {
      invoice = db.findRecordById('invoices', invoiceId)
    } catch (_) {}
    if (!invoice) {
      e.json(400, { valido: false, erro: 'Fatura não encontrada' })
      return
    }

    const refsProvedor = String(invoice.getString('numero_provedor') || '')
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)
    if (!refsProvedor.length) {
      e.json(400, {
        valido: false,
        erro: 'Fatura sem numero_provedor (nota ainda não autorizada?)',
      })
      return
    }

    const colEnvios = db.getCollection('fiscal_nota_envios')

    function registrar(sucesso, erro, detalhe) {
      try {
        const rec = new Record(colEnvios)
        rec.set('invoice_id', invoiceId)
        rec.set('numero_fatura', invoice.getString('numero'))
        rec.set('numero_provedor', refsProvedor.join(',').substring(0, 250))
        rec.set('tipo_nota', detalhe && detalhe.tipo ? detalhe.tipo : '')
        rec.set('canal', canal)
        rec.set('destinatario', destinatario)
        rec.set('nome_arquivo', detalhe && detalhe.nomeArquivo ? detalhe.nomeArquivo : '')
        rec.set('tamanho_pdf', detalhe && detalhe.tamanho ? detalhe.tamanho : 0)
        rec.set('sucesso', !!sucesso)
        rec.set('erro', erro ? String(erro).substring(0, 500) : '')
        rec.set('enviado_por', 'usuario')
        db.save(rec)
      } catch (er) {
        logMsg('Falha ao registrar envio: ' + er)
      }
    }

    try {
      if (canal === 'whatsapp') {
        // O envio real foi feito no frontend pelo conector do próprio usuário;
        // aqui só registra o resultado reportado.
        const waRes = body.whatsapp_resultado || {}
        const waOk = !!waRes.sucesso
        const detalhe = {
          nomeArquivo: waRes.nomeArquivo || '',
          tamanho: Number(waRes.tamanho || 0),
        }
        registrar(
          waOk,
          waOk ? '' : String(waRes.erro || 'Envio WhatsApp reportado como falha'),
          detalhe,
        )
        if (!waOk) {
          e.json(400, {
            valido: false,
            erro: String(waRes.erro || 'Falha no envio WhatsApp'),
          })
          return
        }
        e.json(200, { valido: true, detalhe: detalhe })
        return
      }

      // E-MAIL: PDF real da Focus + anexo via SMTP.
      let fs = null
      try {
        fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}
      if (!fs) {
        e.json(400, { valido: false, erro: 'fiscal_settings ausente' })
        return
      }
      let fsEmail = null
      try {
        fsEmail = db.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {}

      const pdf = obterPdfDaNota(fs, invoice, refsProvedor)
      const detalhe = enviarPorEmail(fsEmail, invoice, pdf, destinatario)
      detalhe.tipo = pdf.tipo
      registrar(true, '', detalhe)
      logMsg(
        'E-MAIL enviado: fatura=' +
          invoice.getString('numero') +
          ' para=' +
          destinatario +
          ' anexo=' +
          detalhe.nomeArquivo +
          ' (' +
          detalhe.tamanho +
          ' bytes)',
      )
      e.json(200, { valido: true, detalhe: detalhe })
    } catch (er) {
      const erroMsg = er && er.message ? er.message : String(er)
      registrar(false, erroMsg, null)
      logMsg('ERRO: ' + erroMsg)
      e.json(400, { valido: false, erro: erroMsg })
    }
  },
  $apis.requireAuth(),
)

// GET pdf-base64 — PDF REAL da nota em base64 (mesmos endpoints do "Ver DANFE"),
// para o fluxo WHATSAPP users' own: o frontend sobe o documento pelo conector do
// próprio usuário. NADA é enviado aqui.
routerAdd(
  'GET',
  '/backend/v1/fiscal/enviar-nota/pdf-base64',
  (e) => {
    function slugNomeArquivo(numeroFatura, ref, tipo) {
      const numero = String(numeroFatura || '').replace(/[^0-9]/g, '') || 'nota'
      const refLimpa = String(ref || '').replace(/[^A-Za-z0-9._-]/g, '')
      return (tipo === 'servico' ? 'NFSe-' : 'NFe-') + (refLimpa || numero) + '.pdf'
    }

    function obterPdfDaNota(fs, invoice, refsProvedor) {
      const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (!token) {
        throw new Error(
          'Token Focus NÃO configurado para o ambiente ' +
            (isProducao ? 'producao' : 'homologacao'),
        )
      }
      let basic = ''
      const authStr = token + ':'
      if (typeof btoa === 'function') basic = btoa(authStr)
      else basic = Buffer.from(authStr).toString('base64')
      const authHeader = 'Basic ' + basic

      let ultimoStatus = 0
      for (let r = 0; r < refsProvedor.length; r++) {
        const ref = refsProvedor[r]
        const isServico = ref.indexOf('_SRV_') >= 0 || ref.indexOf('NFS') >= 0
        const candidatos = isServico
          ? [
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
            ]
          : [
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfes/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.pdf',
            ]
        for (let c = 0; c < candidatos.length; c++) {
          try {
            const res = $http.send({
              url: candidatos[c],
              method: 'GET',
              headers: { Authorization: authHeader },
              timeout: 25,
            })
            ultimoStatus = res.statusCode
            if (res.statusCode === 200 && res.raw) {
              const head = String(res.raw).substring(0, 100)
              if (head.indexOf('%PDF') >= 0) {
                return {
                  bytes: res.raw,
                  nome: slugNomeArquivo(
                    invoice.getString('numero'),
                    ref,
                    isServico ? 'servico' : 'produto',
                  ),
                  tipo: isServico ? 'servico' : 'produto',
                }
              }
            }
          } catch (_) {
            ultimoStatus = -1
          }
        }
      }
      throw new Error(
        'PDF da nota não obtido da Focus (último status ' +
          ultimoStatus +
          ') p/ ref ' +
          refsProvedor.join(','),
      )
    }

    const q = e.requestInfo().query || {}
    const invoiceId = String(q.invoice_id || '')
    if (!invoiceId) {
      e.json(200, { valido: false, erro: 'invoice_id obrigatório' })
      return
    }
    const db = $app.db()
    let invoice = null
    try {
      invoice = db.findRecordById('invoices', invoiceId)
    } catch (_) {}
    if (!invoice) {
      e.json(200, { valido: false, erro: 'Fatura não encontrada' })
      return
    }
    const refs = String(invoice.getString('numero_provedor') || '')
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)
    if (!refs.length) {
      e.json(200, { valido: false, erro: 'Fatura sem nota autorizada (sem numero_provedor)' })
      return
    }
    let fs = null
    try {
      fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      e.json(200, { valido: false, erro: 'fiscal_settings ausente' })
      return
    }
    try {
      const pdf = obterPdfDaNota(fs, invoice, refs)
      let b64 = ''
      if (typeof btoa === 'function') b64 = btoa(String(pdf.bytes))
      else b64 = Buffer.from(pdf.bytes).toString('base64')
      e.json(200, {
        valido: true,
        base64: b64,
        nome: pdf.nome,
        tamanho: String(pdf.bytes).length,
        tipo: pdf.tipo,
      })
    } catch (er) {
      e.json(200, { valido: false, erro: er && er.message ? er.message : String(er) })
    }
  },
  $apis.requireAuth(),
)
