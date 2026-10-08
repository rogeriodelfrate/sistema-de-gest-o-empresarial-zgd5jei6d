// pb_hooks/route_public_proposals.js
// Rota pública para visualização e resposta (Aceitar / Recusar) de propostas comerciais
// Permite que clientes acessem via token único sem autenticação

routerAdd('GET', '/backend/v1/rd/public/propostas/{token}', (e) => {
  const token = e.request.pathValue('token')
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  const app = e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list.length > 0) {
      proposal = list[0]
    }
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao buscar proposta: ' + err.message })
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
      modalidade: proposal.getString('modalidade') || 'Venda',
      meses_locacao: proposal.getFloat('meses_locacao') || 0,
      taxa_implantacao: proposal.getFloat('taxa_implantacao') || 0,
      indice_reajuste: proposal.getString('indice_reajuste') || '',
      vendedor,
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
  const token = e.request.pathValue('token')
  if (!token) {
    return e.json(400, { ok: false, message: 'Token não fornecido' })
  }

  let body = {}
  try {
    const rawBody = e.request.body
    if (rawBody) {
      body = JSON.parse(rawBody)
    }
  } catch (_) {
    try {
      body = e.request.body || {}
    } catch (__) {}
  }

  const acao = body.acao // 'aceitar' | 'recusar'
  const motivo = body.motivo || ''
  const clientIp = e.request.remoteAddr || ''

  if (acao !== 'aceitar' && acao !== 'recusar') {
    return e.json(400, { ok: false, message: 'Ação inválida. Use "aceitar" ou "recusar".' })
  }

  const app = e.app

  let proposal = null
  try {
    const list = app.findRecordsByFilter('proposals', `public_token = "${token}"`, '-created', 1, 0)
    if (list.length > 0) {
      proposal = list[0]
    }
  } catch (err) {
    return e.json(500, { ok: false, message: 'Erro ao buscar proposta: ' + err.message })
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

  if (acao === 'recusar') {
    proposal.set('status', 'Rejeitada')
    proposal.set('respondido_em', todayDate)
    proposal.set('motivo_recusa', motivo)
    proposal.set('cliente_ip', clientIp)
    app.save(proposal)

    return e.json(200, {
      ok: true,
      status: 'Rejeitada',
      message: 'Proposta recusada com sucesso. Agradecemos pelo retorno.',
      respondido_em: todayDate,
    })
  }

  // AÇÃO: ACEITAR
  proposal.set('status', 'Aceita')
  proposal.set('respondido_em', todayDate)
  proposal.set('cliente_ip', clientIp)
  app.save(proposal)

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

  // Gerar fatura do sinal no Financeiro imediatamente se houver sinal
  let invoiceSinalCriada = null
  let valorSinal = 0
  const valorTotal = proposal.getFloat('valor') || 0
  const formaPagamentoTipo = proposal.getString('forma_pagamento_tipo') || ''
  const formaPagamentoDetalhe = proposal.getString('forma_pagamento_detalhe') || ''
  const combinedForma = (formaPagamentoTipo + ' ' + formaPagamentoDetalhe).toLowerCase()

  // Detectar percentual de sinal
  let sinalPercent = 0
  if (
    combinedForma.includes('50%') ||
    combinedForma.includes('sinal') ||
    combinedForma.includes('entrada')
  ) {
    const match = combinedForma.match(/(\d+)\s*%\s*(?:de\s*)?(?:sinal|entrada)/i)
    if (match && match[1]) {
      sinalPercent = parseFloat(match[1])
    } else if (combinedForma.includes('50%')) {
      sinalPercent = 50
    } else if (combinedForma.includes('30%')) {
      sinalPercent = 30
    } else if (combinedForma.includes('40%')) {
      sinalPercent = 40
    }
  }

  if (sinalPercent > 0 && valorTotal > 0) {
    valorSinal = Math.round(valorTotal * (sinalPercent / 100) * 100) / 100

    try {
      const colInvoices = app.findCollectionByNameOrId('invoices')
      const clienteId = proposal.getString('cliente')

      // Verificar se já existe invoice vinculada a esta proposta com observação de sinal
      const existingInvoices = app.findRecordsByFilter(
        'invoices',
        `link_proposta = "${proposal.id}"`,
        '',
        10,
        0,
      )

      if (existingInvoices.length === 0 && clienteId) {
        // Gerar número sequencial de fatura FAT-XXXX
        let nextNum = 1
        try {
          const invList = app.findRecordsByFilter('invoices', '', '-created', 1, 0)
          if (invList.length > 0) {
            const lastN = invList[0].getString('numero') || ''
            const m = lastN.match(/FAT-(\d+)/i)
            if (m && m[1]) {
              nextNum = parseInt(m[1], 10) + 1
            }
          }
        } catch (_) {}

        const invoiceNumero = `FAT-${String(nextNum).padStart(4, '0')}`

        // Data de vencimento do sinal: D+3 dias úteis ou hoje
        const dataVenc = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

        const inv = new Record(colInvoices)
        inv.set('numero', invoiceNumero)
        inv.set('cliente', clienteId)
        inv.set('tipo', 'servico')
        inv.set('data_emissao', todayDate)
        inv.set('data_vencimento', dataVenc)
        inv.set('status', 'Rascunho')
        inv.set('valor', valorSinal)
        inv.set('link_proposta', proposal.id)
        if (quoteId) inv.set('link_orcamento', quoteId)
        inv.set(
          'observacoes',
          `Fatura automática de sinal (${sinalPercent}%) referente ao aceite da Proposta ${proposal.getString('numero')} ver ${proposal.getString('versao') || '1.0'}.`,
        )
        inv.set('historico_status', [
          {
            data: nowIso,
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo: `Gerada automaticamente via aceite público do cliente da Proposta ${proposal.getString('numero')}`,
          },
        ])
        app.save(inv)

        invoiceSinalCriada = {
          id: inv.id,
          numero: invoiceNumero,
          valor: valorSinal,
          data_vencimento: dataVenc,
        }
        console.log(
          `[route_public_proposals] Fatura do sinal ${invoiceNumero} criada no valor de R$ ${valorSinal}`,
        )
      }
    } catch (invErr) {
      console.warn('[route_public_proposals] Erro ao criar fatura do sinal:', invErr)
    }
  }

  return e.json(200, {
    ok: true,
    status: 'Aceita',
    message: 'Proposta aceita com sucesso!',
    respondido_em: todayDate,
    sinal_gerado: Boolean(invoiceSinalCriada),
    sinal_percent: sinalPercent,
    valor_sinal: valorSinal,
    invoice_sinal: invoiceSinalCriada,
  })
})
