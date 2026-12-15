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
      function __decodeUtf8Bytes(raw) {
        try {
          if (raw === null || raw === undefined) return ''
          var arr = []
          if (raw instanceof Array) {
            arr = raw
          } else if (typeof raw.length === 'number' && typeof raw !== 'string') {
            arr = []
            for (var _i = 0; _i < raw.length; _i++) arr.push(raw[_i])
          } else {
            return String(raw)
          }
          if (arr.length === 0) return ''
          var isAscii = true
          for (var _j = 0; _j < arr.length; _j++) {
            var _b = arr[_j]
            if (typeof _b !== 'number' || _b < 0 || _b > 127) {
              isAscii = false
              break
            }
          }
          if (isAscii) return String.fromCharCode.apply(null, arr)
          var bin = ''
          for (var _k = 0; _k < arr.length; _k++) bin += String.fromCharCode(arr[_k] & 0xff)
          try {
            return decodeURIComponent(escape(bin))
          } catch (_e) {
            return bin
          }
        } catch (_e2) {
          try {
            return String.fromCharCode.apply(null, raw)
          } catch (_e3) {
            return ''
          }
        }
      }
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
      let friendlyError = ''

      // Helper para diagnosticar e traduzir erros de SMTP com instruções práticas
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

      // Verifica se existe configuração SMTP personalizada e ativa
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

      // Validação prévia da configuração SMTP
      if (!customSmtp) {
        mailError = 'SMTP não configurado no sistema.'
        friendlyError =
          'Servidor SMTP corporativo não configurado. Acesse Configurações > E-mail (SMTP) para configurar as credenciais do Google Workspace com a Senha de App de 16 caracteres.'
      } else if (!customSmtp.active) {
        mailError = 'Serviço SMTP desativado.'
        const lastSuccessAt =
          emailRec && emailRec.getString('last_test_status') === 'sucesso'
            ? emailRec.getString('last_test_at')
            : ''
        let extraInfo = ''
        if (lastSuccessAt) {
          try {
            const dt = new Date(lastSuccessAt)
            const formatted = dt.toLocaleString('pt-BR', {
              timeZone: 'America/Sao_Paulo',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
            extraInfo = ` (Seu servidor SMTP foi testado e validado com sucesso em ${formatted} — basta ligar a chave para liberar o envio imediato).`
          } catch (_) {
            extraInfo =
              ' (Seu servidor SMTP foi testado e validado com sucesso recentemente — basta ligar a chave para liberar o envio imediato).'
          }
        }
        friendlyError = `O envio de e-mails via SMTP próprio está desativado no sistema. Acesse Configurações > E-mail (SMTP), ative a chave "Serviço ativo" e salve.${extraInfo}`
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
          console.warn('[assistant/send-proposal-email] Falha ao enviar via mailClient:', sendErr)

          // REGRA DE INTEGRIDADE: Se o envio falhou (autenticação recusada ou erro de SMTP),
          // atualiza IMEDIATAMENTE email_settings para que o banner em Configurações > E-mail
          // NUNCA continue mostrando um falso "Sucesso" anterior!
          if (emailRec) {
            try {
              emailRec.set('last_test_at', new Date().toISOString())
              emailRec.set('last_test_status', 'falha')
              emailRec.set('last_test_message', friendlyError || mailError)
              $app.save(emailRec)
            } catch (errSync) {
              console.warn(
                '[send-proposal-email] Erro ao atualizar status de falha em email_settings:',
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

      // REGRA PERMANENTE: campo json historico_envios_email é gravado SEMPRE como
      // string JSON válida e sanitizada (sem caracteres de controle). Valor não-JSON
      // gravado nesse campo quebra o marshal da resposta com
      // "invalid character '\x00' ... within 'historico_envios'".
      let historyList = []
      try {
        const rawHist = proposal.get('historico_envios_email')
        if (Array.isArray(rawHist) && rawHist.length > 0 && typeof rawHist[0] === 'number') {
          // bytes crus gravados no campo json — decodifica e resgata o array
          const decoded = __decodeUtf8Bytes.apply(
            null,
            rawHist.filter((b) => b > 0),
          )
          historyList = JSON.parse(decoded)
        } else if (typeof rawHist === 'string' && rawHist.trim()) {
          historyList = JSON.parse(rawHist)
        } else if (Array.isArray(rawHist)) {
          historyList = JSON.parse(JSON.stringify(rawHist))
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
        erro: mailSent ? null : friendlyError || mailError || 'Falha no envio',
      })

      // Sanitiza strings (remove caracteres de controle como \x00 que tornam o
      // JSON inválido para o banco e para o marshal da resposta) e grava SEMPRE
      // como string JSON válida. Antes o valor Go/bytes cru ia direto para
      // proposal.set, o save falhava ("Must be a valid json value") e o campo
      // ficava corrompido — causa raiz do GoError no diagnóstico de envio.
      const sanitizeText = (v) =>
        typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') : v
      const historyLimpo = historyList
        .filter((it) => it && typeof it === 'object' && !Array.isArray(it))
        .map((it) => {
          const o = {}
          for (const k of Object.keys(it)) o[k] = sanitizeText(it[k])
          return o
        })

      try {
        proposal.set('historico_envios_email', JSON.stringify(historyLimpo))
      } catch (setErr) {
        console.warn(
          '[send-proposal-email] Falha ao montar historico_envios_email — limpando campo:',
          setErr,
        )
        try {
          proposal.set('historico_envios_email', '')
        } catch (_) {}
      }

      // REGRA PERMANENTE: o status da proposta NUNCA muda para "Enviada" se o envio falhou!
      // Só avança para "Enviada" se o disparo de e-mail teve sucesso comprovado.
      if (mailSent && body.update_status && proposal.getString('status') === 'Rascunho') {
        proposal.set('status', 'Enviada')
      }

      try {
        $app.save(proposal)
      } catch (saveErr) {
        console.warn('[send-proposal-email] Erro ao salvar histórico da proposta:', saveErr)
      }

      // Se o envio falhou, retorna HTTP 400 com diagnóstico claro e específico
      if (!mailSent) {
        return e.json(400, {
          ok: false,
          sent: false,
          recipient: targetEmail,
          public_url: publicUrl,
          error: friendlyError || mailError,
          raw_error: mailError || null,
          proposal_status: proposal.getString('status'),
          historico_envios: historyLimpo,
          message: friendlyError || `Falha no envio via SMTP: ${mailError}`,
        })
      }

      return e.json(200, {
        ok: true,
        sent: true,
        recipient: targetEmail,
        public_url: publicUrl,
        error: null,
        proposal_status: proposal.getString('status'),
        historico_envios: historyLimpo,
        message: `E-mail enviado com sucesso para ${targetEmail} com o link de aprovação da Proposta ${proposalNum}!`,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro ao processar envio de e-mail: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
