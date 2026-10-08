/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que preco_unitario em quote_items não seja obrigatório (required: false)
    const colQuoteItems = app.findCollectionByNameOrId('quote_items')
    const precoField = colQuoteItems.fields.getByName('preco_unitario')
    if (precoField) {
      precoField.required = false
    }
    app.save(colQuoteItems)

    // 2. Materializar snapshots de versões existentes em proposal_versions como propostas reais vivas
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      const colQuotes = app.findCollectionByNameOrId('quotes')

      const versions = app.findRecordsByFilter('proposal_versions', "id != ''", 'created', 500, 0)

      for (let i = 0; i < versions.length; i++) {
        const vRec = versions[i]
        const vNum = vRec.getString('numero')
        const vVer = vRec.getString('versao') || '1.0'
        if (!vNum) continue

        // Checar se já existe proposta viva com esse numero E versao
        const existingProps = app.findRecordsByFilter(
          'proposals',
          `numero = "${vNum}" && versao = "${vVer}"`,
          '',
          1,
          0,
        )
        if (existingProps.length > 0) {
          continue
        }

        // Tentar obter a proposta associada para recuperar o cliente caso o snapshot não tenha
        let propOriginal = null
        const propId = vRec.getString('proposta')
        if (propId) {
          try {
            propOriginal = app.findFirstRecordByData('proposals', 'id', propId)
          } catch (_) {}
        }
        if (!propOriginal) {
          try {
            propOriginal = app.findFirstRecordByData('proposals', 'numero', vNum)
          } catch (_) {}
        }

        let snapProp = {}
        try {
          const rawSnap = vRec.get('snapshot_proposta')
          if (rawSnap && typeof rawSnap === 'object') {
            snapProp = rawSnap
          } else if (typeof rawSnap === 'string') {
            snapProp = JSON.parse(rawSnap)
          }
        } catch (_) {}

        const clienteId =
          snapProp.cliente || (propOriginal ? propOriginal.getString('cliente') : '')
        if (!clienteId) {
          continue
        }

        let snapItens = []
        try {
          const rawIt = vRec.get('snapshot_itens')
          if (Array.isArray(rawIt)) {
            snapItens = rawIt
          } else if (typeof rawIt === 'string') {
            snapItens = JSON.parse(rawIt)
          }
        } catch (_) {}

        // Criar quote para a versão viva
        const quoteRec = new Record(colQuotes)
        quoteRec.set('numero', vNum)
        quoteRec.set('versao', vVer)
        quoteRec.set('cliente', clienteId)
        quoteRec.set(
          'ambiente',
          snapProp.descricao || (propOriginal ? propOriginal.getString('descricao') : 'Geral'),
        )
        quoteRec.set(
          'data_emissao',
          snapProp.data ||
            (propOriginal ? propOriginal.getString('data') : vRec.getString('created')),
        )
        quoteRec.set(
          'validade',
          snapProp.validade || (propOriginal ? propOriginal.getString('validade') : ''),
        )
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
          const pu =
            it.preco_unitario !== undefined && it.preco_unitario !== null
              ? Number(it.preco_unitario)
              : 0
          itRec.set('preco_unitario', pu)
          itRec.set('desconto_percentual', Number(it.desconto_percentual) || 0)
          itRec.set('subtotal', Number(it.subtotal) || pu * (it.quantidade || 1))
          itRec.set('tipo_item', it.tipo_item || 'produto')
          app.save(itRec)
        }

        // Criar proposta viva autônoma
        const propRec = new Record(colProposals)
        propRec.set('numero', vNum)
        propRec.set('versao', vVer)
        propRec.set('cliente', clienteId)
        propRec.set(
          'descricao',
          snapProp.descricao ||
            (propOriginal ? propOriginal.getString('descricao') : `Proposta ${vNum}`),
        )
        propRec.set('valor', vRec.getFloat('valor_total') || snapProp.valor || 0)
        propRec.set(
          'data',
          snapProp.data ||
            (propOriginal ? propOriginal.getString('data') : vRec.getString('created')),
        )
        propRec.set(
          'validade',
          snapProp.validade || (propOriginal ? propOriginal.getString('validade') : ''),
        )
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
    } catch (err) {
      console.log('Erro na sincronização 0029:', err)
      throw err
    }
  },
  (app) => {},
)
