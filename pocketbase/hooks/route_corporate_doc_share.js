// pocketbase/hooks/route_corporate_doc_share.js
// Compartilhamento de Documentos Corporativos (Administrativo > Documentos):
//   - WhatsApp: feito no FRONTEND (link wa.me pronto, sem integração) — nada aqui.
//   - E-mail: envio REAL pelo SMTP corporativo já configurado em email_settings
//     (Google Workspace), reutilizando a mesma infraestrutura de
//     route_service_orders_share.js / cron_cnh_reminders.js. Sem banco novo.
// Body: { titulo, link, destinatario, assunto?, mensagem? } — link validado
// contra a allowlist de hosts do Drive, pois o texto via para o e-mail.
// Funções utilitárias inline no callback (scoping de VM pool do PocketBase).

routerAdd(
  'POST',
  '/backend/v1/corporate/share-email',
  (e) => {
    try {
      // Allowlist de hosts permitidos no link (somente Google Drive)
      var HOSTS_DRIVE_PERMITIDOS = ['drive.google.com', 'docs.google.com']

      function fnHostPermitido(url) {
        var m = String(url || '')
          .trim()
          .match(/^https:\/\/([^\/?#]+)/i)
        if (!m) return false
        var host = m[1].toLowerCase()
        for (var i = 0; i < HOSTS_DRIVE_PERMITIDOS.length; i++) {
          if (
            host === HOSTS_DRIVE_PERMITIDOS[i] ||
            host.indexOf('.' + HOSTS_DRIVE_PERMITIDOS[i]) >= 0
          ) {
            return true
          }
        }
        return false
      }

      function fnEscapeHtml(s) {
        return String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;')
      }

      function fnDiagnosticoSmtp(rawErr, destinatario) {
        var str = String(rawErr || '')
        var lower = str.toLowerCase()
        if (
          lower.indexOf('535') >= 0 ||
          lower.indexOf('534') >= 0 ||
          lower.indexOf('authentication failed') >= 0 ||
          lower.indexOf('bad credentials') >= 0 ||
          lower.indexOf('username and password not accepted') >= 0
        ) {
          return 'Autenticação SMTP recusada pelo Google Workspace (Erro 535 / credenciais inválidas). A Senha de App informada expirou ou foi revogada. Gere uma nova Senha de App de 16 caracteres em https://myaccount.google.com/apppasswords e salve em Configurações > E-mail.'
        }
        if (
          lower.indexOf('connection refused') >= 0 ||
          lower.indexOf('dial tcp') >= 0 ||
          lower.indexOf('i/o timeout') >= 0 ||
          lower.indexOf('no route to host') >= 0
        ) {
          return 'Conexão recusada ou tempo esgotado com o servidor SMTP. Verifique a porta (587 TLS ou 465 SSL) em Configurações > E-mail.'
        }
        if (
          lower.indexOf('certificate') >= 0 ||
          lower.indexOf('tls') >= 0 ||
          lower.indexOf('ssl') >= 0
        ) {
          return 'Falha na negociação de segurança TLS/SSL com o servidor SMTP. Verifique a combinação de porta e segurança em Configurações > E-mail.'
        }
        if (lower.indexOf('550') >= 0 || lower.indexOf('mailbox unavailable') >= 0) {
          return (
            'O servidor SMTP recusou o envio para "' +
            destinatario +
            '". Verifique se o endereço existe.'
          )
        }
        return 'Falha no envio via servidor SMTP: ' + str
      }

      var body = e.requestInfo().body || {}
      var titulo = String(body.titulo || '').trim()
      var link = String(body.link || '').trim()
      var destinatario = String(body.destinatario || '')
        .trim()
        .toLowerCase()
      var assunto = String(body.assunto || '').trim()
      var mensagem = String(body.mensagem || '').trim()

      if (!titulo) {
        return e.json(400, { ok: false, error: 'Nome do documento é obrigatório.' })
      }
      if (titulo.length > 300) titulo = titulo.substring(0, 300)
      if (!link || !fnHostPermitido(link)) {
        return e.json(400, {
          ok: false,
          error: 'Link do documento inválido ou fora da allowlist (somente Google Drive).',
        })
      }
      if (link.length > 600) {
        return e.json(400, { ok: false, error: 'Link do documento excede o tamanho permitido.' })
      }
      // Validação simples de formato de e-mail do destinatário
      if (
        !destinatario ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(destinatario) ||
        destinatario.length > 254
      ) {
        return e.json(400, { ok: false, error: 'Informe um e-mail de destinatário válido.' })
      }

      // SMTP corporativo (mesma infraestrutura das automações existentes)
      var smtp = null
      try {
        var emailRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        if (
          emailRec &&
          emailRec.getString('host') &&
          emailRec.getString('username') &&
          emailRec.getString('password') &&
          emailRec.getBool('active')
        ) {
          smtp = {
            host: emailRec.getString('host').trim(),
            port: emailRec.getInt('port') || 587,
            username: emailRec.getString('username').trim(),
            password: emailRec.getString('password').replace(/\s+/g, ''),
            security: (emailRec.getString('security') || 'TLS').toUpperCase(),
            senderName: (emailRec.getString('sender_name') || '').trim(),
            senderEmail: (emailRec.getString('sender_email') || '').trim(),
          }
        }
      } catch (_) {}

      if (!smtp) {
        return e.json(400, {
          ok: false,
          error:
            'Servidor SMTP corporativo não configurado ou desativado. Acesse Configurações > E-mail (SMTP), configure as credenciais do Google Workspace (Senha de App de 16 caracteres) e ative o serviço.',
        })
      }

      var assuntoFinal = assunto || 'Documento: ' + titulo

      var html =
        '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">' +
        '<div style="border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 18px;">' +
        '<h2 style="color: #0f172a; margin: 0; font-size: 18px;">Documento Corporativo</h2>' +
        '<p style="font-size: 13px; color: #64748b; margin: 4px 0 0;">Encaminhado pelo Sistema de Gestão da RD ENGENHARIA E SEGURANÇA</p>' +
        '</div>' +
        '<p style="font-size: 14px; margin: 0 0 12px;">Olá,</p>' +
        (mensagem
          ? '<div style="background-color: #f1f5f9; border-left: 4px solid #0284c7; padding: 12px 14px; margin: 16px 0; border-radius: 4px; font-size: 13px; line-height: 1.6; color: #334155;">' +
            fnEscapeHtml(mensagem).replace(/\n/g, '<br/>') +
            '</div>'
          : '') +
        '<p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 16px;">Segue o documento <strong>' +
        fnEscapeHtml(titulo) +
        '</strong> para visualização:</p>' +
        '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 14px; margin: 12px 0; border-radius: 6px; font-size: 13px; color: #334155;">' +
        '<p style="margin: 0 0 4px;"><strong>Documento:</strong> ' +
        fnEscapeHtml(titulo) +
        '</p>' +
        '<p style="margin: 0;"><strong>Link para visualização no Google Drive:</strong><br/>' +
        '<a href="' +
        fnEscapeHtml(link) +
        '" style="color: #0f766e; word-break: break-all;">' +
        fnEscapeHtml(link) +
        '</a></p>' +
        '</div>' +
        '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />' +
        '<p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">Esta mensagem foi gerada automaticamente pelo sistema de gestão empresarial.</p>' +
        '</div>'

      var mailEnviado = false
      var mailErro = ''
      var diagnostico = ''
      var originalSettings = $app.settings().clone()
      try {
        var appSet = $app.settings()
        appSet.smtp.enabled = true
        appSet.smtp.host = smtp.host
        appSet.smtp.port = smtp.port
        appSet.smtp.username = smtp.username
        appSet.smtp.password = smtp.password
        appSet.smtp.authMethod = 'PLAIN'
        appSet.smtp.tls = smtp.security === 'SSL' || smtp.port === 465
        if (smtp.senderEmail) appSet.meta.senderAddress = smtp.senderEmail
        if (smtp.senderName) appSet.meta.senderName = smtp.senderName

        var meta = $app.settings().meta || {}
        var mailClient = $app.newMailClient()
        var message = new MailerMessage({
          from: {
            address: smtp.senderEmail || meta.senderAddress || smtp.username,
            name: smtp.senderName || 'RD ENGENHARIA E SEGURANÇA',
          },
          to: [{ address: destinatario }],
          subject: assuntoFinal,
          html: html,
        })
        mailClient.send(message)
        mailEnviado = true
      } catch (sendErr) {
        mailErro = String(sendErr)
        diagnostico = fnDiagnosticoSmtp(mailErro, destinatario)
        console.warn(
          '[corporate/share-email] Falha ao enviar e-mail para ' + destinatario + ': ' + mailErro,
        )
      } finally {
        $app.settings().merge(originalSettings)
      }

      if (!mailEnviado) {
        return e.json(400, {
          ok: false,
          sent: false,
          destinatario: destinatario,
          error: diagnostico || mailErro,
          raw_error: mailErro || null,
          message: diagnostico || 'Falha no envio via SMTP: ' + mailErro,
        })
      }

      console.log(
        '[corporate/share-email] E-mail enviado: subject="' +
          assuntoFinal +
          '" destinatario=' +
          destinatario,
      )
      return e.json(200, {
        ok: true,
        sent: true,
        destinatario: destinatario,
        error: null,
        message:
          'E-mail com o documento "' + titulo + '" enviado com sucesso para ' + destinatario + '!',
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro ao processar o envio do documento por e-mail: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
