/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Remover UNIQUE index em proposals(numero) para permitir múltiplas versões vivas com o mesmo número
    const colProposals = app.findCollectionByNameOrId('proposals')
    try {
      colProposals.removeIndex('idx_proposals_numero')
    } catch (_) {}
    // Adicionar índice composto e não-único em proposals
    colProposals.addIndex('idx_proposals_numero_versao', false, 'numero,versao', '')
    colProposals.addIndex('idx_proposals_numero', false, 'numero', '')

    // 2. Adicionar 'Descartada' aos valores válidos de status em proposals
    const statusField = colProposals.fields.getByName('status')
    if (statusField) {
      const currentValues = statusField.values || []
      if (!currentValues.includes('Descartada')) {
        statusField.values = [...currentValues, 'Descartada']
        statusField.maxSelect = 1
      }
    }
    app.save(colProposals)

    // 3. Remover UNIQUE index em quotes(numero) para que versões irmãs possam ter quotes próprias com o mesmo número
    const colQuotes = app.findCollectionByNameOrId('quotes')
    try {
      colQuotes.removeIndex('idx_quotes_numero')
    } catch (_) {}
    colQuotes.addIndex('idx_quotes_numero_versao', false, 'numero,versao', '')
    colQuotes.addIndex('idx_quotes_numero', false, 'numero', '')
    app.save(colQuotes)

    // 4. Materializar snapshots de versões anteriores existentes em proposal_versions como registros reais em proposals
    // Exemplo: se proposal_versions tem versão 1.1 da proposta 262/26, e em proposals só tem 1.4,
    // criamos o registro vivo para 1.1 na tabela proposals com seu respectivo quote_items
    try {
      const versions = app.findRecordsByFilter(
        'proposal_versions',
        "numero != ''",
        'created',
        500,
        0,
      )
      const colQuoteItems = app.findCollectionByNameOrId('quote_items')

      for (let i = 0; i < versions.length; i++) {
        const vRec = versions[i]
        const vNum = vRec.getString('numero')
        const vVer = vRec.getString('versao') || '1.0'
        if (!vNum) continue

        // Checar se já existe registro vivo em proposals com esse mesmo número E versão
        const existingProps = app.findRecordsByFilter(
          'proposals',
          `numero = "${vNum}" && versao = "${vVer}"`,
          '',
          1,
          0,
        )
        if (existingProps.length > 0) {
          // Já existe a linha viva dessa versão
          continue
        }

        // Criar quote para essa versão irmã
        let snapProp = {}
        try {
          const rawSnap = vRec.get('snapshot_proposta')
          if (rawSnap && typeof rawSnap === 'object') {
            snapProp = rawSnap
          } else if (typeof rawSnap === 'string') {
            snapProp = JSON.parse(rawSnap)
          }
        } catch (_) {}

        let snapItens = []
        try {
          const rawIt = vRec.get('snapshot_itens')
          if (Array.isArray(rawIt)) {
            snapItens = rawIt
          } else if (typeof rawIt === 'string') {
            snapItens = JSON.parse(rawIt)
          }
        } catch (_) {}

        const quoteRec = new Record(colQuotes)
        quoteRec.set('numero', vNum)
        quoteRec.set('versao', vVer)
        quoteRec.set('cliente', snapProp.cliente || '')
        quoteRec.set('ambiente', snapProp.descricao || 'Geral')
        quoteRec.set('data_emissao', snapProp.data || vRec.getString('created'))
        quoteRec.set('validade', snapProp.validade || '')
        quoteRec.set('status', snapProp.status === 'Aceita' ? 'Aprovado' : 'Rascunho')
        quoteRec.set('observacoes', snapProp.observacoes_padrao_texto || '')
        quoteRec.set('meios_pagamento', snapProp.meios_pagamento || [])
        quoteRec.set('forma_pagamento_tipo', snapProp.forma_pagamento_tipo || '')
        quoteRec.set('forma_pagamento_detalhe', snapProp.forma_pagamento_detalhe || '')
        quoteRec.set('contato_aos_cuidados', snapProp.contato_aos_cuidados || '')
        quoteRec.set('prazo_execucao', snapProp.prazo_execucao || '')
        app.save(quoteRec)

        // Criar quote_items
        for (let j = 0; j < snapItens.length; j++) {
          const it = snapItens[j]
          const itRec = new Record(colQuoteItems)
          itRec.set('orcamento', quoteRec.id)
          itRec.set('ambiente', it.ambiente || 'Geral')
          itRec.set('grupo_nome', it.grupo_nome || it.sistema_nome || 'Geral')
          itRec.set('sistema_id', it.sistema_id || null)
          itRec.set('sistema_nome', it.sistema_nome || it.grupo_nome || '')
          itRec.set('produto', it.produto || null)
          itRec.set('nome_item', it.nome_item || '')
          itRec.set('quantidade', it.quantidade || 1)
          itRec.set('preco_unitario', it.preco_unitario || 0)
          itRec.set('desconto_percentual', it.desconto_percentual || 0)
          itRec.set('subtotal', it.subtotal || 0)
          itRec.set('tipo_item', it.tipo_item || 'produto')
          app.save(itRec)
        }

        // Criar registro autônomo na tabela proposals
        const propRec = new Record(colProposals)
        propRec.set('numero', vNum)
        propRec.set('versao', vVer)
        propRec.set('cliente', snapProp.cliente || '')
        propRec.set('descricao', snapProp.descricao || `Proposta ${vNum}`)
        propRec.set('valor', vRec.getFloat('valor_total') || snapProp.valor || 0)
        propRec.set('data', snapProp.data || vRec.getString('created'))
        propRec.set('validade', snapProp.validade || '')
        propRec.set('status', snapProp.status || 'Rascunho')
        propRec.set('orcamento_origem', quoteRec.id)
        propRec.set('contato_aos_cuidados', snapProp.contato_aos_cuidados || '')
        propRec.set('vendedor', snapProp.vendedor || vRec.getString('criado_por') || null)
        propRec.set('meios_pagamento', snapProp.meios_pagamento || [])
        propRec.set('forma_pagamento_tipo', snapProp.forma_pagamento_tipo || '')
        propRec.set('forma_pagamento_detalhe', snapProp.forma_pagamento_detalhe || '')
        propRec.set('condicoes_garantia_texto', snapProp.condicoes_garantia_texto || '')
        propRec.set('observacoes_padrao_texto', snapProp.observacoes_padrao_texto || '')
        propRec.set('prazo_execucao', snapProp.prazo_execucao || '')
        propRec.set('ocultar_valores_servicos', !!snapProp.ocultar_valores_servicos)
        app.save(propRec)
      }
    } catch (backfillErr) {
      console.log('Aviso ao sincronizar propostas vivas a partir de snapshots:', backfillErr)
    }
  },
  (app) => {
    // Reversão
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      colProposals.removeIndex('idx_proposals_numero_versao')
      colProposals.addIndex('idx_proposals_numero', true, 'numero', '')
      app.save(colProposals)
    } catch (_) {}

    try {
      const colQuotes = app.findCollectionByNameOrId('quotes')
      colQuotes.removeIndex('idx_quotes_numero_versao')
      colQuotes.addIndex('idx_quotes_numero', true, 'numero', '')
      app.save(colQuotes)
    } catch (_) {}
  },
)
