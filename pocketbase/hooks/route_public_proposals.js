// pb_hooks/route_public_proposals.js
// Rota pública para visualização e resposta (Aceitar / Recusar) de propostas comerciais
// Permite que clientes acessem via token único sem autenticação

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
    // Tentar fallback por ID caso o token passado seja o id da proposta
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
      condicoes_pagamento_texto: proposal.getString('condicoes_pagamento_texto'),
      condicoes_garantia_texto: proposal.getString('condicoes_garantia_texto'),
      observacoes_padrao_texto: proposal.getString('observacoes_padrao_texto'),
      meios_pagamento: proposal.get('meios_pagamento'),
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
    },
  })
})

// POST: Aceitar ou Recusar proposta
routerAdd('POST', '/backend/v1/rd/public/propostas/{token}/responder', (e) => {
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
  let clientIp = ''
  try {
    clientIp = (e.request && e.request.remoteAddr) || (e.realIP && e.realIP()) || ''
  } catch (_) {}

  if (acao !== 'aceitar' && acao !== 'recusar') {
    return e.json(400, { ok: false, message: 'Ação inválida. Use "aceitar" ou "recusar".' })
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

      // 1. Incluir o vendedor responsável se existir
      if (vendedorId && targetUserIds.indexOf(vendedorId) === -1) {
        targetUserIds.push(vendedorId)
      }

      // 2. Localizar usuários Admin e Gestores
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

      // 3. Fallback adicional caso nenhuma role seja retornada: buscar superusers/primeiro user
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
      }

      // Disparar uma notificação por usuário destinatário
      for (let t = 0; t < targetUserIds.length; t++) {
        const destId = targetUserIds[t]
        try {
          const nRec = new Record(colNotif)
          nRec.set('destinatario_user', destId)
          nRec.set('user', destId) // campo user suportado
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

  if (acao === 'recusar') {
    proposal.set('status', 'Rejeitada')
    proposal.set('public_response_at', nowIso)
    proposal.set('public_response_origin', clientIp || 'web_public')
    proposal.set('respondido_em', todayDate)
    proposal.set('motivo_recusa', motivo)
    proposal.set('cliente_ip', clientIp)
    app.save(proposal)

    // Criar notificações in-app para vendedor e gestores
    const numProp = proposal.getString('numero') || proposal.id
    const titRecusa = 'Proposta Recusada: Nº ' + numProp
    let msgRecusa = 'O cliente ' + clienteNomeMsg + ' recusou a proposta Nº ' + numProp + '.'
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
    })
  }

  // AÇÃO: ACEITAR
  proposal.set('status', 'Aceita')
  proposal.set('public_response_at', nowIso)
  proposal.set('public_response_origin', clientIp || 'web_public')
  proposal.set('respondido_em', todayDate)
  proposal.set('cliente_ip', clientIp)
  app.save(proposal)

  // Criar notificações in-app para vendedor e gestores
  const numPropAprov = proposal.getString('numero') || proposal.id
  const titAprov = 'Proposta Aprovada: Nº ' + numPropAprov
  const msgAprov =
    'O cliente ' +
    clienteNomeMsg +
    ' aprovou a proposta comercial Nº ' +
    numPropAprov +
    ' via link público.'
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

  // Gerar contas a receber completas no módulo Financeiro (invoices)
  // seguindo a mesma regra de parcelas e sinal do aceite manual
  let generatedInvoicesCount = 0
  let valorSinal = 0
  let invoiceSinalCriada = null
  // proposal.getFloat('valor') contém o valor final líquido da proposta gravado no formulário
  const valorTotal = proposal.getFloat('valor') || 0
  const clienteId = proposal.getString('cliente')
  const formaPagamentoTipo =
    proposal.getString('forma_pagamento_tipo') || '50% Sinal + 50% ao Término'
  const formaPagamentoDetalhe = proposal.getString('forma_pagamento_detalhe') || ''
  const prazoExecucao = proposal.getString('prazo_execucao') || ''

  try {
    const colInvoices = app.findCollectionByNameOrId('invoices')

    // Verificar idempotência: se já existem faturas vinculadas à proposta
    const existingInvoices = app.findRecordsByFilter(
      'invoices',
      `link_proposta = "${proposal.id}"`,
      '',
      10,
      0,
    )

    if (existingInvoices.length === 0 && clienteId && valorTotal > 0) {
      // Helper para extrair dias
      const parseDays = function (text, fallback) {
        if (!text) return fallback
        const m = String(text).match(/\d+/)
        return m ? parseInt(m[0], 10) : fallback
      }

      // Helper para extrair parcelas
      const parseInstallments = function (text, fallback) {
        if (!text) return fallback
        const m = String(text).match(/\d+/)
        return m ? Math.max(1, parseInt(m[0], 10)) : fallback
      }

      // Helper para somar dias a uma data
      const addDays = function (baseDateStr, days) {
        const d = new Date(baseDateStr)
        d.setDate(d.getDate() + days)
        return d.toISOString().slice(0, 10)
      }

      const installments = []

      // 1. À Vista
      if (formaPagamentoTipo === 'À Vista') {
        installments.push({
          dueDate: todayDate,
          value: valorTotal,
          label: 'Parcela única à vista',
        })
      }
      // 2. Faturado _____ dias
      else if (formaPagamentoTipo.indexOf('Faturado') === 0) {
        const days = parseDays(formaPagamentoDetalhe, 30)
        installments.push({
          dueDate: addDays(todayDate, days),
          value: valorTotal,
          label: 'Faturado para ' + days + ' dias',
        })
      }
      // 3. Parcelas _____
      else if (formaPagamentoTipo.indexOf('Parcelas') === 0) {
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
      }
      // 4. 50% Sinal + 50% ao Término
      else if (formaPagamentoTipo.indexOf('50% Sinal') !== -1) {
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
      }
      // 5. Sinal (30% a 50%) + Parcelas (2 a 5)
      else if (formaPagamentoTipo.indexOf('Sinal') === 0) {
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
      }
      // Fallback
      else {
        installments.push({
          dueDate: todayDate,
          value: valorTotal,
          label: 'Valor total da proposta aceita',
        })
      }

      // Descobrir maior número de fatura existente para continuar sequência REC-XXXX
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

      const totalInst = installments.length
      for (let idx = 0; idx < totalInst; idx++) {
        const item = installments[idx]
        const invoiceNumero = 'REC-' + String(nextSeqNum++).padStart(4, '0')
        const obs =
          'Proposta ' +
          proposal.getString('numero') +
          ' — ' +
          item.label +
          ' (' +
          (idx + 1) +
          '/' +
          totalInst +
          '). ' +
          (proposal.getString('descricao') ? 'Assunto: ' + proposal.getString('descricao') : '')

        const inv = new Record(colInvoices)
        inv.set('numero', invoiceNumero)
        inv.set('cliente', clienteId)
        inv.set('tipo', 'servico')
        inv.set('data_emissao', todayDate)
        inv.set('data_vencimento', item.dueDate)
        inv.set('status', 'Emitida')
        inv.set('valor', item.value)
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', 'manual')
        inv.set('link_proposta', proposal.id)
        if (quoteId) inv.set('link_orcamento', quoteId)
        inv.set('observacoes', obs.trim())
        inv.set('historico_status', [
          {
            data: nowIso,
            status_anterior: '',
            novo_status: 'Emitida',
            motivo:
              'Gerada automaticamente via aceite público da Proposta ' +
              proposal.getString('numero'),
          },
        ])
        app.save(inv)
        generatedInvoicesCount++

        if (idx === 0) {
          valorSinal = item.value
          invoiceSinalCriada = {
            id: inv.id,
            numero: invoiceNumero,
            valor: item.value,
            data_vencimento: item.dueDate,
          }
        }
      }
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
      // 1. Calcular custo previsto dos materiais a partir dos quote_items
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

      // 2. Prazo e custo de equipe padrão (R$ 206,67/dia)
      let prazoDias = 1
      if (prazoExecucao) {
        const mPrazo = String(prazoExecucao).match(/\d+/)
        if (mPrazo) prazoDias = Math.max(1, parseInt(mPrazo[0], 10))
      }
      const custoMoPrevisto = Math.round(prazoDias * 206.67 * 100) / 100
      custoMateriaisPrevisto = Math.round(custoMateriaisPrevisto * 100) / 100
      const totalOrcamentoPrevisto =
        Math.round((custoMateriaisPrevisto + custoMoPrevisto) * 100) / 100

      // 3. Gerar código sequencial do projeto PRJ-XXXX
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
          '. Prazo estimado: ' +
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
          ' dias).',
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
    invoices_geradas: generatedInvoicesCount,
    sinal_gerado: Boolean(invoiceSinalCriada),
    valor_sinal: valorSinal,
    invoice_sinal: invoiceSinalCriada,
    projeto_gerado: Boolean(generatedProjectId),
  })
})
