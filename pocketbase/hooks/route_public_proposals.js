// pb_hooks/route_public_proposals.js
// Rota pública para visualização, validação por código OTP e resposta (Aceitar / Recusar) de propostas comerciais
// Garante validação de identidade e trilha de auditoria completa

// 1. GET: Consultar dados públicos da proposta
routerAdd('GET', '/backend/v1/rd/public/propostas/{token}', (e) => {
  let token = ''
  try {
    token = e.request.pathValue('token')
  } catch (_) {}
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  const app = typeof $app !== 'undefined' ? $app : e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list && list.length > 0) {
      proposal = list[0]
    }
  } catch (_) {}

  if (!proposal) {
    try {
      proposal = app.findRecordById('proposals', token)
    } catch (_) {}
  }

  if (!proposal) {
    return e.json(404, { ok: false, message: 'Proposta não encontrada ou link inválido.' })
  }

  // Buscar dados do cliente
  let cliente = null
  const clienteId = proposal.getString('cliente')
  if (clienteId) {
    try {
      cliente = app.findRecordById('customers', clienteId)
    } catch (_) {}
  }

  // Helper local para mascarar e-mail: jo***@dominio.com
  const maskEmailAddress = function (email) {
    if (!email || !email.includes('@')) return email || ''
    const parts = email.split('@')
    const user = parts[0]
    const domain = parts[1]
    if (user.length <= 2) {
      return user[0] + '***@' + domain
    }
    return user.substring(0, 2) + '***@' + domain
  }

  // Buscar contatos autorizados do cliente
  const authorizedEmails = []
  if (clienteId) {
    try {
      const cRec = app.findRecordById('customers', clienteId)
      if (cRec) {
        const em1 = (cRec.getString('email') || '').trim().toLowerCase()
        const em2 = (cRec.getString('nota_email') || '').trim().toLowerCase()
        if (em1 && em1.includes('@') && authorizedEmails.indexOf(em1) === -1)
          authorizedEmails.push(em1)
        if (em2 && em2.includes('@') && authorizedEmails.indexOf(em2) === -1)
          authorizedEmails.push(em2)
      }
    } catch (_) {}

    try {
      const addrs = app.findRecordsByFilter(
        'client_addresses',
        `cliente = "${clienteId}"`,
        '',
        50,
        0,
      )
      for (let i = 0; i < addrs.length; i++) {
        const admEmail = (addrs[i].getString('contato_email') || '').trim().toLowerCase()
        if (admEmail && admEmail.includes('@') && authorizedEmails.indexOf(admEmail) === -1) {
          authorizedEmails.push(admEmail)
        }
      }
    } catch (_) {}
  }

  const maskedAuthorizedEmails = authorizedEmails.map(maskEmailAddress)

  // Buscar endereço de execução da proposta (ou do orçamento de origem)
  let enderecoExecucao = null
  let enderecoExecucaoId = proposal.getString('endereco_execucao')
  if (!enderecoExecucaoId) {
    const qOrigemId = proposal.getString('orcamento_origem')
    if (qOrigemId) {
      try {
        const qOrigem = app.findRecordById('quotes', qOrigemId)
        if (qOrigem) {
          enderecoExecucaoId = qOrigem.getString('endereco_execucao')
        }
      } catch (_) {}
    }
  }

  if (enderecoExecucaoId) {
    try {
      const addrRec = app.findRecordById('client_addresses', enderecoExecucaoId)
      if (addrRec) {
        enderecoExecucao = {
          id: addrRec.id,
          cliente: addrRec.getString('cliente'),
          nome_unidade: addrRec.getString('nome_unidade'),
          tipo_unidade: addrRec.getString('tipo_unidade'),
          cep: addrRec.getString('cep'),
          logradouro: addrRec.getString('logradouro'),
          numero: addrRec.getString('numero'),
          complemento: addrRec.getString('complemento'),
          bairro: addrRec.getString('bairro'),
          cidade: addrRec.getString('cidade'),
          uf: addrRec.getString('uf'),
          contato_nome: addrRec.getString('contato_nome'),
          contato_telefone: addrRec.getString('contato_telefone'),
          contato_email: addrRec.getString('contato_email'),
          contato_cargo: addrRec.getString('contato_cargo'),
          observacoes: addrRec.getString('observacoes'),
          principal: addrRec.getBool('principal'),
        }
      }
    } catch (_) {}
  }

  // Buscar dados da empresa (singleton)
  let empresa = null
  try {
    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (colCompany) {
      const records = app.findRecordsByFilter('company_settings', '', '', 1, 0)
      if (records.length > 0) {
        empresa = records[0]
      }
    }
  } catch (_) {}

  // Buscar itens da quote
  const quoteId = proposal.getString('orcamento_origem')
  let items = []
  if (quoteId) {
    try {
      const dbItems = app.findRecordsByFilter(
        'quote_items',
        `orcamento = "${quoteId}"`,
        'created',
        500,
        0,
      )
      for (let i = 0; i < dbItems.length; i++) {
        const it = dbItems[i]
        items.push({
          id: it.id,
          ambiente: it.getString('ambiente') || 'Geral',
          grupo_nome: it.getString('grupo_nome') || '',
          sistema_id: it.getString('sistema_id') || null,
          sistema_nome: it.getString('sistema_nome') || '',
          produto: it.getString('produto') || null,
          nome_item: it.getString('nome_item') || '',
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || 0,
          desconto_percentual: it.getFloat('desconto_percentual') || 0,
          subtotal: it.getFloat('subtotal') || 0,
          tipo_item: it.getString('tipo_item') || 'produto',
        })
      }
    } catch (_) {}
  }

  // Vendedor
  let vendedor = null
  const vendedorId = proposal.getString('vendedor')
  if (vendedorId) {
    try {
      const u = app.findRecordById('users', vendedorId)
      if (u) {
        vendedor = {
          name: u.getString('name') || '',
          email: u.getString('email') || '',
        }
      }
    } catch (_) {}
  }

  return e.json(200, {
    ok: true,
    proposal: {
      id: proposal.id,
      numero: proposal.getString('numero'),
      versao: proposal.getString('versao') || '1.0',
      descricao: proposal.getString('descricao'),
      valor: proposal.getFloat('valor'),
      data: proposal.getString('data'),
      validade: proposal.getString('validade'),
      status: proposal.getString('status') || 'Rascunho',
      respondido_em: proposal.getString('respondido_em') || null,
      motivo_recusa: proposal.getString('motivo_recusa') || null,
      aprovador_nome: proposal.getString('aprovador_nome') || null,
      aprovador_email: proposal.getString('aprovador_email') || null,
      condicoes_pagamento_texto: proposal.getString('condicoes_pagamento_texto'),
      condicoes_garantia_texto: proposal.getString('condicoes_garantia_texto'),
      observacoes_padrao_texto: proposal.getString('observacoes_padrao_texto'),
      meios_pagamento: proposal.get('meios_pagamento'),
      frete: proposal.getFloat('frete') || 0,
      forma_pagamento_tipo: proposal.getString('forma_pagamento_tipo'),
      forma_pagamento_detalhe: proposal.getString('forma_pagamento_detalhe'),
      contato_aos_cuidados: proposal.getString('contato_aos_cuidados'),
      prazo_execucao: proposal.getString('prazo_execucao'),
      ocultar_valores_servicos: proposal.getBool('ocultar_valores_servicos'),
      desconto_servicos_valor: proposal.getFloat('desconto_servicos_valor') || 0,
      desconto_servicos_tipo: proposal.getString('desconto_servicos_tipo') || 'percentual',
      desconto_materiais_valor: proposal.getFloat('desconto_materiais_valor') || 0,
      desconto_materiais_tipo: proposal.getString('desconto_materiais_tipo') || 'percentual',
      modalidade: proposal.getString('modalidade') || 'Venda',
      meses_locacao: proposal.getFloat('meses_locacao') || 0,
      taxa_implantacao: proposal.getFloat('taxa_implantacao') || 0,
      indice_reajuste: proposal.getString('indice_reajuste') || '',
      vendedor,
      endereco_execucao: enderecoExecucao,
      cliente: cliente
        ? {
            id: cliente.id,
            nome_razao: cliente.getString('nome_razao'),
            nome_fantasia: cliente.getString('nome_fantasia'),
            documento: cliente.getString('documento'),
            email: cliente.getString('email'),
            telefone: cliente.getString('telefone'),
            cidade: cliente.getString('cidade'),
            uf: cliente.getString('uf'),
            logradouro: cliente.getString('logradouro'),
            numero: cliente.getString('numero'),
            bairro: cliente.getString('bairro'),
            cep: cliente.getString('cep'),
            contato_nome: cliente.getString('contato_nome'),
          }
        : null,
      empresa: empresa
        ? {
            nome: empresa.getString('nome'),
            cnpj: empresa.getString('cnpj'),
            ie: empresa.getString('ie'),
            endereco: empresa.getString('endereco'),
            email_contato: empresa.getString('email_contato'),
            telefone: empresa.getString('telefone'),
            chave_pix: empresa.getString('chave_pix'),
            dados_bancarios: empresa.getString('dados_bancarios'),
            logo_url: empresa.getString('logo_url'),
            assinatura_url: empresa.getString('assinatura_url'),
            responsavel_tecnico: empresa.getString('responsavel_tecnico'),
            crea_responsavel: empresa.getString('crea_responsavel'),
          }
        : null,
      items,
      tem_emails_cadastrados: authorizedEmails.length > 0,
      emails_autorizados_mascarados: maskedAuthorizedEmails,
    },
  })
})

