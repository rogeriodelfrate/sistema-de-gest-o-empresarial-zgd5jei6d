// pocketbase/hooks/route_agent_assistant.js
// Rota de chat com o Agente Nativo Skip Cloud ('erp-assistant') e rotas auxiliares de histórico e ações do assistente

routerAdd(
  'POST',
  '/backend/v1/assistant/chat',
  (e) => {
    const stream = e.requestInfo().query?.stream === 'true'
    const body = e.requestInfo().body || {}
    const userId = e.auth?.id
    if (!userId) return e.json(401, { error: 'Autenticação necessária.' })
    if (!body.message || !body.message.trim()) {
      return e.json(400, { error: 'Mensagem é obrigatória.' })
    }

    if (stream) {
      return $ai.agent('erp-assistant').chat(e, {
        user_id: userId,
        conversation_id: body.conversation_id || null,
        message: body.message,
        stream: true,
      })
    }

    try {
      const result = $ai.agent('erp-assistant').chat({
        user_id: userId,
        conversation_id: body.conversation_id || null,
        message: body.message,
      })

      return e.json(200, {
        ok: true,
        conversation_id: result.conversation_id,
        content: result.content,
        citations: result.citations || [],
        message_id: result.message_id,
      })
    } catch (err) {
      if (err instanceof SkipAiConfigError) {
        return e.json(503, {
          error: 'Assistente de IA temporariamente indisponível no Skip Cloud.',
        })
      }
      if (err instanceof SkipAiAgentsError) {
        const status = err.status || 500
        return e.json(status, {
          error: status >= 500 ? 'Erro ao processar consulta do agente.' : err.message,
        })
      }
      if (err instanceof SkipAiError) {
        const status = err.status || 502
        return e.json(status, {
          error: status >= 500 ? 'Assistente de IA temporariamente indisponível.' : err.message,
        })
      }
      return e.json(500, { error: 'Falha no assistente: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// Rota de histórico de conversas do usuário com o assistente
routerAdd(
  'GET',
  '/backend/v1/assistant/conversations',
  (e) => {
    try {
      const userId = e.auth?.id
      if (!userId) return e.json(401, { error: 'Autenticação necessária.' })
      const limit = parseInt(e.requestInfo().query?.limit || '20', 10) || 20
      const list = $ai.agent('erp-assistant').listConversations({ user_id: userId, limit })
      return e.json(200, { ok: true, conversations: list })
    } catch (err) {
      return e.json(500, { error: 'Erro ao listar conversas: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// Rota de mensagens de uma conversa
routerAdd(
  'GET',
  '/backend/v1/assistant/conversations/{convId}/messages',
  (e) => {
    try {
      const userId = e.auth?.id
      if (!userId) return e.json(401, { error: 'Autenticação necessária.' })
      const convId = e.request.pathValue('convId')
      const messages = $ai.agent('erp-assistant').listMessages({
        conversation_id: convId,
        user_id: userId,
      })
      return e.json(200, { ok: true, messages })
    } catch (err) {
      return e.json(500, { error: 'Erro ao buscar mensagens: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// Rota de envio de Proposta por E-mail usando o cliente transacional do PocketBase
routerAdd(
  'POST',
  '/backend/v1/assistant/send-proposal-email',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const proposalId = body.proposal_id
      const recipientEmail = (body.recipient_email || '').trim()

      if (!proposalId) {
        return e.json(400, { ok: false, error: 'ID da proposta é obrigatório.' })
      }

      let proposal = null
      try {
        proposal = $app.findRecordById('proposals', proposalId)
      } catch (_) {
        return e.json(404, { ok: false, error: 'Proposta não encontrada.' })
      }

      // Buscar cliente para email se não especificado
      let customer = null
      const customerId = proposal.getString('cliente')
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
            'E-mail do destinatário não informado e o cliente cadastrado não possui e-mail registrado.',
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
      const token = proposal.getString('public_token') || proposal.id
      const siteUrl =
        $os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app'
      const publicUrl = `${siteUrl}/proposta/${token}`

      const proposalNum = proposal.getString('numero') || 'Proposta'
      const valorTotal = proposal.getFloat('valor') || 0
      const valorFmt = 'R$ ' + valorTotal.toFixed(2).replace('.', ',')

      const customSubject = (body.subject || '').trim()
      const customMessage = (body.message || '').trim()

      const subject = customSubject || `Proposta Comercial ${proposalNum} - ${companyName}`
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

      const htmlContent = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
          <div style="border-bottom: 2px solid #0d9488; padding-bottom: 12px; margin-bottom: 18px;">
            <h2 style="color: #0f172a; margin: 0; font-size: 18px;">${companyName}</h2>
            <p style="font-size: 13px; color: #64748b; margin: 4px 0 0;">Proposta Comercial Oficial: <strong>${proposalNum}</strong></p>
          </div>
          
          <p style="font-size: 14px; margin: 0 0 12px;">Olá <strong>${clientGreetingName}</strong>,</p>
          <p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 16px;">
            Apresentamos nossa proposta técnica e comercial referente aos serviços e sistemas solicitados.
          </p>

          ${customMessageBlock}
          
          <div style="background-color: #f8fafc; border-left: 4px solid #0d9488; padding: 14px 16px; margin: 18px 0; border-radius: 4px;">
            <p style="margin: 0; font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Valor Total da Proposta:</p>
            <p style="margin: 4px 0 0; font-size: 22px; font-weight: bold; color: #0f172a;">${valorFmt}</p>
          </div>

          <p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 18px 0;">
            Você pode analisar todos os detalhes, escopo completo, itens discriminados, condições comerciais e <strong>Aprovar ou Recusar online com validade jurídica</strong> através do link interativo seguro abaixo:
          </p>
          
          <div style="text-align: center; margin: 26px 0;">
            <a href="${publicUrl}" style="background-color: #0d9488; color: #ffffff; padding: 13px 26px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block;">
              Acessar e Responder Proposta Online
            </a>
          </div>

          <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 20px 0 0;">
            Se o botão acima não funcionar, copie e cole este link no seu navegador:<br/>
            <a href="${publicUrl}" style="color: #0d9488; word-break: break-all;">${publicUrl}</a>
          </p>

          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">
            Esta mensagem foi gerada automaticamente pelo sistema da ${companyName}.
          </p>
        </div>
      `

      let mailSent = false
      let mailError = ''

      // Verifica se existe configuração SMTP personalizada e ativa
      let customSmtp = null
      try {
        const emailRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        if (
          emailRec &&
          emailRec.getString('host') &&
          emailRec.getString('username') &&
          emailRec.getString('password')
        ) {
          customSmtp = {
            host: (emailRec.getString('host') || '').trim(),
            port: emailRec.getInt('port') || 587,
            username: (emailRec.getString('username') || '').trim(),
            password: emailRec.getString('password') || '',
            security: (emailRec.getString('security') || 'TLS').toUpperCase(),
            senderName: (emailRec.getString('sender_name') || '').trim(),
            senderEmail: (emailRec.getString('sender_email') || '').trim(),
          }
        }
      } catch (_) {}

      const originalSettings = customSmtp ? $app.settings().clone() : null

      try {
        if (customSmtp) {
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
        }

        const mailClient = $app.newMailClient()
        const meta = $app.settings().meta || {}
        const senderAddress =
          (customSmtp && customSmtp.senderEmail) ||
          meta.senderAddress ||
          'nao-responder@rd-engseg.com'
        const senderName = (customSmtp && customSmtp.senderName) || meta.senderName || companyName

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
        console.warn('[assistant/send-proposal-email] Falha ao enviar via mailClient:', sendErr)
      } finally {
        if (originalSettings) {
          $app.settings().merge(originalSettings)
        }
      }

      // Registrar no histórico de envios de e-mail da proposta
      let historyList = []
      try {
        historyList = proposal.get('historico_envios_email') || []
        if (typeof historyList === 'string') {
          historyList = JSON.parse(historyList)
        }
      } catch (_) {
        historyList = []
      }
      if (!Array.isArray(historyList)) {
        historyList = []
      }

      const senderUser = e.auth
      const senderUserName = senderUser
        ? senderUser.getString('name') || senderUser.getString('email')
        : 'Usuário do Sistema'

      historyList.push({
        data_envio: new Date().toISOString(),
        destinatario: targetEmail,
        assunto: subject,
        enviado_por: senderUserName,
        sucesso: mailSent,
        erro: mailError || null,
      })
      proposal.set('historico_envios_email', JSON.stringify(historyList))

      // Se solicitado e envio teve sucesso, também atualiza o status da proposta para "Enviada"
      if (mailSent && body.update_status && proposal.getString('status') === 'Rascunho') {
        proposal.set('status', 'Enviada')
      }

      try {
        $app.save(proposal)
      } catch (saveErr) {
        console.warn('[send-proposal-email] Erro ao salvar histórico da proposta:', saveErr)
      }

      return e.json(200, {
        ok: mailSent,
        sent: mailSent,
        recipient: targetEmail,
        public_url: publicUrl,
        error: mailError || null,
        proposal_status: proposal.getString('status'),
        historico_envios: historyList,
        message: mailSent
          ? `E-mail enviado com sucesso para ${targetEmail} com o link de aprovação da Proposta ${proposalNum}!`
          : `O link público foi gerado (${publicUrl}), mas o envio de e-mail encontrou instabilidade: ${mailError}.`,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro ao processar envio de e-mail: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
