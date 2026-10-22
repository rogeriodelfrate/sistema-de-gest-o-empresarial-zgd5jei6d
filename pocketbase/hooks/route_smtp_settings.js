// pocketbase/hooks/route_smtp_settings.js
// Gestão de SMTP personalizado (ex: Google Workspace / Gmail) e envio de teste

// 1. Rota GET: Obter status e dados públicos do SMTP (sem expor a senha)
routerAdd(
  'GET',
  '/backend/v1/settings/smtp',
  (e) => {
    try {
      let rec = null
      try {
        rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {}

      if (!rec) {
        return e.json(200, {
          ok: true,
          configured: false,
          active: false,
          host: 'smtp.gmail.com',
          port: 587,
          username: '',
          has_password: false,
          sender_name: 'RD ENGENHARIA E SEGURANÇA',
          sender_email: '',
          security: 'TLS',
          last_test_at: '',
          last_test_status: '',
          last_test_message: '',
        })
      }

      const pass = rec.getString('password') || ''
      return e.json(200, {
        ok: true,
        configured: Boolean(rec.getString('username')),
        active: rec.getBool('active'),
        host: rec.getString('host') || 'smtp.gmail.com',
        port: rec.getInt('port') || 587,
        username: rec.getString('username') || '',
        has_password: pass.length > 0,
        sender_name: rec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA',
        sender_email: rec.getString('sender_email') || '',
        notification_emails: rec.getString('notification_emails') || '',
        security: rec.getString('security') || 'TLS',
        last_test_at: rec.getString('last_test_at') || '',
        last_test_status: rec.getString('last_test_status') || '',
        last_test_message: rec.getString('last_test_message') || '',
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro ao carregar configurações SMTP: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// 2. Rota POST: Salvar configurações de SMTP
routerAdd(
  'POST',
  '/backend/v1/settings/smtp',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      let rec = null
      try {
        rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {
        const col = $app.findCollectionByNameOrId('email_settings')
        rec = new Record(col)
        rec.set('singleton_key', 'only')
      }

      if (body.host !== undefined) rec.set('host', String(body.host || '').trim())
      if (body.port !== undefined) {
        const p = parseInt(body.port, 10)
        rec.set('port', isNaN(p) ? 587 : p)
      }
      if (body.username !== undefined) rec.set('username', String(body.username || '').trim())

      // Se a senha for enviada com conteúdo, atualiza; se vier string vazia ou undefined, preserva a senha existente
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        // Remove eventuais espaços (senhas de app do Google vêm com 4 grupos de 4 chars separados por espaço)
        const cleanPassword = body.password.replace(/\s+/g, '')
        rec.set('password', cleanPassword)
      }

      if (body.sender_name !== undefined)
        rec.set('sender_name', String(body.sender_name || '').trim())
      if (body.sender_email !== undefined)
        rec.set('sender_email', String(body.sender_email || '').trim())
      if (body.notification_emails !== undefined)
        rec.set('notification_emails', String(body.notification_emails || '').trim())

      if (body.security !== undefined) {
        const sec = String(body.security || 'TLS').toUpperCase()
        if (sec === 'SSL' || sec === 'NONE') {
          rec.set('security', sec)
        } else {
          rec.set('security', 'TLS')
        }
      }

      // SALVAGUARDA DE PERSISTÊNCIA DO FLAG ACTIVE:
      // O flag 'active' só deve ser alterado se for expressamente fornecido no payload.
      // Se body.active for boolean explícito, atualiza. Se vier undefined ou null,
      // NUNCA reseta o flag existente no banco.
      if (body.active !== undefined && body.active !== null) {
        rec.set('active', Boolean(body.active))
      }

      $app.save(rec)

      const pass = rec.getString('password') || ''
      return e.json(200, {
        ok: true,
        message: 'Configurações de SMTP salvas com sucesso!',
        data: {
          active: rec.getBool('active'),
          host: rec.getString('host'),
          port: rec.getInt('port'),
          username: rec.getString('username'),
          has_password: pass.length > 0,
          sender_name: rec.getString('sender_name'),
          sender_email: rec.getString('sender_email'),
          notification_emails: rec.getString('notification_emails'),
          security: rec.getString('security'),
        },
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro ao salvar configurações SMTP: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// 3. Rota POST: Testar envio de e-mail via SMTP
routerAdd(
  'POST',
  '/backend/v1/settings/smtp/test',
  (e) => {
    // Helper inline para traduzir erros comuns de SMTP
    const formatFriendlyError = (rawErr) => {
      const str = String(rawErr || '')
      const lower = str.toLowerCase()

      if (
        lower.includes('535') ||
        lower.includes('534') ||
        lower.includes('5.7.8') ||
        lower.includes('authentication failed') ||
        lower.includes('bad credentials') ||
        lower.includes('username and password not accepted') ||
        lower.includes('invalid credentials') ||
        lower.includes('smtpinvalidcredentials') ||
        lower.includes('ev0.6.7.00') ||
        lower.includes('gmailerror') ||
        lower.includes('password')
      ) {
        return 'Autenticação SMTP recusada pelo Google Workspace (Erro 535 / Credenciais Inválidas). O Gmail não aceita mais a senha comum da conta: gere uma nova "Senha de App" de 16 caracteres em myaccount.google.com/apppasswords (sem espaços), cole no campo Senha de App e salve.'
      }

      if (
        lower.includes('connection refused') ||
        lower.includes('dial tcp') ||
        lower.includes('i/o timeout') ||
        lower.includes('no route to host') ||
        lower.includes('network is unreachable')
      ) {
        return 'Conexão recusada ou tempo esgotado com o servidor SMTP (smtp.gmail.com). Verifique a porta (587 para TLS ou 465 para SSL) em Configurações > E-mail.'
      }

      if (
        lower.includes('certificate') ||
        lower.includes('tls') ||
        lower.includes('ssl') ||
        lower.includes('handshake')
      ) {
        return 'Falha na negociação de segurança TLS/SSL com o Google SMTP: verifique a combinação de porta e segurança (porta 587 requer TLS; porta 465 requer SSL Direto).'
      }

      if (
        lower.includes('550') ||
        lower.includes('mailbox unavailable') ||
        lower.includes('relay')
      ) {
        return (
          'Servidor SMTP recusou o envio: o endereço de remetente ou destinatário foi rejeitado pelo Google Workspace (' +
          str +
          '). Certifique-se de que o remetente pertence ao domínio verificado da sua conta.'
        )
      }

      if (
        lower.includes('quota') ||
        lower.includes('limit exceeded') ||
        lower.includes('too many')
      ) {
        return 'Limite diário de disparos SMTP do Google Workspace atingido para este remetente. Aguarde a renovação da cota diária.'
      }

      return 'Falha no envio de e-mail via servidor SMTP: ' + str
    }

    try {
      const body = e.requestInfo().body || {}
      const targetEmail = (body.target_email || body.email || '').trim()

      if (!targetEmail || !targetEmail.includes('@')) {
        return e.json(400, {
          ok: false,
          error: 'E-mail de destino inválido para o teste. Informe um endereço completo.',
        })
      }

      // Lê a configuração salva no banco
      let rec = null
      try {
        rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, {
          ok: false,
          error: 'Nenhuma configuração SMTP encontrada. Cadastre e salve os dados primeiro.',
        })
      }

      // SALVAGUARDA DE PRESERVAÇÃO: O teste NUNCA deve alterar ou resetar o flag 'active'.
      const currentActiveFlag = rec.getBool('active')

      // Permite testar com dados enviados no body (ex: nova senha antes de salvar) ou salva
      const host = ((body.host !== undefined ? body.host : rec.getString('host')) || '').trim()
      const port = (body.port !== undefined ? parseInt(body.port, 10) : rec.getInt('port')) || 587
      const username = (
        (body.username !== undefined ? body.username : rec.getString('username')) || ''
      ).trim()

      let password = (rec.getString('password') || '').replace(/\s+/g, '')
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        password = body.password.replace(/\s+/g, '')
      }

      const security = (
        (body.security !== undefined ? body.security : rec.getString('security')) || 'TLS'
      ).toUpperCase()
      const senderName = (
        (body.sender_name !== undefined ? body.sender_name : rec.getString('sender_name')) ||
        'RD ENGENHARIA E SEGURANÇA'
      ).trim()
      const senderEmail = (
        (body.sender_email !== undefined ? body.sender_email : rec.getString('sender_email')) ||
        username
      ).trim()

      if (!host) {
        return e.json(400, {
          ok: false,
          error: 'Host do servidor SMTP não informado (ex: smtp.gmail.com).',
        })
      }
      if (!username) {
        return e.json(400, {
          ok: false,
          error: 'Usuário do servidor SMTP não informado (endereço de e-mail).',
        })
      }
      if (!password) {
        return e.json(400, {
          ok: false,
          error:
            'Senha de App não informada. Gere uma Senha de App no Google Workspace (myaccount.google.com/apppasswords) e cole no formulário.',
        })
      }

      // Salva snapshot das configurações originais do PocketBase para restauração fiel
      const originalSettings = $app.settings().clone()

      // Aplica temporariamente as credenciais SMTP no app settings
      const settings = $app.settings()
      settings.smtp.enabled = true
      settings.smtp.host = host
      settings.smtp.port = port
      settings.smtp.username = username
      settings.smtp.password = password
      settings.smtp.authMethod = 'PLAIN'
      // Se porta 465 ou SSL, força TLS
      settings.smtp.tls = security === 'SSL' || port === 465

      if (senderEmail) {
        settings.meta.senderAddress = senderEmail
      }
      if (senderName) {
        settings.meta.senderName = senderName
      }

      let testSuccess = false
      let friendlyError = ''
      let rawError = ''
      const nowIso = new Date().toISOString()

      try {
        const mailClient = $app.newMailClient()
        const message = new MailerMessage({
          from: {
            address: senderEmail || username,
            name: senderName || 'Sistema de Gestão Empresarial',
          },
          to: [{ address: targetEmail }],
          subject: 'E-mail de teste do sistema de gestão — configuração SMTP funcionando',
          html: `
            <div style="font-family: sans-serif; max-width: 580px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
              <h2 style="color: #0f172a; margin-top: 0;">Configuração de E-mail Validada com Sucesso ✅</h2>
              <p>Este é um e-mail de teste disparado pelo <strong>Sistema de Gestão Empresarial</strong>.</p>
              <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 14px; margin: 20px 0;">
                <p style="margin: 0; color: #166534; font-weight: bold; font-size: 14px;">Status: Conexão SMTP operacional!</p>
                <p style="margin: 6px 0 0; color: #15803d; font-size: 12px;">Servidor: <strong>${host}:${port}</strong> (${security})</p>
                <p style="margin: 4px 0 0; color: #15803d; font-size: 12px;">Usuário remetente: <strong>${username}</strong></p>
                <p style="margin: 4px 0 0; color: #15803d; font-size: 12px;">Data/Hora do envio: <strong>${nowIso}</strong></p>
              </div>
              <p style="font-size: 13px; color: #64748b; line-height: 1.5;">
                A partir de agora, os e-mails transacionais (envio de propostas comerciais para clientes com aprovação digital, recuperação de senhas etc.) serão entregues através da sua conta do Google Workspace.
              </p>
              <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
              <p style="font-size: 11px; color: #94a3b8; margin: 0;">
                ${senderName} • Mensagem gerada automaticamente pelo sistema.
              </p>
            </div>
          `,
        })

        mailClient.send(message)
        testSuccess = true
      } catch (sendErr) {
        rawError = String(sendErr)
        friendlyError = formatFriendlyError(rawError)
      } finally {
        // Restaura as configurações originais do app
        $app.settings().merge(originalSettings)
      }

      // Registra o resultado do teste na collection GARANTINDO que o flag 'active'
      // permaneça estritamente inalterado e preservado.
      try {
        rec.set('active', currentActiveFlag)
        rec.set('last_test_at', nowIso)
        rec.set('last_test_status', testSuccess ? 'sucesso' : 'falha')
        rec.set(
          'last_test_message',
          testSuccess
            ? `E-mail de teste enviado com sucesso para ${targetEmail}`
            : friendlyError || rawError,
        )
        $app.save(rec)
      } catch (_) {}

      if (testSuccess) {
        return e.json(200, {
          ok: true,
          message: `E-mail de teste enviado com sucesso para ${targetEmail}! A configuração do SMTP está funcionando perfeitamente.`,
          target_email: targetEmail,
          tested_at: nowIso,
        })
      } else {
        return e.json(400, {
          ok: false,
          error: friendlyError,
          raw_error: rawError,
          target_email: targetEmail,
          tested_at: nowIso,
        })
      }
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao processar teste de SMTP: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
