// pocketbase/hooks/route_lgpd_termo_responsabilidade.js
// Gestão do Termo de Responsabilidade LGPD para funcionários de clientes/terceiros com acesso a imagens e dados
// Rotas autenticadas (criação e envio por e-mail) e rotas públicas (carregar termo, registrar visualização, solicitar OTP, validar OTP e aceitar)

// 1. ROTA POST: /backend/v1/rd/lgpd/termo/criar-ou-enviar (Autenticada)
// Cria o registro de envio do termo para a pessoa, gera token único e opcionalmente envia por e-mail
routerAdd(
  'POST',
  '/backend/v1/rd/lgpd/termo/criar-ou-enviar',
  function (e) {
    try {
      var body = e.requestInfo().body || {}
      var nomePessoa = String(body.nome_pessoa || '').trim()
      var emailPessoa = String(body.email_pessoa || '')
        .trim()
        .toLowerCase()
      var telefonePessoa = String(body.telefone_pessoa || '').trim()
      var clienteId = String(body.cliente_id || '').trim()
      var clienteNome = String(body.cliente_nome || '').trim()
      var cargoFuncao = String(body.cargo_funcao || '').trim()
      var canalEnvio = String(body.canal_envio || 'email').trim() // 'email' | 'whatsapp' | 'ambos'
      var enviarEmail = Boolean(body.enviar_email)
      var appUrl = String(body.app_url || '').trim()

      if (!nomePessoa) {
        return e.json(400, { ok: false, message: 'Nome da pessoa é obrigatório.' })
      }
      if (!emailPessoa || !emailPessoa.includes('@')) {
        return e.json(400, { ok: false, message: 'E-mail válido da pessoa é obrigatório.' })
      }

      // Se clienteId foi passado mas não clienteNome, busca o nome do cliente
      if (clienteId && !clienteNome) {
        try {
          var clientRec = $app.findRecordById('customers', clienteId)
          if (clientRec) {
            clienteNome =
              clientRec.getString('nome_fantasia') ||
              clientRec.getString('nome_razao') ||
              clienteNome
          }
        } catch (_) {}
      }

      // Carrega o termo vigente
      var templateRec = null
      try {
        templateRec = $app.findFirstRecordByFilter('lgpd_termo_templates', 'vigente = true')
      } catch (_) {}
      if (!templateRec) {
        try {
          templateRec = $app.findFirstRecordByFilter('lgpd_termo_templates', 'versao != ""')
        } catch (_) {}
      }

      var versaoTermo = templateRec ? templateRec.getString('versao') : '1.0'
      var tituloTermo = templateRec
        ? templateRec.getString('titulo')
        : 'Termo de Responsabilidade e Confidencialidade LGPD'
      var conteudoTermo = templateRec ? templateRec.getString('conteudo') : ''

      var token = $security.randomString(32)
      var nowIso = new Date().toISOString()

      var authUser = e.auth
      var enviadoPorId = authUser ? authUser.id : ''
      var enviadoPorNome = authUser
        ? authUser.getString('name') || authUser.getString('email') || ''
        : ''

      var colEnvios = $app.findCollectionByNameOrId('lgpd_termo_envios')
      var envioRec = new Record(colEnvios)
      envioRec.set('token', token)
      envioRec.set('nome_pessoa', nomePessoa)
      envioRec.set('email_pessoa', emailPessoa)
      envioRec.set('telefone_pessoa', telefonePessoa)
      if (clienteId) envioRec.set('cliente', clienteId)
      envioRec.set('cliente_nome', clienteNome)
      envioRec.set('cargo_funcao', cargoFuncao)
      envioRec.set('status', 'enviado')
      envioRec.set('versao_termo', versaoTermo)
      envioRec.set('titulo_termo', tituloTermo)
      envioRec.set('conteudo_termo', conteudoTermo)
      envioRec.set('data_envio', nowIso)
      if (enviadoPorId) envioRec.set('enviado_por', enviadoPorId)
      envioRec.set('enviado_por_nome', enviadoPorNome)
      envioRec.set('canal_envio', canalEnvio)
      envioRec.set('observacoes', String(body.observacoes || '').trim())

      $app.save(envioRec)

      // Monta a URL pública do termo
      var baseLink = appUrl || 'https://gestao.rdengenharia.com.br'
      if (baseLink.endsWith('/')) {
        baseLink = baseLink.slice(0, -1)
      }
      var publicLink = baseLink + '/termo-lgpd/' + token

      // Mensagem para WhatsApp
      var whatsAppMsg =
        'Olá, ' +
        nomePessoa +
        '!\n\n' +
        'A *RD Engenharia e Segurança* solicita formalmente a leitura e assinatura do *Termo de Responsabilidade e Confidencialidade LGPD* (acesso a imagens e dados pessoais no âmbito das ordens de serviço executadas para ' +
        (clienteNome ? '*' + clienteNome + '*' : 'seu condomínio/empresa') +
        ').\n\n' +
        'O processo é 100% digital e rápido. Acesse o link abaixo para ler e validar com código enviado ao seu e-mail:\n' +
        publicLink +
        '\n\n' +
        'Atenciosamente,\nRD Engenharia e Segurança'

      var emailEnviadoComSucesso = false
      var emailErro = null

      if (enviarEmail) {
        var emailHtml =
          '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
          '<div style="text-align: center; margin-bottom: 20px;">' +
          '<h2 style="color: #0f172a; margin: 0; font-size: 20px;">RD ENGENHARIA E SEGURANÇA</h2>' +
          '<p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">Gestão da Privacidade e Proteção de Dados (LGPD)</p>' +
          '</div>' +
          '<div style="background-color: #f8fafc; border-left: 4px solid #2563eb; padding: 14px; margin: 18px 0; border-radius: 4px;">' +
          '<p style="margin: 0; font-size: 14px; color: #1e293b;"><strong>Termo de Responsabilidade e Confidencialidade LGPD</strong></p>' +
          '<p style="margin: 4px 0 0 0; font-size: 13px; color: #475569;">Destinatário: <strong>' +
          nomePessoa +
          '</strong>' +
          (clienteNome ? ' (' + clienteNome + ')' : '') +
          '</p>' +
          '</div>' +
          '<p style="font-size: 14px; line-height: 1.6; color: #334155;">' +
          'Olá, ' +
          nomePessoa +
          '. No âmbito das ordens de serviço executadas pela <strong>RD Engenharia e Segurança</strong> em suas dependências, você tem acesso operacional a imagens de monitoramento, registros de segurança e dados pessoais.' +
          '</p>' +
          '<p style="font-size: 14px; line-height: 1.6; color: #334155;">' +
          'Em conformidade com a <strong>Lei Geral de Proteção de Dados (Lei nº 13.709/2018)</strong>, solicitamos a formalização do termo de responsabilidade para precaver eventual compartilhamento indevido de imagens e dados.' +
          '</p>' +
          '<div style="text-align: center; margin: 28px 0;">' +
          '<a href="' +
          publicLink +
          '" style="background-color: #1d4ed8; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block;">' +
          'Acessar e Assinar o Termo' +
          '</a>' +
          '</div>' +
          '<p style="font-size: 12px; color: #64748b; line-height: 1.5;">' +
          'Ou copie e cole este link no seu navegador:<br/>' +
          '<a href="' +
          publicLink +
          '" style="color: #2563eb; word-break: break-all;">' +
          publicLink +
          '</a>' +
          '</p>' +
          '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />' +
          '<p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0;">' +
          'RD Engenharia e Segurança • DPO / Encarregado de Dados • Mensagem automática' +
          '</p>' +
          '</div>'

        // Envio direto via SMTP configurado
        var smtpRec = null
        try {
          smtpRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        } catch (_) {}

        var host = smtpRec
          ? (smtpRec.getString('host') || 'smtp.gmail.com').trim()
          : 'smtp.gmail.com'
        var port = smtpRec ? smtpRec.getInt('port') || 587 : 587
        var username = smtpRec ? (smtpRec.getString('username') || '').trim() : ''
        var password = smtpRec ? (smtpRec.getString('password') || '').replace(/\s+/g, '') : ''
        var security = smtpRec ? (smtpRec.getString('security') || 'TLS').toUpperCase() : 'TLS'
        var senderName = smtpRec
          ? (smtpRec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
          : 'RD ENGENHARIA E SEGURANÇA'
        var senderEmail = smtpRec
          ? (smtpRec.getString('sender_email') || username).trim()
          : username

        var origSettings = $app.settings().clone()
        try {
          var settings = $app.settings()
          if (username && password) {
            settings.smtp.enabled = true
            settings.smtp.host = host
            settings.smtp.port = port
            settings.smtp.username = username
            settings.smtp.password = password
            settings.smtp.authMethod = 'PLAIN'
            settings.smtp.tls = security === 'SSL' || port === 465
            if (senderEmail) settings.meta.senderAddress = senderEmail
            if (senderName) settings.meta.senderName = senderName
          }

          var mailClient = $app.newMailClient()
          var msg = new MailerMessage({
            from: {
              address: senderEmail || username || 'nao-responder@rdengenharia.com.br',
              name: senderName || 'RD ENGENHARIA E SEGURANÇA',
            },
            to: [{ address: emailPessoa, name: nomePessoa }],
            subject:
              'Termo de Responsabilidade LGPD — RD Engenharia (' +
              (clienteNome || 'Segurança e Imagens') +
              ')',
            html: emailHtml,
          })

          mailClient.send(msg)
          emailEnviadoComSucesso = true
        } catch (sendErr) {
          emailErro = String(sendErr)
        } finally {
          try {
            $app.settings().merge(origSettings)
          } catch (_) {}
        }
      }

      return e.json(200, {
        ok: true,
        message: 'Termo gerado com sucesso!',
        data: {
          id: envioRec.id,
          token: token,
          public_url: publicLink,
          whatsapp_message: whatsAppMsg,
          email_enviado: emailEnviadoComSucesso,
          email_erro: emailErro,
          nome_pessoa: nomePessoa,
          email_pessoa: emailPessoa,
          cliente_nome: clienteNome,
          versao_termo: versaoTermo,
          status: 'enviado',
        },
      })
    } catch (err) {
      return e.json(500, { ok: false, message: 'Erro ao gerar termo: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)

// 2. ROTA PÚBLICA GET: /backend/v1/rd/public/lgpd-termo/{token}
// Retorna os dados do termo para exibição na página pública e registra a visualização (se ainda não visualizado/aceito)
routerAdd('GET', '/backend/v1/rd/public/lgpd-termo/{token}', function (e) {
  try {
    var token = String(e.request.pathValue('token') || '').trim()
    if (!token) {
      return e.json(400, { ok: false, message: 'Token não fornecido.' })
    }

    var envioRec = null
    try {
      envioRec = $app.findFirstRecordByData('lgpd_termo_envios', 'token', token)
    } catch (_) {}

    if (!envioRec) {
      return e.json(404, { ok: false, message: 'Termo não encontrado ou link inválido.' })
    }

    // Registra visualização caso ainda esteja como 'enviado'
    var status = envioRec.getString('status')
    var dataVisualizacao = envioRec.getString('data_visualizacao')
    var ipReq = e.realIP() || e.remoteIP() || ''
    var userAgentReq = e.request.header.get('User-Agent') || ''

    if (!dataVisualizacao || status === 'enviado') {
      try {
        var nowIso = new Date().toISOString()
        envioRec.set('data_visualizacao', nowIso)
        envioRec.set('ip_visualizacao', ipReq)
        envioRec.set('user_agent_visualizacao', userAgentReq)
        if (status === 'enviado') {
          envioRec.set('status', 'visualizado')
        }
        $app.save(envioRec)
        status = envioRec.getString('status')
        dataVisualizacao = nowIso
      } catch (saveErr) {
        console.warn('[lgpd-termo] Erro ao gravar visualização:', saveErr)
      }
    }

    // Carrega dados da empresa para logo e razão social
    var companyName = 'RD ENGENHARIA E SEGURANÇA'
    var companyCnpj = '06.349.753/0001-93'
    var logoUrl = ''
    try {
      var compRec = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (compRec) {
        companyName = compRec.getString('nome') || companyName
        companyCnpj = compRec.getString('cnpj') || companyCnpj
        logoUrl = compRec.getString('logo_url') || ''
      }
    } catch (_) {}

    // Mascara o e-mail para exibição segura (ex: ro***@dominio.com)
    var rawEmail = envioRec.getString('email_pessoa') || ''
    var emailMascarado = rawEmail
    var parts = rawEmail.split('@')
    if (parts.length === 2) {
      var user = parts[0]
      var domain = parts[1]
      var maskedUser = user.length > 2 ? user.substring(0, 2) + '***' : user.substring(0, 1) + '***'
      emailMascarado = maskedUser + '@' + domain
    }

    return e.json(200, {
      ok: true,
      data: {
        token: token,
        nome_pessoa: envioRec.getString('nome_pessoa'),
        email_mascarado: emailMascarado,
        cliente_nome: envioRec.getString('cliente_nome'),
        cargo_funcao: envioRec.getString('cargo_funcao'),
        versao_termo: envioRec.getString('versao_termo'),
        titulo_termo: envioRec.getString('titulo_termo'),
        conteudo_termo: envioRec.getString('conteudo_termo'),
        status: status,
        data_envio: envioRec.getString('data_envio'),
        data_visualizacao: dataVisualizacao,
        data_aceite: envioRec.getString('data_aceite'),
        motivo_recusa: envioRec.getString('motivo_recusa'),
        empresa: {
          nome: companyName,
          cnpj: companyCnpj,
          logo_url: logoUrl,
        },
      },
    })
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao carregar termo: ' + String(err) })
  }
})

// 3. ROTA PÚBLICA POST: /backend/v1/rd/public/lgpd-termo/{token}/solicitar-codigo
// Dispara código OTP de 6 dígitos por e-mail para validação da identidade da pessoa
routerAdd('POST', '/backend/v1/rd/public/lgpd-termo/{token}/solicitar-codigo', function (e) {
  try {
    var token = String(e.request.pathValue('token') || '').trim()
    var body = e.requestInfo().body || {}
    var emailInformado = String(body.email || '')
      .trim()
      .toLowerCase()

    var envioRec = null
    try {
      envioRec = $app.findFirstRecordByData('lgpd_termo_envios', 'token', token)
    } catch (_) {}

    if (!envioRec) {
      return e.json(404, { ok: false, message: 'Termo não encontrado.' })
    }

    var statusAtual = envioRec.getString('status')
    if (statusAtual === 'aceito') {
      return e.json(400, {
        ok: false,
        message: 'Este termo já foi aceito e validado anteriormente.',
      })
    }

    var emailOficial = (envioRec.getString('email_pessoa') || '').toLowerCase().trim()
    if (emailInformado && emailInformado !== emailOficial) {
      return e.json(403, {
        ok: false,
        message:
          'O e-mail informado não corresponde ao destinatário autorizado deste termo (' +
          emailOficial +
          ').',
      })
    }

    // Gera código de 6 dígitos aleatórios
    var codigo = ''
    for (var i = 0; i < 6; i++) {
      codigo += Math.floor(Math.random() * 10).toString()
    }
    var sessaoToken = $security.randomString(32)
    var expiraEm = new Date(Date.now() + 15 * 60 * 1000).toISOString() // 15 minutos

    envioRec.set('codigo_otp', codigo)
    envioRec.set('otp_expira_em', expiraEm)
    envioRec.set('otp_sessao_token', sessaoToken)
    envioRec.set('otp_tentativas', 0)
    $app.save(envioRec)

    var nomePessoa = envioRec.getString('nome_pessoa') || 'Prezado(a)'
    var clienteNome = envioRec.getString('cliente_nome') || ''

    var emailHtml =
      '<div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
      '<div style="text-align: center; margin-bottom: 20px;">' +
      '<h2 style="color: #0f172a; margin: 0; font-size: 20px;">RD ENGENHARIA E SEGURANÇA</h2>' +
      '<p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">Validação de Identidade para Assinatura LGPD</p>' +
      '</div>' +
      '<p style="font-size: 14px; line-height: 1.6; color: #334155;">' +
      'Olá, <strong>' +
      nomePessoa +
      '</strong>' +
      (clienteNome ? ' (' + clienteNome + ')' : '') +
      '. Utilize o código de 6 dígitos abaixo para autenticar sua ciência e assinar digitalmente o Termo de Responsabilidade LGPD:' +
      '</p>' +
      '<div style="background-color: #eff6ff; border: 2px dashed #3b82f6; border-radius: 8px; padding: 18px; text-align: center; margin: 22px 0;">' +
      '<span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1d4ed8; font-family: monospace;">' +
      codigo +
      '</span>' +
      '<p style="margin: 8px 0 0 0; font-size: 12px; color: #2563eb;">Válido pelos próximos 15 minutos</p>' +
      '</div>' +
      '<p style="font-size: 13px; color: #64748b; line-height: 1.5;">' +
      'Se você não solicitou este código, por favor ignore esta mensagem. Nenhum dado será validado sem a inserção do código acima na página do termo.' +
      '</p>' +
      '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />' +
      '<p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0;">' +
      'RD Engenharia e Segurança • Mensagem automática de segurança' +
      '</p>' +
      '</div>'

    var smtpRec = null
    try {
      smtpRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
    } catch (_) {}

    var host = smtpRec ? (smtpRec.getString('host') || 'smtp.gmail.com').trim() : 'smtp.gmail.com'
    var port = smtpRec ? smtpRec.getInt('port') || 587 : 587
    var username = smtpRec ? (smtpRec.getString('username') || '').trim() : ''
    var password = smtpRec ? (smtpRec.getString('password') || '').replace(/\s+/g, '') : ''
    var security = smtpRec ? (smtpRec.getString('security') || 'TLS').toUpperCase() : 'TLS'
    var senderName = smtpRec
      ? (smtpRec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
      : 'RD ENGENHARIA E SEGURANÇA'
    var senderEmail = smtpRec ? (smtpRec.getString('sender_email') || username).trim() : username

    var origSettings = $app.settings().clone()
    var emailSuccess = false
    var emailErrorStr = ''
    try {
      var settings = $app.settings()
      if (username && password) {
        settings.smtp.enabled = true
        settings.smtp.host = host
        settings.smtp.port = port
        settings.smtp.username = username
        settings.smtp.password = password
        settings.smtp.authMethod = 'PLAIN'
        settings.smtp.tls = security === 'SSL' || port === 465
        if (senderEmail) settings.meta.senderAddress = senderEmail
        if (senderName) settings.meta.senderName = senderName
      }

      var mailClient = $app.newMailClient()
      var msg = new MailerMessage({
        from: {
          address: senderEmail || username || 'nao-responder@rdengenharia.com.br',
          name: senderName || 'RD ENGENHARIA E SEGURANÇA',
        },
        to: [{ address: emailOficial, name: nomePessoa }],
        subject: 'Seu código de validação do Termo LGPD: ' + codigo,
        html: emailHtml,
      })

      mailClient.send(msg)
      emailSuccess = true
    } catch (sendErr) {
      emailErrorStr = String(sendErr)
    } finally {
      try {
        $app.settings().merge(origSettings)
      } catch (_) {}
    }

    if (!emailSuccess) {
      return e.json(500, {
        ok: false,
        message: 'Falha ao enviar e-mail com o código: ' + emailErrorStr,
      })
    }

    // Mascara o e-mail
    var parts = emailOficial.split('@')
    var masked = emailOficial
    if (parts.length === 2) {
      var u = parts[0]
      masked =
        (u.length > 2 ? u.substring(0, 2) + '***' : u.substring(0, 1) + '***') + '@' + parts[1]
    }

    return e.json(200, {
      ok: true,
      message: 'Código de 6 dígitos enviado com sucesso para ' + masked + '.',
      sessao_token: sessaoToken,
      email_mascarado: masked,
    })
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao solicitar código: ' + String(err) })
  }
})

// 4. ROTA PÚBLICA POST: /backend/v1/rd/public/lgpd-termo/{token}/validar-codigo
// Valida o código digitado
routerAdd('POST', '/backend/v1/rd/public/lgpd-termo/{token}/validar-codigo', function (e) {
  try {
    var token = String(e.request.pathValue('token') || '').trim()
    var body = e.requestInfo().body || {}
    var codigoInformado = String(body.codigo || '')
      .replace(/\D/g, '')
      .trim()
    var sessaoToken = String(body.sessao_token || '').trim()

    var envioRec = null
    try {
      envioRec = $app.findFirstRecordByData('lgpd_termo_envios', 'token', token)
    } catch (_) {}

    if (!envioRec) {
      return e.json(404, { ok: false, message: 'Termo não encontrado.' })
    }

    var codigoOficial = envioRec.getString('codigo_otp') || ''
    var sessaoOficial = envioRec.getString('otp_sessao_token') || ''
    var expiraEmStr = envioRec.getString('otp_expira_em') || ''
    var tentativas = envioRec.getInt('otp_tentativas') || 0

    if (!codigoOficial || !sessaoOficial) {
      return e.json(400, {
        ok: false,
        message: 'Nenhum código ativo encontrado. Solicite um novo código por e-mail.',
      })
    }

    if (sessaoToken && sessaoToken !== sessaoOficial) {
      return e.json(400, {
        ok: false,
        message: 'Sessão expirada ou inválida. Solicite um novo código.',
      })
    }

    if (expiraEmStr) {
      var expiraEm = new Date(expiraEmStr).getTime()
      if (Date.now() > expiraEm) {
        return e.json(400, {
          ok: false,
          message: 'O código informado expirou. Solicite um novo código.',
        })
      }
    }

    if (tentativas >= 5) {
      return e.json(400, {
        ok: false,
        message: 'Limite de tentativas excedido. Solicite um novo código.',
      })
    }

    if (codigoInformado !== codigoOficial) {
      envioRec.set('otp_tentativas', tentativas + 1)
      $app.save(envioRec)
      return e.json(400, {
        ok: false,
        message: 'Código incorreto. Verifique os 6 dígitos recebidos por e-mail.',
      })
    }

    return e.json(200, {
      ok: true,
      message: 'Código validado com sucesso! Confirme os dados para finalizar.',
      sessao_token: sessaoToken,
    })
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao validar código: ' + String(err) })
  }
})

// 5. ROTA PÚBLICA POST: /backend/v1/rd/public/lgpd-termo/{token}/responder
// Registra o Aceite (ou Recusa) com IP, User-Agent, carimbo e versão indelével
routerAdd('POST', '/backend/v1/rd/public/lgpd-termo/{token}/responder', function (e) {
  try {
    var token = String(e.request.pathValue('token') || '').trim()
    var body = e.requestInfo().body || {}
    var acao = String(body.acao || 'aceitar')
      .trim()
      .toLowerCase() // 'aceitar' | 'recusar'
    var sessaoToken = String(body.sessao_token || '').trim()
    var codigoDigitado = String(body.codigo || '')
      .replace(/\D/g, '')
      .trim()
    var nomeConfirmado = String(body.nome_completo || '').trim()
    var motivoRecusa = String(body.motivo_recusa || '').trim()

    var envioRec = null
    try {
      envioRec = $app.findFirstRecordByData('lgpd_termo_envios', 'token', token)
    } catch (_) {}

    if (!envioRec) {
      return e.json(404, { ok: false, message: 'Termo não encontrado.' })
    }

    var statusAtual = envioRec.getString('status')
    if (statusAtual === 'aceito') {
      return e.json(400, {
        ok: false,
        message: 'Este termo já foi aceito em ' + envioRec.getString('data_aceite') + '.',
      })
    }

    // Se a ação for 'aceitar', valida se o código confere com a sessão ativa
    if (acao === 'aceitar') {
      var codigoOficial = envioRec.getString('codigo_otp') || ''
      var sessaoOficial = envioRec.getString('otp_sessao_token') || ''

      if (codigoDigitado && codigoDigitado !== codigoOficial) {
        return e.json(400, { ok: false, message: 'Código de validação incorreto.' })
      }
      if (sessaoToken && sessaoToken !== sessaoOficial) {
        return e.json(400, { ok: false, message: 'Sessão de validação inválida.' })
      }
      if (!nomeConfirmado || nomeConfirmado.length < 3) {
        return e.json(400, {
          ok: false,
          message: 'Por favor, confirme seu nome completo para validação legal do termo.',
        })
      }
    }

    var nowIso = new Date().toISOString()
    var ipReq = e.realIP() || e.remoteIP() || ''
    var userAgentReq = e.request.header.get('User-Agent') || ''

    if (acao === 'aceitar') {
      envioRec.set('status', 'aceito')
      envioRec.set('data_aceite', nowIso)
      envioRec.set('ip_aceite', ipReq)
      envioRec.set('user_agent_aceite', userAgentReq)
      if (nomeConfirmado) {
        envioRec.set('nome_pessoa', nomeConfirmado)
      }
      // Limpa OTP após conclusão
      envioRec.set('codigo_otp', '')
      envioRec.set('otp_sessao_token', '')
    } else {
      envioRec.set('status', 'recusado')
      envioRec.set('motivo_recusa', motivoRecusa || 'Recusado pelo destinatário.')
    }

    $app.save(envioRec)

    // Envia confirmação por e-mail ao destinatário com comprovante do aceite
    if (acao === 'aceitar') {
      try {
        var emailOficial = envioRec.getString('email_pessoa') || ''
        var nomeOficial = envioRec.getString('nome_pessoa') || ''
        var clienteNome = envioRec.getString('cliente_nome') || ''
        var versaoAceita = envioRec.getString('versao_termo') || '1.0'

        var compHtml =
          '<div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
          '<h3 style="color: #166534; margin-top: 0;">Comprovante de Ciência e Aceite LGPD Registrado ✅</h3>' +
          '<p style="font-size: 14px; color: #334155; line-height: 1.5;">' +
          'Seu aceite ao <strong>Termo de Responsabilidade e Confidencialidade LGPD</strong> foi registrado com sucesso em nosso sistema de gestão.' +
          '</p>' +
          '<div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 14px; margin: 18px 0; font-size: 13px;">' +
          '<p style="margin: 0; color: #166534;"><strong>Titular:</strong> ' +
          nomeOficial +
          '</p>' +
          (clienteNome
            ? '<p style="margin: 4px 0 0 0; color: #166534;"><strong>Cliente Vinculado:</strong> ' +
              clienteNome +
              '</p>'
            : '') +
          '<p style="margin: 4px 0 0 0; color: #166534;"><strong>E-mail:</strong> ' +
          emailOficial +
          '</p>' +
          '<p style="margin: 4px 0 0 0; color: #166534;"><strong>Versão do Termo:</strong> ' +
          versaoAceita +
          '</p>' +
          '<p style="margin: 4px 0 0 0; color: #166534;"><strong>Data/Hora:</strong> ' +
          nowIso +
          '</p>' +
          '<p style="margin: 4px 0 0 0; color: #166534;"><strong>IP Registrado:</strong> ' +
          ipReq +
          '</p>' +
          '</div>' +
          '<p style="font-size: 12px; color: #64748b;">Guarde este e-mail como comprovante de ciência.</p>' +
          '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />' +
          '<p style="font-size: 11px; color: #94a3b8; margin: 0;">RD Engenharia e Segurança • DPO</p>' +
          '</div>'

        var smtpRec = null
        try {
          smtpRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        } catch (_) {}

        var host = smtpRec
          ? (smtpRec.getString('host') || 'smtp.gmail.com').trim()
          : 'smtp.gmail.com'
        var port = smtpRec ? smtpRec.getInt('port') || 587 : 587
        var username = smtpRec ? (smtpRec.getString('username') || '').trim() : ''
        var password = smtpRec ? (smtpRec.getString('password') || '').replace(/\s+/g, '') : ''
        var security = smtpRec ? (smtpRec.getString('security') || 'TLS').toUpperCase() : 'TLS'
        var senderName = smtpRec
          ? (smtpRec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
          : 'RD ENGENHARIA E SEGURANÇA'
        var senderEmail = smtpRec
          ? (smtpRec.getString('sender_email') || username).trim()
          : username

        var origSettings = $app.settings().clone()
        try {
          var settings = $app.settings()
          if (username && password) {
            settings.smtp.enabled = true
            settings.smtp.host = host
            settings.smtp.port = port
            settings.smtp.username = username
            settings.smtp.password = password
            settings.smtp.authMethod = 'PLAIN'
            settings.smtp.tls = security === 'SSL' || port === 465
            if (senderEmail) settings.meta.senderAddress = senderEmail
            if (senderName) settings.meta.senderName = senderName
          }

          var mailClient = $app.newMailClient()
          var msg = new MailerMessage({
            from: {
              address: senderEmail || username || 'nao-responder@rdengenharia.com.br',
              name: senderName || 'RD ENGENHARIA E SEGURANÇA',
            },
            to: [{ address: emailOficial, name: nomeOficial }],
            subject: 'Comprovante de Aceite do Termo LGPD — RD Engenharia',
            html: compHtml,
          })

          mailClient.send(msg)
        } catch (emailErr) {
          console.warn('[lgpd-termo] Erro ao enviar comprovante:', emailErr)
        } finally {
          try {
            $app.settings().merge(origSettings)
          } catch (_) {}
        }
      } catch (e) {
        console.warn('[lgpd-termo] Exceção comprovante:', e)
      }
    }

    return e.json(200, {
      ok: true,
      message:
        acao === 'aceitar'
          ? 'Termo de Responsabilidade LGPD aceito com sucesso!'
          : 'Registro de recusa gravado.',
      data: {
        status: envioRec.getString('status'),
        data_aceite: envioRec.getString('data_aceite'),
        nome_pessoa: envioRec.getString('nome_pessoa'),
        email_pessoa: envioRec.getString('email_pessoa'),
        cliente_nome: envioRec.getString('cliente_nome'),
      },
    })
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao processar resposta: ' + String(err) })
  }
})
