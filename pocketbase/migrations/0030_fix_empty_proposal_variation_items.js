/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Corrigir propostas e quotes que foram geradas vazias (sem itens ou com itens sem nome/produto)
    // causadas pelo fluxo de geração de variação onde o formulário ainda não havia carregado os itens
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      const colQuotes = app.findCollectionByNameOrId('quotes')
      const colQuoteItems = app.findCollectionByNameOrId('quote_items')

      // Buscar propostas existentes
      const proposals = app.findRecordsByFilter('proposals', "id != ''", 'created', 1000, 0)

      for (let i = 0; i < proposals.length; i++) {
        const prop = proposals[i]
        const quoteId = prop.getString('orcamento_origem')
        if (!quoteId) continue

        // Verificar itens atuais da quote
        const currentItems = app.findRecordsByFilter(
          'quote_items',
          `orcamento = "${quoteId}"`,
          'created',
          500,
          0,
        )

        // Itens são considerados vazios se não há nenhum ou se todos têm nome_item e produto vazios e valor 0
        const hasValidItem = currentItems.some((it) => {
          const nome = it.getString('nome_item') || ''
          const prod = it.getString('produto') || ''
          const sub = it.getFloat('subtotal') || 0
          return nome.trim() !== '' || prod !== '' || sub > 0
        })

        if (!hasValidItem) {
          // Precisamos encontrar a proposta/quote de origem que possui os itens reais
          let sourceItems = []
          const propNum = prop.getString('numero')

          // 1. Tentar encontrar via proposta_pai
          const paiId = prop.getString('proposta_pai')
          if (paiId) {
            try {
              const paiProp = app.findFirstRecordByData('proposals', 'id', paiId)
              const paiQuoteId = paiProp.getString('orcamento_origem')
              if (paiQuoteId) {
                const fetched = app.findRecordsByFilter(
                  'quote_items',
                  `orcamento = "${paiQuoteId}"`,
                  'created',
                  500,
                  0,
                )
                if (
                  fetched.some(
                    (it) => it.getString('nome_item').trim() !== '' || it.getFloat('subtotal') > 0,
                  )
                ) {
                  sourceItems = fetched
                }
              }
            } catch (_) {}
          }

          // 2. Se ainda não achou, buscar em outras propostas com o MESMO número ({numero}) que tenham itens
          if (sourceItems.length === 0 && propNum) {
            try {
              const siblingProps = app.findRecordsByFilter(
                'proposals',
                `numero = "${propNum}" && id != "${prop.id}"`,
                '-created',
                20,
                0,
              )
              for (let s = 0; s < siblingProps.length; s++) {
                const sQuoteId = siblingProps[s].getString('orcamento_origem')
                if (sQuoteId) {
                  const fetched = app.findRecordsByFilter(
                    'quote_items',
                    `orcamento = "${sQuoteId}"`,
                    'created',
                    500,
                    0,
                  )
                  if (
                    fetched.some(
                      (it) =>
                        it.getString('nome_item').trim() !== '' || it.getFloat('subtotal') > 0,
                    )
                  ) {
                    sourceItems = fetched
                    break
                  }
                }
              }
            } catch (_) {}
          }

          // 3. Se ainda não achou, buscar em proposal_versions
          if (sourceItems.length === 0 && propNum) {
            try {
              const pVersions = app.findRecordsByFilter(
                'proposal_versions',
                `numero = "${propNum}"`,
                '-created',
                20,
                0,
              )
              for (let v = 0; v < pVersions.length; v++) {
                const vRec = pVersions[v]
                let rawIt = vRec.get('snapshot_itens')
                let parsed = []
                if (Array.isArray(rawIt)) parsed = rawIt
                else if (typeof rawIt === 'string') {
                  try {
                    parsed = JSON.parse(rawIt)
                  } catch (_) {}
                }
                if (
                  parsed.length > 0 &&
                  parsed.some(
                    (it) => (it.nome_item || it.nome || '').trim() !== '' || (it.subtotal || 0) > 0,
                  )
                ) {
                  sourceItems = parsed
                  break
                }
              }
            } catch (_) {}
          }

          // Se encontramos itens de origem, substituir os itens vazios
          if (sourceItems.length > 0) {
            // Remover itens vazios atuais
            for (let c = 0; c < currentItems.length; c++) {
              app.delete(currentItems[c])
            }

            let newTotal = 0
            for (let k = 0; k < sourceItems.length; k++) {
              const sIt = sourceItems[k]
              const itRec = new Record(colQuoteItems)
              itRec.set('orcamento', quoteId)

              const amb =
                (typeof sIt.getString === 'function' ? sIt.getString('ambiente') : sIt.ambiente) ||
                'Geral'
              const grp =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('grupo_nome')
                  : sIt.grupo_nome) || 'Geral'
              const sysId =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('sistema_id')
                  : sIt.sistema_id) || null
              const sysNome =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('sistema_nome')
                  : sIt.sistema_nome) || grp
              const prod =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('produto')
                  : sIt.produto || sIt.produtoId) || null
              const nome =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('nome_item')
                  : sIt.nome_item || sIt.nome) || ''
              const qtd =
                (typeof sIt.getFloat === 'function'
                  ? sIt.getFloat('quantidade')
                  : Number(sIt.quantidade)) || 1
              const pu =
                (typeof sIt.getFloat === 'function'
                  ? sIt.getFloat('preco_unitario')
                  : Number(sIt.preco_unitario !== undefined ? sIt.preco_unitario : sIt.preco)) || 0
              const desc =
                (typeof sIt.getFloat === 'function'
                  ? sIt.getFloat('desconto_percentual')
                  : Number(
                      sIt.desconto_percentual !== undefined
                        ? sIt.desconto_percentual
                        : sIt.desconto,
                    )) || 0
              const sub =
                (typeof sIt.getFloat === 'function'
                  ? sIt.getFloat('subtotal')
                  : Number(sIt.subtotal)) || pu * qtd * (1 - desc / 100)
              const tipo =
                (typeof sIt.getString === 'function'
                  ? sIt.getString('tipo_item')
                  : sIt.tipo_item || sIt.tipo) || 'produto'

              itRec.set('ambiente', amb)
              itRec.set('grupo_nome', grp)
              itRec.set('sistema_id', sysId)
              itRec.set('sistema_nome', sysNome)
              itRec.set('produto', prod)
              itRec.set('nome_item', nome)
              itRec.set('quantidade', qtd)
              itRec.set('preco_unitario', pu)
              itRec.set('desconto_percentual', desc)
              itRec.set('subtotal', sub)
              itRec.set('tipo_item', tipo)
              app.save(itRec)

              newTotal += sub
            }

            // Atualizar valor da proposta se estava 0 ou descompassado
            if (prop.getFloat('valor') <= 0 && newTotal > 0) {
              prop.set('valor', newTotal)
              app.save(prop)
            }
          }
        }
      }

      // Limpar também quote z0ywb7ekfl4o7wo se tiver itens fantasmas vazios
      try {
        const orphanGhostQuotes = app.findRecordsByFilter(
          'quotes',
          'id = "z0ywb7ekfl4o7wo" || id = "ff7g36kq0v1ba1k"',
          '',
          10,
          0,
        )
        for (let q = 0; q < orphanGhostQuotes.length; q++) {
          const qRec = orphanGhostQuotes[q]
          const qItems = app.findRecordsByFilter(
            'quote_items',
            `orcamento = "${qRec.id}"`,
            '',
            500,
            0,
          )
          const isAllEmpty = qItems.every(
            (it) =>
              !it.getString('nome_item') &&
              !it.getString('produto') &&
              it.getFloat('subtotal') === 0,
          )
          if (isAllEmpty && qItems.length > 0) {
            for (let itIdx = 0; itIdx < qItems.length; itIdx++) {
              app.delete(qItems[itIdx])
            }
          }
        }
      } catch (_) {}
    } catch (err) {
      console.log('Erro na migration 0030:', err)
      throw err
    }
  },
  (app) => {},
)
