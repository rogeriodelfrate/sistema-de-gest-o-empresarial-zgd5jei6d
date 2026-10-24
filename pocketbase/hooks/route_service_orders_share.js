// pocketbase/hooks/route_service_orders_share.js
// Rota para envio de Ordem de Serviço por E-mail via SMTP corporativo (Google Workspace)
// com diagnóstico de erros idêntico ao de propostas comerciais (v0.0.337/338/339).

routerAdd(
  'POST',
  '/backend/v1/service-orders/send-email',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const orderId = body.order_id
      const recipientEmail = (body.recipient_email || '').trim()
      const showPrices = Boolean(body.show_prices)

      if (!orderId) {
        return e.json(400, { ok: false, error: 'ID da ordem de serviço é obrigatório.' })
      }

      let order = null
      try {
        order = $app.findRecordById('service_orders', orderId)
      } catch (_) {
        return e.json(404, { ok: false, error: 'Ordem de serviço não encontrada.' })
      }

      // Buscar cliente vinculado
      let customer = null
      const customerId = order.getString('cliente')
      if (customerId) {
        try {
          customer = $app.findRecordById('customers', customerId)
        } catch (_) {}
      }

      const targetEmail = recipientEmail || (customer ? customer.getString('email') : '')
      if (!targetEmail) {
        return e.json(400, {
          ok: false,
          error:
            'E-mail do destinatário não informado e o cliente da OS não possui e-mail cadastrado.',
        })
      }

      // Buscar dados da empresa para remetente e assinatura
      let company = null
      try {
        company = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      } catch (_) {}

      const companyName = company
        ? company.getString('nome') || 'RD ENGENHARIA E SEGURANÇA'
        : 'RD ENGENHARIA E SEGURANÇA'

      const orderNum = order.getString('numero') || 'OS'
      const statusStr = order.getString('status') || 'Aberta'
      const statusConclusao = order.getString('status_conclusao') || ''
      const descricaoOS = order.getString('descricao') || 'Atendimento técnico em campo'
      const relatorioAtividade = order.getString('relatorio_atividade') || ''
      const valorTotal = order.getFloat('valor_total') || 0
      const valorFmt = 'R$ ' + valorTotal.toFixed(2).replace('.', ',')

      const customSubject = (body.subject || '').trim()
      const customMessage = (body.message || '').trim()

      const subject = customSubject || `Ordem de Serviço ${orderNum} - ${companyName}`
      const clientGreetingName = customer
        ? customer.getString('nome_razao') || customer.getString('nome_fantasia') || 'Cliente'
        : 'Prezado(a)'

      let customMessageBlock = ''
      if (customMessage) {
        const safeMsg = customMessage.replace(/\n/g, '<br/>')
        customMessageBlock = `
          <div style="background-color: #f1f5f9; border-left: 4px solid #0284c7; padding: 12px 14px; margin: 16px 0; border-radius: 4px; font-size: 13px; line-height: 1.6; color: #334155;">
            ${safeMsg}
          </div>
        `
      }

      let relatorioBlock = ''
      if (relatorioAtividade) {
        const safeRel = relatorioAtividade.replace(/\n/g, '<br/>')
        relatorioBlock = `
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 14px; margin: 16px 0; border-radius: 6px;">
            <p style="margin: 0 0 6px; font-size: 11px; font-weight: bold; text-transform: uppercase; color: #64748b;">Relatório das Atividades:</p>
            <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #1e293b;">${safeRel}</p>
          </div>
        `
      }

      let valoresBlock = ''
      if (showPrices && valorTotal > 0) {
        valoresBlock = `
          <div style="background-color: #f8fafc; border-left: 4px solid #0d9488; padding: 14px 16px; margin: 18px 0; border-radius: 4px;">
            <p style="margin: 0; font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Valor Total dos Serviços e Itens:</p>
            <p style="margin: 4px 0 0; font-size: 20px; font-weight: bold; color: #0f172a;">${valorFmt}</p>
          </div>
        `
      }

      const htmlContent = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
          <div style="border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 18px;">
            <h2 style="color: #0f172a; margin: 0; font-size: 18px;">${companyName}</h2>
            <p style="font-size: 13px; color: #64748b; margin: 4px 0 0;">Ordem de Serviço Técnica: <strong>${orderNum}</strong></p>
          </div>
          
          <p style="font-size: 14px; margin: 0 0 12px;">Olá <strong>${clientGreetingName}</strong>,</p>
          <p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 16px;">
            Encaminhamos o registro formal da Ordem de Serviço <strong>${orderNum}</strong> referente aos atendimentos e manutenções técnicas realizadas em sua unidade.
          </p>

          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 14px; margin: 12px 0; border-radius: 6px; font-size: 13px; color: #334155;">
            <p style="margin: 0 0 4px;"><strong>Finalidade:</strong> ${descricaoOS}</p>
            <p style="margin: 0 0 4px;"><strong>Status:</strong> ${statusStr} ${statusConclusao ? `(${statusConclusao})` : ''}</p>
          </div>

          ${customMessageBlock}
          ${relatorioBlock}
          ${valoresBlock}

          <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 18px 0 0;">
            O documento oficial completo e timbrado com o termo de entrega técnica está disponível para consulta. Em caso de dúvidas, nossa equipe técnica está à disposição.
          </p>

          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">
            Esta mensagem foi gerada automaticamente pelo sistema da ${companyName}.
          </p>
        </div>
      `

      let mailSent = false
      let mailError = ''
      let friendlyError = ''

      const diagnoseSmtpError = (rawErr) => {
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
          lower.includes('gmailerror')
        ) {
          return 'Autenticação SMTP recusada pelo Google Workspace (Erro 535 / Credenciais Inválidas). A Senha de App informada expirou ou foi revogada. Acesse https://myaccount.google.com/apppasswords, gere uma nova Senha de App de 16 caracteres (sem espaços), cole no campo "Senha de App" em Configurações > E-mail e clique em Salvar.'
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
          return 'Falha na negociação de segurança TLS/SSL com o Google SMTP. Verifique a combinação de porta e segurança em Configurações > E-mail (porta 587 requer TLS; porta 465 requer SSL).'
        }

        if (
          lower.includes('550') ||
          lower.includes('mailbox unavailable') ||
          lower.includes('relay')
        ) {
          return `O servidor SMTP recusou o envio para o endereço "${targetEmail}". Verifique se o e-mail do destinatário existe ou se o domínio possui restrições de relay.`
        }

        if (
          lower.includes('quota') ||
          lower.includes('limit exceeded') ||
          lower.includes('too many')
        ) {
          return 'Limite de envios diários do Google Workspace atingido para a conta remetente. Aguarde a renovação da cota do Google ou use outra conta remetente.'
        }

        return `Falha no envio via servidor SMTP: ${str}`
      }

      // Verifica configuração SMTP
      let customSmtp = null
      let emailRec = null
      try {
        emailRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        if (
          emailRec &&
          emailRec.getString('host') &&
          emailRec.getString('username') &&
          emailRec.getString('password')
        ) {
          const rawPassword = emailRec.getString('password') || ''
          customSmtp = {
            host: (emailRec.getString('host') || '').trim(),
            port: emailRec.getInt('port') || 587,
            username: (emailRec.getString('username') || '').trim(),
            password: rawPassword.replace(/\s+/g, ''),
            security: (emailRec.getString('security') || 'TLS').toUpperCase(),
            senderName: (emailRec.getString('sender_name') || '').trim(),
            senderEmail: (emailRec.getString('sender_email') || '').trim(),
            active: emailRec.getBool('active'),
          }
        }
      } catch (_) {}

      if (!customSmtp) {
        mailError = 'SMTP não configurado no sistema.'
        friendlyError =
          'Servidor SMTP corporativo não configurado. Acesse Configurações > E-mail (SMTP) para configurar as credenciais do Google Workspace com a Senha de App de 16 caracteres.'
      } else if (!customSmtp.active) {
        mailError = 'Serviço SMTP desativado.'
        friendlyError =
          'O envio de e-mails via SMTP próprio está desativado no sistema. Acesse Configurações > E-mail (SMTP), ative a chave "Serviço ativo" e salve.'
      } else {
        const originalSettings = $app.settings().clone()

        try {
          const appSet = $app.settings()
          appSet.smtp.enabled = true
          appSet.smtp.host = customSmtp.host
          appSet.smtp.port = customSmtp.port
          appSet.smtp.username = customSmtp.username
          appSet.smtp.password = customSmtp.password
          appSet.smtp.authMethod = 'PLAIN'
          appSet.smtp.tls = customSmtp.security === 'SSL' || customSmtp.port === 465
          if (customSmtp.senderEmail) appSet.meta.senderAddress = customSmtp.senderEmail
          if (customSmtp.senderName) appSet.meta.senderName = customSmtp.senderName

          const mailClient = $app.newMailClient()
          const meta = $app.settings().meta || {}
          const senderAddress = customSmtp.senderEmail || meta.senderAddress || customSmtp.username
          const senderName = customSmtp.senderName || meta.senderName || companyName

          const message = new MailerMessage({
            from: {
              address: senderAddress,
              name: senderName,
            },
            to: [{ address: targetEmail }],
            subject: subject,
            html: htmlContent,
          })

          mailClient.send(message)
          mailSent = true
        } catch (sendErr) {
          mailError = String(sendErr)
          friendlyError = diagnoseSmtpError(mailError)
          console.warn('[service-orders/send-email] Falha ao enviar via mailClient:', sendErr)

          if (emailRec) {
            try {
              emailRec.set('last_test_at', new Date().toISOString())
              emailRec.set('last_test_status', 'falha')
              emailRec.set('last_test_message', friendlyError || mailError)
              $app.save(emailRec)
            } catch (errSync) {
              console.warn(
                '[service-orders/send-email] Erro ao sincronizar status em email_settings:',
                errSync,
              )
            }
          }
        } finally {
          if (originalSettings) {
            $app.settings().merge(originalSettings)
          }
        }
      }

      // Se falhou o envio, retorna 400 com diagnóstico
      if (!mailSent) {
        return e.json(400, {
          ok: false,
          sent: false,
          recipient: targetEmail,
          error: friendlyError || mailError,
          raw_error: mailError || null,
          message: friendlyError || `Falha no envio via SMTP: ${mailError}`,
        })
      }

      return e.json(200, {
        ok: true,
        sent: true,
        recipient: targetEmail,
        error: null,
        message: `E-mail da Ordem de Serviço ${orderNum} enviado com sucesso para ${targetEmail}!`,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro ao processar envio de e-mail da OS: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
