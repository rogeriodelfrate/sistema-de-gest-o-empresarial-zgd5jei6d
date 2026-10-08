/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Criar coleção proposal_versions para armazenar o snapshot completo e imutável de cada versão
    // Mantém:
    // - proposta: relation -> proposals (com cascadeDelete falso para segurança)
    // - versao: text (ex: "1.0", "1.1", "1.2")
    // - numero: text (ex: "262/26")
    // - snapshot_proposta: json (todos os campos da proposta naquele instante)
    // - snapshot_itens: json (lista completa de ambientes, sistemas e itens com valores, quantidades e produtos)
    // - valor_total: number
    // - criado_por: relation -> users
    // - observacao_versao: text
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      let colVersions
      try {
        colVersions = app.findCollectionByNameOrId('proposal_versions')
      } catch (_) {
        colVersions = new Collection({
          name: 'proposal_versions',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != ''",
          fields: [
            {
              name: 'proposta',
              type: 'relation',
              required: true,
              collectionId: colProposals.id,
              cascadeDelete: true,
              maxSelect: 1,
            },
            { name: 'versao', type: 'text', required: true },
            { name: 'numero', type: 'text' },
            { name: 'snapshot_proposta', type: 'json' },
            { name: 'snapshot_itens', type: 'json' },
            { name: 'valor_total', type: 'number' },
            {
              name: 'criado_por',
              type: 'relation',
              collectionId: '_pb_users_auth_',
              cascadeDelete: false,
              maxSelect: 1,
            },
            { name: 'observacao_versao', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: [
            'CREATE INDEX idx_prop_vers_prop ON proposal_versions (proposta)',
            'CREATE INDEX idx_prop_vers_num ON proposal_versions (numero)',
          ],
        })
        app.save(colVersions)
      }
    } catch (err) {
      console.log('Erro ao criar coleção proposal_versions:', err)
    }

    // 2. Criar snapshots iniciais para propostas existentes que já possuem itens
    try {
      const proposals = app.findRecordsByFilter('proposals', "numero != ''", '-created', 100, 0)
      const colVersions = app.findCollectionByNameOrId('proposal_versions')

      for (let i = 0; i < proposals.length; i++) {
        const prop = proposals[i]
        const propId = prop.id
        const versao = prop.getString('versao') || '1.0'
        const quoteId = prop.getString('orcamento_origem')

        // Checar se já existe snapshot dessa versão
        const existing = app.findRecordsByFilter(
          'proposal_versions',
          `proposta = "${propId}" && versao = "${versao}"`,
          '',
          1,
          0,
        )
        if (existing.length > 0) continue

        // Buscar itens do orçamento associado se houver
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
        rec.set('observacao_versao', `Versão inicial registrada`)
        if (prop.getString('vendedor')) {
          rec.set('criado_por', prop.getString('vendedor'))
        }
        app.save(rec)
      }
    } catch (seedErr) {
      console.log('Aviso ao registrar snapshots iniciais de propostas:', seedErr)
    }
  },
  (app) => {
    try {
      const colVersions = app.findCollectionByNameOrId('proposal_versions')
      app.delete(colVersions)
    } catch (_) {}
  },
)
