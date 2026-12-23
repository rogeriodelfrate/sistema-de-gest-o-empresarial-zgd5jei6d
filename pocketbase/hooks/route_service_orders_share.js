// Envio da OS por e-mail, com o PDF anexado, pela conta Gmail do PRÓPRIO usuário logado.
// Usa as capabilities do conector Gmail (modo "users' own") — nada de OAuth artesanal
// ou segredos SKIP_CONNECTORS_*; o token fica no servidor (Skip Cloud).
//
// Rota: POST /api/os/share/email
// Body: { os_id, to, subject, body, file_name, pdf_base64 }
//
// Isolado de propósito: NÃO toca em emissão, espelho, valores ou hooks fiscais.
routerAdd(
  'POST',
  '/api/os/share/email',
  (e) => {
    const info = $require.recordAuth(e)
    const user = info.auth
    if (!user) {
      return e.json(401, { ok: false, error: 'Sessão expirada. Faça login novamente.' })
    }

    const body = (() => {
      try {
        return e.requestInfo().body
      } catch (err) {
        return null
      }
    })()
    if (!body || typeof body !== 'object') {
      return e.json(400, { ok: false, error: 'Corpo da requisição inválido.' })
    }

    const osId = String(body.os_id || '')
    const to = String(body.to || '').trim()
    const subject = String(body.subject || '').trim()
    const textBody = String(body.body || '').trim()
    const fileName = String(body.file_name || 'ordem-servico.pdf')
    const pdfBase64 = String(body.pdf_base64 || '')

    if (!osId) return e.json(400, { ok: false, error: 'OS não informada.' })
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return e.json(400, { ok: false, error: 'E-mail do destinatário inválido.' })
    }
    if (!subject) return e.json(400, { ok: false, error: 'Assunto obrigatório.' })
    if (!pdfBase64) return e.json(400, { ok: false, error: 'PDF não recebido.' })

    // Confere que a OS existe (e está acessível ao usuário logado — regra da coleção)
    let osRecord = null
    try {
      osRecord = $app.findRecordById('service_orders', osId)
    } catch (err) {
      return e.json(404, { ok: false, error: 'Ordem de Serviço não encontrada.' })
    }
    if (!osRecord) {
      return e.json(404, { ok: false, error: 'Ordem de Serviço não encontrada.' })
    }

    // Conector Gmail do PRÓPRIO usuário (users' own) — falha clara se não conectado.
    let gmail = null
    try {
      gmail = $connectors.asUser(user, 'gmail')
    } catch (err) {
      return e.json(400, {
        ok: false,
        error: 'Conecte sua conta Gmail para enviar o e-mail.',
        needsConnect: true,
      })
    }
    if (!gmail) {
      return e.json(400, {
        ok: false,
        error: 'Conecte sua conta Gmail para enviar o e-mail.',
        needsConnect: true,
      })
    }

    const attachment = {
      filename: fileName,
      content: pdfBase64,
      encoding: 'base64',
      contentType: 'application/pdf',
    }

    let result = null
    try {
      result = gmail.execute('GMAIL_SEND_EMAIL', {
        to: [to],
        subject: subject,
        body: textBody,
        content_type: 'text/plain',
        attachments: [attachment],
      })
    } catch (err) {
      console.error('[OS_SHARE_EMAIL] Erro ao executar conector Gmail:', err)
      return e.json(502, {
        ok: false,
        error: 'Falha ao falar com o Gmail: ' + (err && err.message ? err.message : String(err)),
      })
    }

    if (!result || typeof result !== 'object') {
      return e.json(502, { ok: false, error: 'Resposta inesperada do conector Gmail.' })
    }

    if (result.ok === false) {
      const errMsg = typeof result.error === 'string' ? result.error : 'Erro do provedor.'
      console.error('[OS_SHARE_EMAIL] Gmail recusou o envio:', errMsg)
      return e.json(502, { ok: false, error: 'Gmail recusou o envio: ' + errMsg })
    }

    const data = result.data || {}
    const messageId =
      data && typeof data === 'object' && typeof data.id === 'string' ? data.id : undefined
    const threadId =
      data && typeof data === 'object' && typeof data.threadId === 'string'
        ? data.threadId
        : undefined

    console.log(
      '[OS_SHARE_EMAIL] E-mail da OS ' +
        osId +
        ' enviado para ' +
        to +
        ' pelo usuário ' +
        user.id +
        (messageId ? ' (id ' + messageId + ')' : ''),
    )

    return e.json(200, { ok: true, messageId: messageId, threadId: threadId })
  },
  $require.recordAuth,
)
