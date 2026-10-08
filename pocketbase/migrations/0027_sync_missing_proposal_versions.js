/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Backfill para garantir que a versão atual de todas as propostas existentes tenha um snapshot gravado em proposal_versions
    try {
      const colVersions = app.findCollectionByNameOrId('proposal_versions')
      const proposals = app.findRecordsByFilter('proposals', "numero != ''", '-created', 200, 0)

      for (let i = 0; i < proposals.length; i++) {
        const prop = proposals[i]
        const propId = prop.id
        const versao = prop.getString('versao') || '1.0'
        const quoteId = prop.getString('orcamento_origem')

        // Checar se já existe snapshot dessa versão exata
        const existing = app.findRecordsByFilter(
          'proposal_versions',
          `proposta = "${propId}" && versao = "${versao}"`,
          '',
          1,
          0,
        )

        if (existing.length === 0) {
          // Buscar itens do quote_items
          let items = []
          if (quoteId) {
            try {
              const rawItems = app.findRecordsByFilter(
                'quote_items',
                `orcamento = "${quoteId}"`,
                'created',
                200,
                0,
              )
              for (let j = 0; j < rawItems.length; j++) {
                const it = rawItems[j]
                items.push({
                  id: it.id,
                  orcamento: it.getString('orcamento'),
                  ambiente: it.getString('ambiente'),
                  grupo_nome: it.getString('grupo_nome'),
                  sistema_id: it.getString('sistema_id'),
                  sistema_nome: it.getString('sistema_nome'),
                  produto: it.getString('produto'),
                  nome_item: it.getString('nome_item'),
                  quantidade: it.getInt('quantidade'),
                  preco_unitario: it.getFloat('preco_unitario'),
                  desconto_percentual: it.getFloat('desconto_percentual'),
                  subtotal: it.getFloat('subtotal'),
                  tipo_item: it.getString('tipo_item'),
                })
              }
            } catch (_) {}
          }

          const snapshot = {
            numero: prop.getString('numero'),
            versao: versao,
            cliente: prop.getString('cliente'),
            descricao: prop.getString('descricao'),
            valor: prop.getFloat('valor'),
            data: prop.getString('data'),
            validade: prop.getString('validade'),
            status: prop.getString('status'),
            contato_aos_cuidados: prop.getString('contato_aos_cuidados'),
            vendedor: prop.getString('vendedor'),
            meios_pagamento: prop.get('meios_pagamento'),
            forma_pagamento_tipo: prop.getString('forma_pagamento_tipo'),
            forma_pagamento_detalhe: prop.getString('forma_pagamento_detalhe'),
            condicoes_garantia_texto: prop.getString('condicoes_garantia_texto'),
            observacoes_padrao_texto: prop.getString('observacoes_padrao_texto'),
            prazo_execucao: prop.getString('prazo_execucao'),
            ocultar_valores_servicos: prop.getBool('ocultar_valores_servicos'),
          }

          const rec = new Record(colVersions)
          rec.set('proposta', propId)
          rec.set('versao', versao)
          rec.set('numero', prop.getString('numero'))
          rec.set('snapshot_proposta', snapshot)
          rec.set('snapshot_itens', items)
          rec.set('valor_total', prop.getFloat('valor'))
          rec.set('observacao_versao', `Snapshot da versão ${versao}`)
          if (prop.getString('vendedor')) {
            rec.set('criado_por', prop.getString('vendedor'))
          }
          app.save(rec)
        }

        // 2. Verificar se há versões intermediárias no array historico_versoes que não possuam registro em proposal_versions
        let histArray = []
        try {
          const rawHist = prop.get('historico_versoes')
          if (Array.isArray(rawHist)) {
            histArray = rawHist
          } else if (typeof rawHist === 'string' && rawHist.startsWith('[')) {
            histArray = JSON.parse(rawHist)
          }
        } catch (_) {}

        for (let k = 0; k < histArray.length; k++) {
          const h = histArray[k]
          if (!h || !h.versao) continue
          const hVer = String(h.versao)

          const hExisting = app.findRecordsByFilter(
            'proposal_versions',
            `proposta = "${propId}" && versao = "${hVer}"`,
            '',
            1,
            0,
          )

          if (hExisting.length === 0) {
            // Criar registro para que a versão intermediária apareça no histórico
            const rec = new Record(colVersions)
            rec.set('proposta', propId)
            rec.set('versao', hVer)
            rec.set('numero', prop.getString('numero'))
            rec.set('snapshot_proposta', {
              numero: prop.getString('numero'),
              versao: hVer,
              cliente: prop.getString('cliente'),
              descricao: prop.getString('descricao'),
              valor: h.valor || prop.getFloat('valor'),
              contato_aos_cuidados: prop.getString('contato_aos_cuidados'),
              vendedor: prop.getString('vendedor'),
              meios_pagamento: prop.get('meios_pagamento'),
              forma_pagamento_tipo: prop.getString('forma_pagamento_tipo'),
              forma_pagamento_detalhe: prop.getString('forma_pagamento_detalhe'),
              condicoes_garantia_texto: prop.getString('condicoes_garantia_texto'),
              observacoes_padrao_texto: prop.getString('observacoes_padrao_texto'),
              prazo_execucao: prop.getString('prazo_execucao'),
              ocultar_valores_servicos: prop.getBool('ocultar_valores_servicos'),
            })

            // Tentar recuperar itens de quote_items se for a mais recente ou snapshot vazio estruturado
            rec.set('snapshot_itens', [])
            rec.set('valor_total', h.valor || prop.getFloat('valor'))
            rec.set(
              'observacao_versao',
              h.descricao_resumo || `Versão ${hVer} preservada do histórico`,
            )
            if (prop.getString('vendedor')) {
              rec.set('criado_por', prop.getString('vendedor'))
            }
            app.save(rec)
          }
        }
      }
    } catch (err) {
      console.log('Aviso ao sincronizar snapshots de histórico de propostas:', err)
    }
  },
  (app) => {
    // Reversão limpa
  },
)