routerAdd('POST', '/backend/v1/rd/public/propostas/{token}/solicitar-codigo', (e) => {
  // Decode UTF-8 (bytes JSON → string) — DENTRO do callback: funções de topo não
  // são visíveis dentro de callbacks no JSVM (pools de VM separados).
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

  let token = ''
  try {
    token = e.request.pathValue('token')
  } catch (_) {}
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  let body = {}
  try {
    if (e.requestInfo && e.requestInfo().body) {
      body = e.requestInfo().body
    }
  } catch (_) {}
  if (!body || Object.keys(body).length === 0) {
    try {
      const rawBody = e.request.body
      if (typeof rawBody === 'string') {
        body = JSON.parse(rawBody)
      } else if (rawBody) {
        body = rawBody
      }
    } catch (_) {}
  }

  const emailInformado = (body.email || '').trim().toLowerCase()
  const nomeCompleto = (body.nome || '').trim()
  let clientIp = ''
  try {
    clientIp = (e.request && e.request.remoteAddr) || (e.realIP && e.realIP()) || ''
  } catch (_) {}

  if (!emailInformado || !emailInformado.includes('@') || !emailInformado.includes('.')) {
    return e.json(400, {
      ok: false,
      message: 'Por favor, informe um endereço de e-mail válido.',
    })
  }

  const app = typeof $app !== 'undefined' ? $app : e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list && list.length > 0) {
      proposal = list[0]
    }
  } catch (_) {}
  if (!proposal) {
    try {
      proposal = app.findRecordById('proposals', token)
    } catch (_) {}
  }
  if (!proposal) {
    return e.json(404, { ok: false, message: 'Proposta não encontrada.' })
  }

  // Helper inline: mascara e-mail
  const maskEmail = function (email) {
    if (!email || !email.includes('@')) return email || ''
    const parts = email.split('@')
    const user = parts[0]
    const domain = parts[1]
    if (user.length <= 2) return user[0] + '***@' + domain
    return user.substring(0, 2) + '***@' + domain
  }

  // Helper inline: busca e-mails autorizados do cliente
  const authorizedEmails = []
  const clienteId = proposal.getString('cliente')
  if (clienteId) {
    try {
      const cRec = app.findRecordById('customers', clienteId)
      if (cRec) {
        const em1 = (cRec.getString('email') || '').trim().toLowerCase()
        const em2 = (cRec.getString('nota_email') || '').trim().toLowerCase()
        if (em1 && em1.includes('@') && authorizedEmails.indexOf(em1) === -1)
          authorizedEmails.push(em1)
        if (em2 && em2.includes('@') && authorizedEmails.indexOf(em2) === -1)
          authorizedEmails.push(em2)
      }
    } catch (_) {}

    try {
      const addrs = app.findRecordsByFilter(
        'client_addresses',
        `cliente = "${clienteId}"`,
        '',
        50,
        0,
      )
      for (let i = 0; i < addrs.length; i++) {
        const admEmail = (addrs[i].getString('contato_email') || '').trim().toLowerCase()
        if (admEmail && admEmail.includes('@') && authorizedEmails.indexOf(admEmail) === -1) {
          authorizedEmails.push(admEmail)
        }
      }
    } catch (_) {}
  }

  // Helper inline: registrar evento de auditoria
  const logAudit = function (eventType, description, actorName, actorEmail, extraData) {
    const nowIso = new Date().toISOString()
    try {
      const colTrail = app.findCollectionByNameOrId('proposal_audit_trail')
      if (colTrail) {
        const tr = new Record(colTrail)
        tr.set('proposta', proposal.id)
        tr.set('tipo_evento', eventType)
        tr.set('descricao', description)
        tr.set('nome_ator', actorName || '')
        tr.set('email_ator', actorEmail || '')
        tr.set('ip_origem', clientIp || '')
        tr.set('dados_extras', extraData || {})
        tr.set('data_hora', nowIso)
        app.save(tr)
      }
    } catch (e1) {
      console.warn('[route_public_proposals] Erro log audit:', e1)
    }

    try {
      let list = []
      const rawTrilha = proposal.get('trilha_aprovacao')
      if (Array.isArray(rawTrilha)) {
        if (rawTrilha.length > 0 && typeof rawTrilha[0] === 'number') {
          // v0.0.635: decode UTF-8-safe (String.fromCharCode é ASCII-only e corrompia acentos)
          const decoded = __decodeUtf8Bytes.apply(
            null,
            rawTrilha.filter((b) => b > 0),
          )
          list = JSON.parse(decoded)
        } else {
          list = rawTrilha
        }
      } else if (typeof rawTrilha === 'string' && rawTrilha.trim()) {
        try {
          list = JSON.parse(rawTrilha)
        } catch (_) {
          list = []
        }
      }
      if (!Array.isArray(list)) list = []
      list.push({
        tipo_evento: eventType,
        descricao: description,
        nome_ator: actorName || '',
        email_ator: actorEmail || '',
        ip_origem: clientIp || '',
        dados_extras: extraData || {},
        data_hora: nowIso,
      })
      proposal.set('trilha_aprovacao', list)
      app.save(proposal)
    } catch (e2) {
      console.warn('[route_public_proposals] Erro update trilha json:', e2)
    }
  }

  // Caso 1: O cliente não possui nenhum e-mail cadastrado
  if (authorizedEmails.length === 0) {
    logAudit(
      'tentativa_sem_email_cadastrado',
      `Tentativa de validação com e-mail ${emailInformado}, porém o cliente não possui e-mail cadastrado na ficha do sistema.`,
      nomeCompleto,
      emailInformado,
      { fallback_orientacao: true },
    )

    return e.json(403, {
      ok: false,
      nao_autorizado: true,
      sem_emails_cliente: true,
      message:
        'Não foi localizado nenhum e-mail de contato cadastrado na ficha deste cliente. Por motivos de segurança, a aprovação online requer autorização cadastrada. Por favor, entre em contato diretamente com a equipe comercial da RD Engenharia e Segurança para atualizar os dados de contato ou formalizar a aprovação.',
    })
  }

  // Caso 2: O e-mail informado NÃO pertence aos contatos autorizados do cliente
  const isAuthorized = authorizedEmails.indexOf(emailInformado) !== -1
  if (!isAuthorized) {
    logAudit(
      'tentativa_nao_autorizada',
      `Bloqueada tentativa de solicitação de código com e-mail não autorizado: "${emailInformado}".`,
      nomeCompleto,
      emailInformado,
      { emails_permitidos: authorizedEmails.map(maskEmail) },
    )

    return e.json(403, {
      ok: false,
      nao_autorizado: true,
      message:
        'O e-mail informado não pertence aos contatos autorizados cadastrados para este cliente. Por favor, utilize o e-mail do titular, do síndico ou de um dos responsáveis cadastrados junto à RD Engenharia e Segurança.',
      dica_emails: authorizedEmails.map(maskEmail),
    })
  }

  // Anti-bruteforce / rate limit: verificar se houve muitas solicitações recentes nos últimos 10 minutos
  const tenMinutesAgoIso = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  try {
    const recentOtps = app.findRecordsByFilter(
      'proposal_approval_otps',
      `proposta = "${proposal.id}" && email = "${emailInformado}" && created >= "${tenMinutesAgoIso}"`,
      '-created',
      20,
      0,
    )
    if (recentOtps && recentOtps.length >= 5) {
      return e.json(429, {
        ok: false,
        rate_limited: true,
        message:
          'Muitas solicitações recentes de código para este e-mail. Por segurança, aguarde alguns minutos antes de solicitar um novo código.',
      })
    }
  } catch (_) {}

  // Gerar código de 6 dígitos numéricos aleatórios
  const codeInt = Math.floor(100000 + Math.random() * 900000)
  const codeStr = String(codeInt)
  const codeHash = $security.sha256(codeStr + '_rd_approval_salt_')

  // Gerar token de sessão temporária
  const sessionToken = $security.randomString(32)
  const expiresAtIso = new Date(Date.now() + 15 * 60 * 1000).toISOString() // 15 minutos

  // Gravar registro na coleção proposal_approval_otps
  try {
    const colOtps = app.findCollectionByNameOrId('proposal_approval_otps')
    const otpRec = new Record(colOtps)
    otpRec.set('proposta', proposal.id)
    otpRec.set('email', emailInformado)
    otpRec.set('codigo_hash', codeHash)
    otpRec.set('sessao_token', sessionToken)
    otpRec.set('expira_em', expiresAtIso)
    otpRec.set('tentativas', 0)
    otpRec.set('verificado', false)
    otpRec.set('nome_solicitante', nomeCompleto)
    otpRec.set('ip_origem', clientIp)
    app.save(otpRec)
  } catch (otpSaveErr) {
    console.warn('[route_public_proposals] Erro ao gravar OTP:', otpSaveErr)
    return e.json(500, {
      ok: false,
      message: 'Erro interno ao gerar código de segurança: ' + String(otpSaveErr),
    })
  }

  // Enviar e-mail com o código via SMTP configurado
  const propNumero = proposal.getString('numero') || proposal.id
  const mailSubject = `Código de Validação: ${codeStr} — Proposta Comercial Nº ${propNumero} (RD Engenharia)`
  const mailHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
      <div style="border-bottom: 2px solid #0d9488; padding-bottom: 12px; margin-bottom: 20px;">
        <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #64748b;">Validação de Identidade para Aprovação de Proposta Comercial</p>
      </div>

      <p style="font-size: 14px; color: #334155; line-height: 1.5; margin: 0 0 16px;">
        Olá${nomeCompleto ? ' <strong>' + nomeCompleto + '</strong>' : ''},
      </p>

      <p style="font-size: 13px; color: #334155; line-height: 1.5; margin: 0 0 16px;">
        Recebemos sua solicitação para acessar e deliberar sobre a <strong>Proposta Comercial Nº ${propNumero}</strong>. Para garantir a segurança jurídica e confirmar que você é um representante autorizado do cliente, utilize o código de verificação abaixo:
      </p>

      <div style="background-color: #f0fdfa; border: 2px dashed #0d9488; border-radius: 8px; padding: 18px; text-align: center; margin: 24px 0;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #0d9488; font-weight: bold; margin-bottom: 6px;">
          Seu Código de Confirmação
        </div>
        <div style="font-size: 32px; font-family: monospace; font-weight: 800; letter-spacing: 6px; color: #0f172a;">
          ${codeStr}
        </div>
        <div style="font-size: 11px; color: #64748b; margin-top: 6px;">
          Válido por 15 minutos. Não compartilhe este código com terceiros.
        </div>
      </div>

      <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
        Se você não solicitou este código ou desconhece esta proposta comercial, por favor desconsidere este e-mail imediatamente.
      </p>

      <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
      <p style="font-size: 11px; color: #94a3b8; margin: 0;">
        RD Engenharia e Segurança • Sistema de Gestão Empresarial Seguro
      </p>
    </div>
  `

  let mailSent = false
  let customSmtp = null
  try {
    const recSmtp = app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
    if (recSmtp && recSmtp.getBool('active') && recSmtp.getString('password')) {
      customSmtp = {
        host: recSmtp.getString('host') || 'smtp.gmail.com',
        port: recSmtp.getInt('port') || 587,
        username: recSmtp.getString('username') || '',
        password: recSmtp.getString('password') || '',
        senderName: recSmtp.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA',
        senderEmail: recSmtp.getString('sender_email') || recSmtp.getString('username') || '',
        security: (recSmtp.getString('security') || 'TLS').toUpperCase(),
      }
    }
  } catch (_) {}

  const originalSettings = customSmtp ? app.settings().clone() : null
  try {
    if (customSmtp) {
      const appSet = app.settings()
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

    const mailClient = app.newMailClient()
    const meta = app.settings().meta || {}
    const senderAddress =
      (customSmtp && customSmtp.senderEmail) || meta.senderAddress || 'nao-responder@rd-engseg.com'
    const senderName =
      (customSmtp && customSmtp.senderName) || meta.senderName || 'RD ENGENHARIA E SEGURANÇA'

    const message = new MailerMessage({
      from: {
        address: senderAddress,
        name: senderName,
      },
      to: [{ address: emailInformado }],
      subject: mailSubject,
      html: mailHtml,
    })

    mailClient.send(message)
    mailSent = true
  } catch (sendErr) {
    console.warn('[route_public_proposals] Falha ao enviar código OTP por e-mail:', sendErr)
  } finally {
    if (originalSettings) {
      app.settings().merge(originalSettings)
    }
  }

  // Registrar na trilha auditável
  logAudit(
    'codigo_enviado',
    `Código de verificação de 6 dígitos enviado para ${maskEmail(emailInformado)}${nomeCompleto ? ' (solicitado por ' + nomeCompleto + ')' : ''}.`,
    nomeCompleto,
    emailInformado,
    { email_mascarado: maskEmail(emailInformado), sucesso_envio: mailSent },
  )

  return e.json(200, {
    ok: true,
    message: `Código de verificação enviado com sucesso para ${maskEmail(emailInformado)}!`,
    sessao_token: sessionToken,
    email_mascarado: maskEmail(emailInformado),
    expira_em: expiresAtIso,
  })
})

// 3. POST: Validar código OTP de 6 dígitos informado pelo usuário
routerAdd('POST', '/backend/v1/rd/public/propostas/{token}/validar-codigo', (e) => {
  // Decode UTF-8 (bytes JSON → string) — DENTRO do callback (scoping JSVM).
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

  let token = ''
  try {
    token = e.request.pathValue('token')
  } catch (_) {}
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  let body = {}
  try {
    if (e.requestInfo && e.requestInfo().body) {
      body = e.requestInfo().body
    }
  } catch (_) {}
  if (!body || Object.keys(body).length === 0) {
    try {
      const rawBody = e.request.body
      if (typeof rawBody === 'string') {
        body = JSON.parse(rawBody)
      } else if (rawBody) {
        body = rawBody
      }
    } catch (_) {}
  }

  const sessaoToken = (body.sessao_token || '').trim()
  const codigoDigitado = (body.codigo || '').trim()
  const nomeCompleto = (body.nome || '').trim()
  let clientIp = ''
  try {
    clientIp = (e.request && e.request.remoteAddr) || (e.realIP && e.realIP()) || ''
  } catch (_) {}

  if (!sessaoToken) {
    return e.json(400, {
      ok: false,
      message: 'Sessão de verificação não informada. Solicite um novo código.',
    })
  }
  if (!codigoDigitado || codigoDigitado.length < 6) {
    return e.json(400, { ok: false, message: 'Informe o código completo de 6 dígitos.' })
  }

  const app = typeof $app !== 'undefined' ? $app : e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list && list.length > 0) {
      proposal = list[0]
    }
  } catch (_) {}
  if (!proposal) {
    try {
      proposal = app.findRecordById('proposals', token)
    } catch (_) {}
  }
  if (!proposal) {
    return e.json(404, { ok: false, message: 'Proposta não encontrada.' })
  }

  // Helper inline: registrar evento de auditoria
  const logAudit = function (eventType, description, actorName, actorEmail, extraData) {
    const nowIso = new Date().toISOString()
    try {
      const colTrail = app.findCollectionByNameOrId('proposal_audit_trail')
      if (colTrail) {
        const tr = new Record(colTrail)
        tr.set('proposta', proposal.id)
        tr.set('tipo_evento', eventType)
        tr.set('descricao', description)
        tr.set('nome_ator', actorName || '')
        tr.set('email_ator', actorEmail || '')
        tr.set('ip_origem', clientIp || '')
        tr.set('dados_extras', extraData || {})
        tr.set('data_hora', nowIso)
        app.save(tr)
      }
    } catch (e1) {
      console.warn('[route_public_proposals] Erro log audit:', e1)
    }

    try {
      let list = []
      const rawTrilha = proposal.get('trilha_aprovacao')
      if (Array.isArray(rawTrilha)) {
        if (rawTrilha.length > 0 && typeof rawTrilha[0] === 'number') {
          // v0.0.635: decode UTF-8-safe (String.fromCharCode é ASCII-only e corrompia acentos)
          const decoded = __decodeUtf8Bytes.apply(
            null,
            rawTrilha.filter((b) => b > 0),
          )
          list = JSON.parse(decoded)
        } else {
          list = rawTrilha
        }
      } else if (typeof rawTrilha === 'string' && rawTrilha.trim()) {
        try {
          list = JSON.parse(rawTrilha)
        } catch (_) {
          list = []
        }
      }
      if (!Array.isArray(list)) list = []
      list.push({
        tipo_evento: eventType,
        descricao: description,
        nome_ator: actorName || '',
        email_ator: actorEmail || '',
        ip_origem: clientIp || '',
        dados_extras: extraData || {},
        data_hora: nowIso,
      })
      proposal.set('trilha_aprovacao', list)
      app.save(proposal)
    } catch (e2) {
      console.warn('[route_public_proposals] Erro update trilha json:', e2)
    }
  }

  // Buscar registro do OTP pela sessão
  let otpRec = null
  try {
    const list = app.findRecordsByFilter(
      'proposal_approval_otps',
      `sessao_token = "${sessaoToken}" && proposta = "${proposal.id}"`,
      '-created',
      1,
      0,
    )
    if (list && list.length > 0) {
      otpRec = list[0]
    }
  } catch (_) {}

  if (!otpRec) {
    return e.json(404, {
      ok: false,
      message: 'Sessão de validação expirada ou inválida. Por favor, solicite um novo código.',
    })
  }

  // Verificar validade de tempo
  const expiraEm = otpRec.getString('expira_em')
  if (expiraEm && new Date() > new Date(expiraEm)) {
    return e.json(400, {
      ok: false,
      expirado: true,
      message: 'O código informado expirou (validade de 15 minutos). Solicite um novo código.',
    })
  }

  // Verificar limite de tentativas (anti-bruteforce: máximo 5 tentativas erradas)
  const tentativas = otpRec.getInt('tentativas') || 0
  if (tentativas >= 5) {
    logAudit(
      'bloqueio_tentativas_codigo',
      `Bloqueio temporário por excesso de tentativas de código incorreto para o e-mail ${otpRec.getString('email')}.`,
      nomeCompleto || otpRec.getString('nome_solicitante'),
      otpRec.getString('email'),
      { tentativas: tentativas },
    )

    return e.json(429, {
      ok: false,
      bloqueado: true,
      message:
        'Número excessivo de tentativas incorretas. Esta sessão foi bloqueada por segurança. Solicite um novo código.',
    })
  }

  const expectedHash = $security.sha256(codigoDigitado + '_rd_approval_salt_')
  const actualHash = otpRec.getString('codigo_hash')

  if (expectedHash !== actualHash) {
    otpRec.set('tentativas', tentativas + 1)
    try {
      app.save(otpRec)
    } catch (_) {}

    const restantes = 5 - (tentativas + 1)
    logAudit(
      'codigo_incorreto',
      `Tentativa com código incorreto para o e-mail ${otpRec.getString('email')} (${tentativas + 1}/5).`,
      nomeCompleto || otpRec.getString('nome_solicitante'),
      otpRec.getString('email'),
      { tentativas: tentativas + 1, restantes: restantes },
    )

    return e.json(400, {
      ok: false,
      codigo_invalido: true,
      tentativas_restantes: restantes,
      message: `Código incorreto. Você tem mais ${restantes} tentativa(s) antes do bloqueio da sessão.`,
    })
  }

  // Código correto!
  const nowIso = new Date().toISOString()
  otpRec.set('verificado', true)
  otpRec.set('verificado_em', nowIso)
  if (nomeCompleto) otpRec.set('nome_solicitante', nomeCompleto)
  try {
    app.save(otpRec)
  } catch (_) {}

  // Registrar validação bem-sucedida na trilha
  logAudit(
    'codigo_validado',
    `Identidade verificada com sucesso via código de e-mail (${otpRec.getString('email')})${nomeCompleto ? ' por ' + nomeCompleto : ''}.`,
    nomeCompleto || otpRec.getString('nome_solicitante'),
    otpRec.getString('email'),
    { email: otpRec.getString('email') },
  )

  return e.json(200, {
    ok: true,
    validado: true,
    email: otpRec.getString('email'),
    nome: nomeCompleto || otpRec.getString('nome_solicitante'),
    validado_em: nowIso,
    message: 'Código validado com sucesso! Você já pode deliberar sobre a aprovação da proposta.',
  })
})

// 4. POST: Aceitar ou Recusar proposta — AGORA EXIGE VALIDAÇÃO DO CÓDIGO
routerAdd('POST', '/backend/v1/rd/public/propostas/{token}/responder', (e) => {
  // Decode UTF-8 (bytes JSON → string) — DENTRO do callback (scoping JSVM).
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

  let token = ''
  try {
    token = e.request.pathValue('token')
  } catch (_) {}
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  let body = {}
  try {
    if (e.requestInfo && e.requestInfo().body) {
      body = e.requestInfo().body
    }
  } catch (_) {}
  if (!body || Object.keys(body).length === 0) {
    try {
      const rawBody = e.request.body
      if (typeof rawBody === 'string') {
        body = JSON.parse(rawBody)
      } else if (rawBody) {
        body = rawBody
      }
    } catch (_) {}
  }

  const acao = body.acao // 'aceitar' | 'recusar'
  const motivo = body.motivo || ''
  const sessaoToken = (body.sessao_token || '').trim()
  const nomeAprovador = (body.nome || '').trim()
  let clientIp = ''
  try {
    clientIp = (e.request && e.request.remoteAddr) || (e.realIP && e.realIP()) || ''
  } catch (_) {}

  if (acao !== 'aceitar' && acao !== 'recusar') {
    return e.json(400, { ok: false, message: 'Ação inválida. Use "aceitar" ou "recusar".' })
  }
  if (!nomeAprovador) {
    return e.json(400, {
      ok: false,
      message: 'Por favor, informe o seu nome completo para registro.',
    })
  }
  if (!sessaoToken) {
    return e.json(403, {
      ok: false,
      exige_validacao: true,
      message: 'A aprovação exige validação de identidade por código de e-mail.',
    })
  }

  const app = typeof $app !== 'undefined' ? $app : e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list && list.length > 0) {
      proposal = list[0]
    }
  } catch (_) {}

  if (!proposal) {
    try {
      proposal = app.findRecordById('proposals', token)
    } catch (_) {}
  }

  if (!proposal) {
    return e.json(404, { ok: false, message: 'Proposta não encontrada.' })
  }

  // Validar se a sessão foi devidamente verificada
  let otpRec = null
  try {
    const list = app.findRecordsByFilter(
      'proposal_approval_otps',
      `sessao_token = "${sessaoToken}" && proposta = "${proposal.id}"`,
      '-created',
      1,
      0,
    )
    if (list && list.length > 0) {
      otpRec = list[0]
    }
  } catch (_) {}

  if (!otpRec || !otpRec.getBool('verificado')) {
    return e.json(403, {
      ok: false,
      exige_validacao: true,
      message:
        'Código de segurança não validado. Conclua a validação por e-mail antes de responder.',
    })
  }

  const emailAprovador = otpRec.getString('email')

  // Helper inline: registrar evento de auditoria
  const logAudit = function (eventType, description, actorName, actorEmail, extraData) {
    const nowIso = new Date().toISOString()
    try {
      const colTrail = app.findCollectionByNameOrId('proposal_audit_trail')
      if (colTrail) {
        const tr = new Record(colTrail)
        tr.set('proposta', proposal.id)
        tr.set('tipo_evento', eventType)
        tr.set('descricao', description)
        tr.set('nome_ator', actorName || '')
        tr.set('email_ator', actorEmail || '')
        tr.set('ip_origem', clientIp || '')
        tr.set('dados_extras', extraData || {})
        tr.set('data_hora', nowIso)
        app.save(tr)
      }
    } catch (e1) {
      console.warn('[route_public_proposals] Erro log audit:', e1)
    }

    try {
      let list = []
      const rawTrilha = proposal.get('trilha_aprovacao')
      if (Array.isArray(rawTrilha)) {
        if (rawTrilha.length > 0 && typeof rawTrilha[0] === 'number') {
          // v0.0.635: decode UTF-8-safe (String.fromCharCode é ASCII-only e corrompia acentos)
          const decoded = __decodeUtf8Bytes.apply(
            null,
            rawTrilha.filter((b) => b > 0),
          )
          list = JSON.parse(decoded)
        } else {
          list = rawTrilha
        }
      } else if (typeof rawTrilha === 'string' && rawTrilha.trim()) {
        try {
          list = JSON.parse(rawTrilha)
        } catch (_) {
          list = []
        }
      }
      if (!Array.isArray(list)) list = []
      list.push({
        tipo_evento: eventType,
        descricao: description,
        nome_ator: actorName || '',
        email_ator: actorEmail || '',
        ip_origem: clientIp || '',
        dados_extras: extraData || {},
        data_hora: nowIso,
      })
      proposal.set('trilha_aprovacao', list)
      app.save(proposal)
    } catch (e2) {
      console.warn('[route_public_proposals] Erro update trilha json:', e2)
    }
  }

  const currentStatus = proposal.getString('status')
  if (currentStatus === 'Descartada') {
    return e.json(400, { ok: false, message: 'Esta proposta foi cancelada ou descartada.' })
  }

  // Idempotência: se já aceita ou rejeitada, retornar sucesso amigável sem duplicar fatura
  if (currentStatus === 'Aceita' || currentStatus === 'Rejeitada') {
    return e.json(200, {
      ok: true,
      already_answered: true,
      status: currentStatus,
      message: `A proposta já foi anteriormente respondida como "${currentStatus}".`,
      respondido_em: proposal.getString('respondido_em'),
      aprovador_nome: proposal.getString('aprovador_nome'),
      aprovador_email: proposal.getString('aprovador_email'),
    })
  }

  const nowIso = new Date().toISOString()
  const todayDate = nowIso.slice(0, 10)

  // Helper para obter nome do cliente para mensagens de notificação
  let clienteNomeMsg = 'Cliente'
  const clientePropId = proposal.getString('cliente')
  if (clientePropId) {
    try {
      const cRec = app.findRecordById('customers', clientePropId)
      if (cRec) {
        clienteNomeMsg =
          cRec.getString('nome_fantasia') || cRec.getString('nome_razao') || 'Cliente'
      }
    } catch (_) {}
  }

  // Helper para criar notificações in-app para o vendedor e administradores/gestores
  const criarNotificacoesProposta = function (tipoNotif, tituloNotif, mensagemNotif) {
    try {
      const colNotif = app.findCollectionByNameOrId('in_app_notifications')
      if (!colNotif) return

      const vendedorId = proposal.getString('vendedor')
      const targetUserIds = []

      if (vendedorId && targetUserIds.indexOf(vendedorId) === -1) {
        targetUserIds.push(vendedorId)
      }

      try {
        const adminRoles = app.findRecordsByFilter(
          'user_roles',
          `role = "Admin" || nivel_acesso = "Administrador" || nivel_acesso = "Gestor"`,
          '',
          100,
          0,
        )
        for (let r = 0; r < adminRoles.length; r++) {
          const uId = adminRoles[r].getString('user')
          if (uId && targetUserIds.indexOf(uId) === -1) {
            targetUserIds.push(uId)
          }
        }
      } catch (rolesErr) {
        console.warn('[route_public_proposals] Erro ao buscar roles de gestores/admin:', rolesErr)
      }

      if (targetUserIds.length === 0) {
        try {
          const allUsers = app.findRecordsByFilter('users', '', '-created', 5, 0)
          for (let u = 0; u < allUsers.length; u++) {
            if (targetUserIds.indexOf(allUsers[u].id) === -1) {
              targetUserIds.push(allUsers[u].id)
            }
          }
        } catch (_) {}
      }

      const proposalLink = '/propostas?id=' + proposal.id
      const dadosExtras = {
        proposta_id: proposal.id,
        proposta_numero: proposal.getString('numero'),
        cliente_nome: clienteNomeMsg,
        acao: acao,
        motivo: motivo || '',
        aprovador_nome: nomeAprovador,
        aprovador_email: emailAprovador,
      }

      for (let t = 0; t < targetUserIds.length; t++) {
        const destId = targetUserIds[t]
        try {
          const nRec = new Record(colNotif)
          nRec.set('destinatario_user', destId)
          nRec.set('user', destId)
          nRec.set('para_gestores', true)
          nRec.set('tipo', tipoNotif)
          nRec.set('titulo', tituloNotif)
          nRec.set('mensagem', mensagemNotif)
          nRec.set('link', proposalLink)
          nRec.set('link_acao', proposalLink)
          nRec.set('referencia_id', proposal.id)
          nRec.set('lida', false)
          nRec.set('dados_extras', dadosExtras)
          app.save(nRec)
        } catch (saveSingleErr) {
          console.warn(
            '[route_public_proposals] Erro ao salvar notificação individual:',
            saveSingleErr,
          )
        }
      }
    } catch (notifErr) {
      console.warn('[route_public_proposals] Falha ao disparar notificações de proposta:', notifErr)
    }
  }

  // ----------------------------------------------------
  // RECUSAR PROPOSTA
  // ----------------------------------------------------
  if (acao === 'recusar') {
    proposal.set('status', 'Rejeitada')
    proposal.set('public_response_at', nowIso)
    proposal.set('public_response_origin', clientIp || 'web_public')
    proposal.set('respondido_em', todayDate)
    proposal.set('motivo_recusa', motivo)
    proposal.set('cliente_ip', clientIp)
    proposal.set('aprovador_nome', nomeAprovador)
    proposal.set('aprovador_email', emailAprovador)
    proposal.set('origem_aprovacao', 'link_publico')
    app.save(proposal)

    logAudit(
      'proposta_recusada',
      `Proposta recusada online por ${nomeAprovador} (${emailAprovador}).${motivo ? ' Motivo: ' + motivo : ''}`,
      nomeAprovador,
      emailAprovador,
      { motivo: motivo, respondido_em: todayDate },
    )

    const numProp = proposal.getString('numero') || proposal.id
    const titRecusa = 'Proposta Recusada: Nº ' + numProp
    let msgRecusa =
      'O cliente ' +
      clienteNomeMsg +
      ' recusou a proposta Nº ' +
      numProp +
      ' através de ' +
      nomeAprovador +
      ' (' +
      emailAprovador +
      ').'
    if (motivo && motivo.trim()) {
      msgRecusa += ' Motivo informado: "' + motivo.trim() + '"'
    }
    criarNotificacoesProposta('proposta_recusada', titRecusa, msgRecusa)

    return e.json(200, {
      ok: true,
      status: 'Rejeitada',
      message: 'Proposta recusada com sucesso. Agradecemos pelo retorno.',
      respondido_em: todayDate,
      public_response_at: nowIso,
      aprovador_nome: nomeAprovador,
      aprovador_email: emailAprovador,
    })
  }

  // ----------------------------------------------------
  // ACEITAR PROPOSTA
  // ----------------------------------------------------
  proposal.set('status', 'Aceita')
  proposal.set('public_response_at', nowIso)
  proposal.set('public_response_origin', clientIp || 'web_public')
  proposal.set('respondido_em', todayDate)
  proposal.set('cliente_ip', clientIp)
  proposal.set('aprovador_nome', nomeAprovador)
  proposal.set('aprovador_email', emailAprovador)
  proposal.set('origem_aprovacao', 'link_publico')
  app.save(proposal)

  logAudit(
    'proposta_aprovada',
    `Proposta formalmente aceita e aprovada online por ${nomeAprovador} (${emailAprovador}).`,
    nomeAprovador,
    emailAprovador,
    { valor: proposal.getFloat('valor'), respondido_em: todayDate },
  )

  const numPropAprov = proposal.getString('numero') || proposal.id
  const titAprov = 'Proposta Aprovada: Nº ' + numPropAprov
  const msgAprov =
    'O cliente ' +
    clienteNomeMsg +
    ' aprovou a proposta comercial Nº ' +
    numPropAprov +
    ' através de ' +
    nomeAprovador +
    ' (' +
    emailAprovador +
    ') via link público seguro com validação de código.'
  criarNotificacoesProposta('proposta_aprovada', titAprov, msgAprov)

  // Atualizar quote para Aprovado
  const quoteId = proposal.getString('orcamento_origem')
  if (quoteId) {
    try {
      const q = app.findRecordById('quotes', quoteId)
      if (q) {
        q.set('status', 'Aprovado')
        app.save(q)
      }
    } catch (_) {}
  }

  // NOVO MODELO FINANCEIRO (FRENTE C):
  // 1. Geração de Notas Fiscais no valor INTEGRAL por natureza:
  //    - NF-e de materiais para o valor integral de PRODUTOS
  //    - NFS-e de serviços para o valor integral de SERVIÇOS
  //    NUNCA dividir o total pelo número de faturas!
  // 2. Contas a Receber (vencimentos) gerados SEPARADAMENTE das notas fiscais,
  //    conforme as condições comerciais descritas na proposta (ex: 3x Cartão de Crédito).
  // 3. Controle de pagamento: NF-e + NFS-e pagas juntas ou separadas.
  let generatedInvoicesCount = 0
  let valorSinal = 0
  let invoiceSinalCriada = null
  const valorTotal = proposal.getFloat('valor') || 0
  const clienteId = proposal.getString('cliente')
  const formaPagamentoTipo =
    proposal.getString('forma_pagamento_tipo') || '50% Sinal + 50% ao Término'
  const formaPagamentoDetalhe = proposal.getString('forma_pagamento_detalhe') || ''
  const prazoExecucao = proposal.getString('prazo_execucao') || ''
  const modoPagamento = proposal.getString('modo_pagamento_fiscal') || 'juntas'
  const cartaoModo = proposal.getString('cartao_modalidade') || 'parcelado'
  const taxaAntecipacao = proposal.getFloat('taxa_antecipacao_percentual') || 0

  try {
    const colInvoices = app.findCollectionByNameOrId('invoices')
    const existingInvoices = app.findRecordsByFilter(
      'invoices',
      `link_proposta = "${proposal.id}"`,
      '',
      10,
      0,
    )

    if (existingInvoices.length === 0 && clienteId && valorTotal > 0) {
      // 1. Calcular separação de produtos e serviços do orçamento de origem
      let valorProdutosIntegral = 0
      let valorServicosIntegral = 0
      let totalItensLidos = 0

      // REC-069 (fix estrutural): guardar os itens lidos para gravá-los em invoice_items
      // na fatura criada — a fatura-mãe nasce COM itens, nunca vazia.
      let qItems = []
      // v0.0.1073: brutos de leitura (antes do desconto) — alimentam desconto_itens
      // da fatura. Escopo: função do gerador (o else do desconto morre antes).
      let vCheiaMae = 0
      let vCheiaSrv = 0
      let freteEfetivoCalcRef = 0
      if (quoteId) {
        try {
          qItems = app.findRecordsByFilter('quote_items', `orcamento = "${quoteId}"`, '', 500, 0)
          for (let qi = 0; qi < qItems.length; qi++) {
            const it = qItems[qi]
            const sub =
              it.getFloat('subtotal') ||
              it.getFloat('quantidade') * it.getFloat('preco_unitario') ||
              0
            const ncm = it.getString('ncm') || ''
            const lc116 = it.getString('lc116') || ''
            const lc116Cod6 = it.getString('lc116_codigo6') || ''
            const codMun = it.getString('codigo_servico_municipal') || ''
            const tipoFiscal = it.getString('tipo_item_fiscal') || ''
            const tipoItem = it.getString('tipo_item') || ''
            // Classificação idêntica à da cópia de itens (abaixo): o tipo do produto
            // cadastrado também é fonte — itens de instalação/montagem podem ter NCM
            // preenchido e nenhum campo municipal (caso 436/26, que somava tudo como produto).
            let prodTipo = ''
            const prodIdSrv = it.getString('produto') || ''
            if (prodIdSrv) {
              try {
                const prodRecSrv = app.findRecordById('products', prodIdSrv)
                if (prodRecSrv) prodTipo = (prodRecSrv.getString('tipo') || '').toLowerCase().trim()
              } catch (_) {}
            }

            const isSrv =
              tipoFiscal === 'servico' ||
              tipoItem === 'servico' ||
              Boolean(lc116) ||
              Boolean(lc116Cod6) ||
              Boolean(codMun) ||
              prodTipo === 'servico' ||
              prodTipo === 'serviço' ||
              (!ncm && (it.getString('nome_item') || '').toLowerCase().includes('serviço'))
            if (isSrv) {
              valorServicosIntegral += sub
              vCheiaSrv += sub
            } else {
              valorProdutosIntegral += sub
              vCheiaMae += sub
            }
            totalItensLidos++
          }
        } catch (eQi) {
          console.warn('[route_public_proposals] Erro ao ler quote_items:', eQi)
        }
      }

      // Rateio por blocos da própria proposta (padrão CON-023):
      // desconto de materiais × desconto de serviços aplicados separadamente,
      // frete no lado produto (NF-e); conciliação proporcional fecha no total.
      const aplicarDescontoBloco = function (bruto, valorDesc, tipoDesc) {
        const b = Math.round(Math.max(0, Number(bruto) || 0) * 100) / 100
        if (b <= 0) return 0
        const v = Math.max(0, Number(valorDesc) || 0)
        if (v <= 0) return b
        const desc =
          tipoDesc === 'valor'
            ? Math.min(b, v)
            : Math.min(b, Math.round(((b * v) / 100) * 100) / 100)
        return Math.round((b - desc) * 100) / 100
      }

      if (totalItensLidos === 0 || (valorProdutosIntegral === 0 && valorServicosIntegral === 0)) {
        valorServicosIntegral = valorTotal
      } else {
        const freteBruto = proposal.getFloat('frete') || 0
        const descMatValor = proposal.getFloat('desconto_materiais_valor') || 0
        const descMatTipo = proposal.getString('desconto_materiais_tipo') || 'percentual'
        const descSrvValor = proposal.getFloat('desconto_servicos_valor') || 0
        const descSrvTipo = proposal.getString('desconto_servicos_tipo') || 'percentual'

        valorProdutosIntegral = aplicarDescontoBloco(
          valorProdutosIntegral,
          descMatValor,
          descMatTipo,
        )
        valorServicosIntegral = aplicarDescontoBloco(
          valorServicosIntegral,
          descSrvValor,
          descSrvTipo,
        )

        // Frete entra no lado produto, sem estourar o total da proposta
        const folgaItens =
          Math.round((valorTotal - valorProdutosIntegral - valorServicosIntegral) * 100) / 100
        const freteEfetivo = Math.max(0, Math.min(freteBruto, folgaItens))
        valorProdutosIntegral = Math.round((valorProdutosIntegral + freteEfetivo) * 100) / 100
        freteEfetivoCalcRef = freteEfetivo

        // Conciliação proporcional dos blocos de ITENS (frete fixo) para bater com o total
        const baseItens =
          Math.round((valorProdutosIntegral + valorServicosIntegral - freteEfetivo) * 100) / 100
        const alvoItens = Math.round((valorTotal - freteEfetivo) * 100) / 100
        if (baseItens > 0 && Math.abs(baseItens - alvoItens) > 0.05) {
          const fator = alvoItens / baseItens
          const novoProdItens =
            Math.round((valorProdutosIntegral - freteEfetivo) * fator * 100) / 100
          valorProdutosIntegral = Math.round((novoProdItens + freteEfetivo) * 100) / 100
          valorServicosIntegral = Math.round((alvoItens - novoProdItens) * 100) / 100
        }
      }

      // 2. Calcular parcelas / vencimentos do Contas a Receber
      const parseDays = function (text, fallback) {
        if (!text) return fallback
        const m = String(text).match(/\d+/)
        return m ? parseInt(m[0], 10) : fallback
      }

      const parseInstallments = function (text, fallback) {
        if (!text) return fallback
        const m = String(text).match(/\d+/)
        return m ? Math.max(1, parseInt(m[0], 10)) : fallback
      }

      const addDays = function (baseDateStr, days) {
        const d = new Date(baseDateStr)
        d.setDate(d.getDate() + days)
        return d.toISOString().slice(0, 10)
      }

      const installments = []

      // Checar se é cartão de crédito antecipado
      const isCartaoAntecipado = cartaoModo === 'antecipado'
      if (isCartaoAntecipado) {
        const vBruto = valorTotal
        const vLiq =
          taxaAntecipacao > 0
            ? Math.round(vBruto * (1 - taxaAntecipacao / 100) * 100) / 100
            : vBruto
        installments.push({
          dueDate: todayDate,
          value: vLiq,
          valorBruto: vBruto,
          label: `Cartão Antecipação Total (${taxaAntecipacao}% taxa desc.)`,
        })
      } else if (formaPagamentoTipo === 'À Vista') {
        installments.push({
          dueDate: todayDate,
          value: valorTotal,
          label: 'Parcela única à vista',
        })
      } else if (formaPagamentoTipo.indexOf('Faturado') === 0) {
        const days = parseDays(formaPagamentoDetalhe, 30)
        installments.push({
          dueDate: addDays(todayDate, days),
          value: valorTotal,
          label: 'Faturado para ' + days + ' dias',
        })
      } else if (formaPagamentoTipo.indexOf('Parcelas') === 0) {
        const n = parseInstallments(formaPagamentoDetalhe, 3)
        const partValue = Math.round((valorTotal / n) * 100) / 100
        let accumulated = 0
        for (let i = 1; i <= n; i++) {
          const isLast = i === n
          const val = isLast ? Math.round((valorTotal - accumulated) * 100) / 100 : partValue
          accumulated += val
          installments.push({
            dueDate: addDays(todayDate, i * 30),
            value: val,
            label: 'Parcela ' + i + '/' + n,
          })
        }
      } else if (formaPagamentoTipo.indexOf('50% Sinal') !== -1) {
        const half1 = Math.round(valorTotal * 0.5 * 100) / 100
        const half2 = Math.round((valorTotal - half1) * 100) / 100
        const prazoDias = parseDays(prazoExecucao, 30)
        installments.push({
          dueDate: todayDate,
          value: half1,
          label: 'Entrada / Sinal 50%',
        })
        installments.push({
          dueDate: addDays(todayDate, prazoDias),
          value: half2,
          label: 'Término da obra (50% - ' + prazoDias + ' dias)',
        })
      } else if (formaPagamentoTipo.indexOf('Sinal') === 0) {
        let percentualSinal = 30
        const matchPercent = formaPagamentoDetalhe.match(/(\d{1,2})\s*%/)
        if (matchPercent) {
          percentualSinal = Math.min(95, Math.max(5, parseInt(matchPercent[1], 10)))
        }

        let numParcelas = 3
        const matchParc = formaPagamentoDetalhe.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
        if (matchParc) {
          numParcelas = Math.min(24, Math.max(1, parseInt(matchParc[1], 10)))
        } else {
          const nums = formaPagamentoDetalhe.match(/\d+/g)
          if (nums && nums.length >= 2) {
            numParcelas = Math.min(24, Math.max(1, parseInt(nums[1], 10)))
          }
        }

        const vSinal = Math.round(valorTotal * (percentualSinal / 100) * 100) / 100
        const restante = valorTotal - vSinal

        installments.push({
          dueDate: todayDate,
          value: vSinal,
          label: 'Sinal (' + percentualSinal + '%)',
        })

        const valorParcela = Math.round((restante / numParcelas) * 100) / 100
        let accRestante = 0
        for (let i = 1; i <= numParcelas; i++) {
          const isLast = i === numParcelas
          const val = isLast ? Math.round((restante - accRestante) * 100) / 100 : valorParcela
          accRestante += val
          installments.push({
            dueDate: addDays(todayDate, i * 30),
            value: val,
            label: 'Parcela ' + i + '/' + numParcelas,
          })
        }
      } else {
        installments.push({
          dueDate: todayDate,
          value: valorTotal,
          label: 'Valor total da proposta aceita',
        })
      }

      // DESCONTO POR BLOCO EM CAMPO PRÓPRIO (v0.0.1073 — regra permanente):
      // invoice_items nasce com valor CHEIO (subtotal/preco_unitario de tabela);
      // o desconto do bloco (materiais −5% / serviços −10%) NÃO é mais assado no
      // unitário — cada fatura guarda o desconto do SEU bloco em desconto_itens e
      // os totais (valor/valor_produtos/valor_servicos) seguem LÍQUIDOS. A emissão
      // distribui o desconto por item (vDesc/vDescIncond). Itens antigos (subtotal
      // já líquido) continuam funcionando: sem desconto_itens (> 0), a emissão
      // trata subtotal como cheio sem desconto (comportamento anterior).
      // Próximo número sequencial
      let nextSeqNum = 1
      try {
        const lastInvs = app.findRecordsByFilter('invoices', '', '-created', 10, 0)
        for (let j = 0; j < lastInvs.length; j++) {
          const nStr = lastInvs[j].getString('numero') || ''
          const m = nStr.match(/\d+/)
          if (m && m[0]) {
            const parsedN = parseInt(m[0], 10)
            if (parsedN >= nextSeqNum) nextSeqNum = parsedN + 1
          }
        }
      } catch (_) {}

      // Montar duplicatas para a NF-e se houver produtos
      const duplicatasNfe = []
      if (valorProdutosIntegral > 0) {
        const nInst = installments.length
        let accProd = 0
        for (let di = 0; di < nInst; di++) {
          const isL = di === nInst - 1
          const proporcao = installments[di].value / valorTotal
          const vDup = isL
            ? Math.round((valorProdutosIntegral - accProd) * 100) / 100
            : Math.round(valorProdutosIntegral * proporcao * 100) / 100
          accProd += vDup
          duplicatasNfe.push({
            numero: String(di + 1).padStart(3, '0'),
            data_vencimento: installments[di].dueDate,
            valor: vDup,
          })
        }
      }

      // NOVO MODELO FINANCEIRO 2026:
      // O aceite/mudança de status da proposta gera SOMENTE a REC-mãe aguardando emissão,
      // sem vencimentos prévios (vencimentos nascem na emissão efetiva da nota fiscal).
      const isMista = valorProdutosIntegral > 0 && valorServicosIntegral > 0
      // Padrão CON-023: a mãe de proposta mista é a NF-e de materiais (produtos + frete);
      // os serviços saem na fatura-filha NFS-e criada abaixo.
      const defaultTipo = valorProdutosIntegral > 0 ? 'produto' : 'servico'
      const maeNum = 'REC-' + String(nextSeqNum++).padStart(4, '0')
      const maeInv = new Record(colInvoices)
      maeInv.set('numero', maeNum)
      maeInv.set('cliente', clienteId)
      maeInv.set('tipo', defaultTipo)
      maeInv.set('data_emissao', todayDate)
      // Mãe mista é a NF-e de materiais: a nota_divisao de desdobramento de
      // produto é dela (a filha NFS-e criada abaixo recebe 'desdobrada_servico').
      if (isMista) maeInv.set('nota_divisao', 'desdobrada_produto')
      // SEM vencimento prévio
      maeInv.set('status', 'Rascunho')
      maeInv.set('valor', valorTotal)
      maeInv.set('valor_produtos', valorProdutosIntegral)
      maeInv.set('valor_servicos', valorServicosIntegral)
      // DESCONTO POR BLOCO EM CAMPO PRÓPRIO (v0.0.1073 — regra permanente):
      // invoice_items nasce com valor CHEIO (subtotal/preco_unitario de tabela);
      // o desconto do bloco (materiais −5% / serviços −10%) NÃO é mais assado no
      // unitário — cada fatura guarda o desconto do SEU bloco em desconto_itens e
      // os totais (valor/valor_produtos/valor_servicos) seguem LÍQUIDOS. A emissão
      // distribui o desconto por item (vDesc/vDescIncond). Itens antigos (subtotal
      // já líquido) continuam funcionando: sem desconto_itens (> 0), a emissão
      // trata subtotal como cheio sem desconto (comportamento anterior).
      // descontoItensMae = desconto de MATERIAIS apenas (frete não é desconto);
      // vCheiaMae/vCheiaSrv são os brutos de leitura (antes de aplicarDescontoBloco).
      // Frete do lado produto (freteEfetivoCalcRef) não é desconto.
      const descontoItensMae =
        Math.round((vCheiaMae - (valorProdutosIntegral - freteEfetivoCalcRef)) * 100) / 100
      const descontoItensSrv = Math.round((vCheiaSrv - valorServicosIntegral) * 100) / 100
      maeInv.set('desconto_itens', descontoItensMae > 0 ? descontoItensMae : 0)
      // (v0.0.1074) set de desconto_itens da FILHA era feito aqui com filhaSrv ainda
      // não declarada (TDZ/ReferenceError quebrava TODO aceite com fatura). O set
      // equivalente existe no bloco de criação da filha (logo abaixo, junto dos
      // demais campos) — aqui é apenas a MÃE.
      if (valorProdutosIntegral > 0) maeInv.set('status_produto', 'Pendente')
      if (valorServicosIntegral > 0) maeInv.set('status_servico', 'Pendente')
      maeInv.set('custo_total', 0)
      maeInv.set('margem', 100)
      maeInv.set('provedor', 'manual')
      maeInv.set('link_proposta', proposal.id)
      if (quoteId) maeInv.set('link_orcamento', quoteId)
      if (!isMista) {
        maeInv.set(
          'nota_divisao',
          valorProdutosIntegral > 0 ? 'desdobrada_produto' : 'desdobrada_servico',
        )
      }
      maeInv.set('tipo_documento_financeiro', 'fatura_mae')
      maeInv.set('financeiro_status_detalhe', 'Aguardando emissão de nota para gerar vencimentos')
      maeInv.set(
        'observacoes',
        `Faturamento da Proposta ${proposal.getString('numero')} — Aguardando emissão fiscal para gerar vencimentos.${
          isMista
            ? ` Bipartida: Produtos R$ ${valorProdutosIntegral.toFixed(2)} e Serviços R$ ${valorServicosIntegral.toFixed(2)}.`
            : ''
        } [Aprovado por: ${nomeAprovador}]`,
      )
      maeInv.set('historico_status', [
        {
          data: nowIso,
          status_anterior: '',
          novo_status: 'Rascunho',
          motivo: `Faturamento gerado a partir do aceite da Proposta ${proposal.getString('numero')} (Aguardando Emissão, sem vencimentos prévios)`,
        },
      ])
      app.save(maeInv)

      // Padrão CON-023 (desdobramento de proposta mista): mãe NF-e (produtos + frete)
      // + fatura-filha NFS-e (serviços) — o valor de serviços nunca fica dentro da NF-e.
      let filhaSrv = null
      if (isMista && valorServicosIntegral > 0) {
        try {
          const srvNum = maeNum + '-SRV'
          filhaSrv = new Record(colInvoices)
          filhaSrv.set('fatura_pai', maeInv.id)
          filhaSrv.set('numero', srvNum)
          filhaSrv.set('cliente', clienteId)
          filhaSrv.set('tipo', 'servico')
          filhaSrv.set('data_emissao', todayDate)
          filhaSrv.set('status', 'Rascunho')
          filhaSrv.set('valor', valorServicosIntegral)
          filhaSrv.set('valor_produtos', 0)
          filhaSrv.set('valor_servicos', valorServicosIntegral)
          filhaSrv.set('desconto_itens', descontoItensSrv > 0 ? descontoItensSrv : 0)
          filhaSrv.set('status_servico', 'Pendente')
          filhaSrv.set('custo_total', 0)
          filhaSrv.set('margem', 100)
          filhaSrv.set('provedor', 'manual')
          if (quoteId) filhaSrv.set('link_orcamento', quoteId)
          filhaSrv.set('link_proposta', proposal.id)
          filhaSrv.set('nota_divisao', 'desdobrada_servico')
          filhaSrv.set(
            'financeiro_status_detalhe',
            'Aguardando emissão de nota para gerar vencimentos',
          )
          filhaSrv.set(
            'observacoes',
            `Faturamento da Proposta ${proposal.getString('numero')} — bloco de SERVIÇOS (NFS-e) de R$ ${valorServicosIntegral.toFixed(2)}, desdobramento da fatura-mãe ${maeNum} (padrão CON-023). [Aprovado por: ${nomeAprovador}]`,
          )
          filhaSrv.set('historico_status', [
            {
              data: nowIso,
              status_anterior: '',
              novo_status: 'Rascunho',
              motivo: `Fatura-filha NFS-e de serviços gerada pelo aceite da Proposta ${proposal.getString('numero')} (desdobramento padrão CON-023 da fatura-mãe ${maeNum})`,
            },
          ])
          app.save(filhaSrv)
          generatedInvoicesCount++
          console.log(
            `[route_public_proposals] Fatura-filha NFS-e ${srvNum} criada (R$ ${valorServicosIntegral.toFixed(2)}) para proposta mista ${proposal.getString('numero')}`,
          )
        } catch (eFilha) {
          console.warn('[route_public_proposals] Erro ao criar fatura-filha NFS-e:', eFilha)
          filhaSrv = null
        }
      }

      // REC-069 (fix estrutural): copiar os itens do orçamento para invoice_items
      // vinculados à fatura criada. Itens de serviço vão para fatura de serviço,
      // itens de produto para a de produto/mãe. Idempotente por fatura criada.
      try {
        if (qItems.length > 0) {
          const colInvItems = app.findCollectionByNameOrId('invoice_items')
          const faturaTipo = maeInv.getString('tipo') || 'servico'
          for (let qi2 = 0; qi2 < qItems.length; qi2++) {
            const qIt = qItems[qi2]
            const subIt =
              qIt.getFloat('subtotal') ||
              qIt.getFloat('quantidade') * qIt.getFloat('preco_unitario') ||
              0
            const prodIdIt = qIt.getString('produto')
            const tipoFiscalIt = qIt.getString('tipo_item_fiscal') || ''
            const tipoItemIt = qIt.getString('tipo_item') || ''
            let prodRecIt = null
            if (prodIdIt) {
              try {
                prodRecIt = app.findFirstRecordByData('products', 'id', prodIdIt)
              } catch (_) {}
            }
            const prodTipoIt = prodRecIt
              ? (prodRecIt.getString('tipo') || '').toLowerCase().trim()
              : ''
            const isSrvIt =
              tipoFiscalIt === 'servico' ||
              tipoItemIt === 'servico' ||
              Boolean(qIt.getString('lc116') || qIt.getString('lc116_codigo6')) ||
              Boolean(qIt.getString('codigo_servico_municipal')) ||
              prodTipoIt === 'servico' ||
              prodTipoIt === 'serviço'

            // Só grava o item na fatura correspondente ao seu tipo
            // (mista: itens de serviço vão para a filha NFS-e; produtos ficam na mãe NF-e)
            const isMaeProduto = (maeInv.getString('tipo') || '') === 'produto'
            let faturaAlvoId = null
            if (isSrvIt && filhaSrv) {
              faturaAlvoId = filhaSrv.id
            } else if (isSrvIt && !isMaeProduto) {
              faturaAlvoId = maeInv.id
            } else if (!isSrvIt && isMaeProduto) {
              faturaAlvoId = maeInv.id
            }
            if (!faturaAlvoId) continue

            // Disciplina fiscal: serviço NUNCA leva NCM/CFOP; produto NUNCA leva campos municipais
            const novoItem = new Record(colInvItems)
            novoItem.set('fatura', faturaAlvoId)
            novoItem.set('produto', prodIdIt || '')
            novoItem.set('nome_item', qIt.getString('nome_item') || 'Item da Fatura')
            novoItem.set('quantidade', qIt.getFloat('quantidade') || 1)
            novoItem.set('preco_unitario', qIt.getFloat('preco_unitario') || subIt)
            novoItem.set('subtotal', subIt)
            // v0.0.1073: item nasce com valor CHEIO (subtotal de tabela, sem assar
            // desconto no unitário) — o desconto do bloco fica em desconto_itens da
            // fatura e a emissão distribui por item (vDesc/vDescIncond).
            novoItem.set('valor_desconto', 0)
            novoItem.set(
              'custo_unitario',
              prodRecIt ? prodRecIt.getFloat('custo_unitario') || 0 : 0,
            )
            novoItem.set(
              'ncm',
              isSrvIt
                ? ''
                : qIt.getString('ncm') || (prodRecIt ? prodRecIt.getString('ncm') || '' : ''),
            )
            novoItem.set(
              'cfop',
              isSrvIt
                ? ''
                : qIt.getString('cfop') || (prodRecIt ? prodRecIt.getString('cfop') || '' : ''),
            )
            novoItem.set(
              'codigo_emissao',
              isSrvIt
                ? qIt.getString('codigo_emissao') ||
                    (prodRecIt ? prodRecIt.getString('codigo_emissao') || '' : '')
                : '',
            )
            novoItem.set(
              'codigo_municipal',
              isSrvIt
                ? qIt.getString('codigo_servico_municipal') ||
                    (prodRecIt ? prodRecIt.getString('codigo_municipal') || '' : '')
                : '',
            )
            novoItem.set(
              'cnae',
              isSrvIt
                ? qIt.getString('cnae') || (prodRecIt ? prodRecIt.getString('cnae') || '' : '')
                : '',
            )
            novoItem.set(
              'lc116',
              isSrvIt
                ? qIt.getString('lc116') || (prodRecIt ? prodRecIt.getString('lc116') || '' : '')
                : '',
            )
            novoItem.set('lc116_codigo6', isSrvIt ? qIt.getString('lc116_codigo6') || '' : '')
            app.save(novoItem)
          }
          console.log(
            `[route_public_proposals] Itens copiados para invoice_items — mãe ${maeInv.getString('numero')}${filhaSrv ? ' + filha ' + filhaSrv.getString('numero') : ''}`,
          )
        }
      } catch (eItens) {
        console.warn('[route_public_proposals] Erro ao copiar itens para invoice_items:', eItens)
      }

      generatedInvoicesCount++
    }
  } catch (invErr) {
    console.warn('[route_public_proposals] Erro ao criar faturas financeiras:', invErr)
  }

  // Gerar projeto automático atrelado à proposta aprovada
  let generatedProjectId = null
  try {
    const colProjects = app.findCollectionByNameOrId('projects')
    const existingProjects = app.findRecordsByFilter(
      'projects',
      `proposta = "${proposal.id}"`,
      '',
      1,
      0,
    )

    if (existingProjects.length === 0 && colProjects) {
      let custoMateriaisPrevisto = 0
      if (quoteId) {
        try {
          const qItems = app.findRecordsByFilter(
            'quote_items',
            `orcamento = "${quoteId}"`,
            '',
            200,
            0,
          )
          for (let qi = 0; qi < qItems.length; qi++) {
            const it = qItems[qi]
            const qtd = it.getFloat('quantidade') || 0
            const prodId = it.getString('produto')
            let itemCusto = 0
            if (prodId) {
              try {
                const pr = app.findRecordById('products', prodId)
                if (pr) {
                  itemCusto = pr.getFloat('custo_unitario') || pr.getFloat('ultimo_preco_pago') || 0
                }
              } catch (_) {}
            }
            custoMateriaisPrevisto += qtd * itemCusto
          }
        } catch (_) {}
      }

      let prazoDias = 1
      if (prazoExecucao) {
        const mPrazo = String(prazoExecucao).match(/\d+/)
        if (mPrazo) prazoDias = Math.max(1, parseInt(mPrazo[0], 10))
      }
      const custoMoPrevisto = Math.round(prazoDias * 206.67 * 100) / 100
      custoMateriaisPrevisto = Math.round(custoMateriaisPrevisto * 100) / 100
      const totalOrcamentoPrevisto =
        Math.round((custoMateriaisPrevisto + custoMoPrevisto) * 100) / 100

      let nextPrjNum = 1
      try {
        const lastPrjs = app.findRecordsByFilter('projects', '', '-created', 10, 0)
        for (let pj = 0; pj < lastPrjs.length; pj++) {
          const cod = lastPrjs[pj].getString('codigo') || ''
          const mCod = cod.match(/\d+/)
          if (mCod && mCod[0]) {
            const parsedCod = parseInt(mCod[0], 10)
            if (parsedCod >= nextPrjNum) nextPrjNum = parsedCod + 1
          }
        }
      } catch (_) {}

      const prjCodigo = 'PRJ-' + String(nextPrjNum).padStart(4, '0')
      const prjNome =
        'Projeto ' +
        proposal.getString('numero') +
        (proposal.getString('descricao') ? ' - ' + proposal.getString('descricao') : '')

      const dFim = new Date(todayDate)
      dFim.setDate(dFim.getDate() + prazoDias)
      const dataFimPrevista = dFim.toISOString().slice(0, 10)

      const prj = new Record(colProjects)
      prj.set('nome', prjNome.slice(0, 150))
      prj.set('codigo', prjCodigo)
      prj.set(
        'descricao',
        'Projeto gerado automaticamente pelo aceite público da Proposta ' +
          proposal.getString('numero') +
          ' por ' +
          nomeAprovador +
          ' (' +
          emailAprovador +
          '). Prazo estimado: ' +
          prazoDias +
          ' dias.',
      )
      if (clienteId) prj.set('cliente', clienteId)
      prj.set('status', 'em_andamento')
      prj.set('origem', 'Proposta')
      prj.set('proposta', proposal.id)
      prj.set('valor_contratado', valorTotal)
      prj.set('orcamento_previsto', totalOrcamentoPrevisto)
      prj.set('orcamento_materiais_previsto', custoMateriaisPrevisto)
      prj.set('orcamento_mo_previsto', custoMoPrevisto)
      prj.set('prazo_dias_previsto', prazoDias)
      prj.set('data_inicio_prevista', todayDate)
      prj.set('data_fim_prevista', dataFimPrevista)
      const vendId = proposal.getString('vendedor')
      if (vendId) prj.set('responsavel', vendId)
      prj.set(
        'observacoes',
        'Custo previsto estimado: R$ ' +
          totalOrcamentoPrevisto.toFixed(2) +
          ' (Materiais: R$ ' +
          custoMateriaisPrevisto.toFixed(2) +
          ' + Equipe padrão: R$ ' +
          custoMoPrevisto.toFixed(2) +
          ' por ' +
          prazoDias +
          ' dias). Aprovado por: ' +
          nomeAprovador +
          ' (' +
          emailAprovador +
          ').',
      )

      app.save(prj)
      generatedProjectId = prj.id
    }
  } catch (prjErr) {
    console.warn('[route_public_proposals] Erro ao criar projeto automático:', prjErr)
  }

  return e.json(200, {
    ok: true,
    status: 'Aceita',
    message: 'Proposta aceita com sucesso!',
    respondido_em: todayDate,
    aprovador_nome: nomeAprovador,
    aprovador_email: emailAprovador,
    invoices_geradas: generatedInvoicesCount,
    sinal_gerado: Boolean(invoiceSinalCriada),
    valor_sinal: valorSinal,
    invoice_sinal: invoiceSinalCriada,
    projeto_gerado: Boolean(generatedProjectId),
  })
})

// 5. GET: Obter a trilha completa de aprovação (autenticada para usuários do sistema)
routerAdd(
  'GET',
  '/backend/v1/propostas/{id}/trilha-aprovacao',
  (e) => {
    // Decode UTF-8 (bytes JSON → string) — DENTRO do callback (scoping JSVM).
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

    let proposalId = ''
    try {
      proposalId = e.request.pathValue('id')
    } catch (_) {}
    if (!proposalId) {
      return e.json(400, { ok: false, message: 'ID da proposta não informado' })
    }

    const app = typeof $app !== 'undefined' ? $app : e.app

    let proposal = null
    try {
      proposal = app.findRecordById('proposals', proposalId)
    } catch (_) {}

    if (!proposal) {
      return e.json(404, { ok: false, message: 'Proposta não encontrada' })
    }

    // Helper inline mascarar e-mail
    const maskEmail = function (email) {
      if (!email || !email.includes('@')) return email || ''
      const parts = email.split('@')
      const user = parts[0]
      const domain = parts[1]
      if (user.length <= 2) return user[0] + '***@' + domain
      return user.substring(0, 2) + '***@' + domain
    }

    // Buscar eventos da trilha auditável
    let trailRecords = []
    try {
      trailRecords = app.findRecordsByFilter(
        'proposal_audit_trail',
        `proposta = "${proposal.id}"`,
        'created',
        200,
        0,
      )
    } catch (err) {
      console.warn('[trilha-aprovacao] Erro ao buscar registros de auditoria:', err)
    }

    // Combinar com o snapshot na proposta e com envios de email históricos
    let jsonTrail = proposal.get('trilha_aprovacao') || []
    if (typeof jsonTrail === 'string') {
      try {
        jsonTrail = JSON.parse(jsonTrail)
      } catch (_) {
        jsonTrail = []
      }
    }
    if (!Array.isArray(jsonTrail)) jsonTrail = []

    let emailHistory = []
    try {
      const rawHist = proposal.get('historico_envios_email')
      if (Array.isArray(rawHist)) {
        if (rawHist.length > 0 && typeof rawHist[0] === 'number') {
          // v0.0.635: decode UTF-8-safe (String.fromCharCode é ASCII-only e corrompia acentos)
          const decoded = __decodeUtf8Bytes.apply(
            null,
            rawHist.filter((b) => b > 0),
          )
          emailHistory = JSON.parse(decoded)
        } else {
          emailHistory = rawHist
        }
      } else if (typeof rawHist === 'string' && rawHist.trim()) {
        emailHistory = JSON.parse(rawHist)
      }
    } catch (_) {
      emailHistory = []
    }
    if (!Array.isArray(emailHistory)) emailHistory = []

    const formattedTrail = []

    // 1. Adicionar envios de e-mail / link como eventos da trilha
    for (let m = 0; m < emailHistory.length; m++) {
      const eh = emailHistory[m]
      formattedTrail.push({
        id: 'email_' + m,
        tipo_evento: 'envio_email_proposta',
        descricao: eh.sucesso
          ? `Proposta enviada por e-mail para ${maskEmail(eh.destinatario || '')}`
          : `Tentativa de envio por e-mail para ${maskEmail(eh.destinatario || '')} com falha: ${eh.erro || 'Erro'}`,
        nome_ator: eh.enviado_por || 'Sistema',
        email_ator: eh.destinatario || '',
        data_hora: eh.data_envio || proposal.getString('created'),
        dados_extras: {
          assunto: eh.assunto,
          sucesso: eh.sucesso,
        },
      })
    }

    // 2. Adicionar registros da coleção de auditoria
    for (let t = 0; t < trailRecords.length; t++) {
      const tr = trailRecords[t]
      formattedTrail.push({
        id: tr.id,
        tipo_evento: tr.getString('tipo_evento'),
        descricao: tr.getString('descricao'),
        nome_ator: tr.getString('nome_ator'),
        email_ator: tr.getString('email_ator'),
        ip_origem: tr.getString('ip_origem'),
        dados_extras: tr.get('dados_extras'),
        data_hora: tr.getString('data_hora') || tr.getString('created'),
      })
    }

    // Se a coleção estruturada estiver vazia, usar os eventos do JSON
    if (trailRecords.length === 0 && jsonTrail.length > 0) {
      for (let j = 0; j < jsonTrail.length; j++) {
        const jt = jsonTrail[j]
        formattedTrail.push({
          id: 'json_' + j,
          tipo_evento: jt.tipo_evento || 'evento_geral',
          descricao: jt.descricao || '',
          nome_ator: jt.nome_ator || '',
          email_ator: jt.email_ator || '',
          ip_origem: jt.ip_origem || '',
          dados_extras: jt.dados_extras || {},
          data_hora: jt.data_hora || proposal.getString('created'),
        })
      }
    }

    // Ordenar cronologicamente
    formattedTrail.sort((a, b) => {
      const da = new Date(a.data_hora || 0).getTime()
      const db = new Date(b.data_hora || 0).getTime()
      return da - db
    })

    return e.json(200, {
      ok: true,
      proposal_id: proposal.id,
      proposal_numero: proposal.getString('numero'),
      status: proposal.getString('status'),
      aprovador_nome: proposal.getString('aprovador_nome') || null,
      aprovador_email: proposal.getString('aprovador_email') || null,
      origem_aprovacao: proposal.getString('origem_aprovacao') || null,
      respondido_em: proposal.getString('respondido_em') || null,
      motivo_recusa: proposal.getString('motivo_recusa') || null,
      trail: formattedTrail,
    })
  },
  $apis.requireAuth(),
)
