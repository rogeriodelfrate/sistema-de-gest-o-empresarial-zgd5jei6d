routerAdd(
  'POST',
  '/backend/v1/rd/propostas/{id}/variacao',
  (e) => {
    try {
      let id = ''
      try {
        if (e.request && typeof e.request.pathValue === 'function') {
          id = (e.request.pathValue('id') || '').trim()
        }
      } catch (_) {}
      if (!id) {
        try {
          const reqInfo = e.requestInfo()
          const body = (reqInfo && reqInfo.body) || {}
          id = (body.id || body.proposalId || '').trim()
        } catch (_) {}
      }

      console.log('[variacao] Requisição recebida para proposta ID:', id)

      if (!id) {
        return e.json(400, { ok: false, error: 'ID da proposta original é obrigatório.' })
      }

      // 1. Obter a proposta original
      let originalProposal = null
      try {
        originalProposal = $app.findRecordById('proposals', id)
      } catch (errFind) {
        try {
          originalProposal = $app.findFirstRecordByData('proposals', 'id', id)
        } catch (_) {}
      }

      if (!originalProposal) {
        return e.json(404, { ok: false, error: 'Proposta original não encontrada.' })
      }

      const num = originalProposal.getString('numero')
      if (!num) {
        return e.json(400, { ok: false, error: 'Proposta original sem número cadastrado.' })
      }

      // 2. Calcular próxima versão no servidor consultando todas as irmãs pelo mesmo numero
      // (ignora status Descartada conforme requisito)
      let highestMajor = 1
      let highestMinor = 0
      const currentVerStr = originalProposal.getString('versao') || '1.0'
      const curParts = currentVerStr.replace(/^v(er)?\s*/i, '').split('.')
      if (curParts.length > 0) {
        highestMajor = parseInt(curParts[0], 10) || 1
        highestMinor = parseInt(curParts[1], 10) || 0
      }

      try {
        const siblings = $app.findRecordsByFilter(
          'proposals',
          `numero = "${num}"`,
          '-created',
          200,
          0,
        )
        for (let s = 0; s < siblings.length; s++) {
          const sVer = (siblings[s].getString('versao') || '1.0').replace(/^v(er)?\s*/i, '')
          const parts = sVer.split('.')
          const maj = parseInt(parts[0], 10) || 1
          const min = parseInt(parts[1], 10) || 0
          if (maj > highestMajor || (maj === highestMajor && min > highestMinor)) {
            highestMajor = maj
            highestMinor = min
          }
        }
      } catch (_) {}

      // Incrementar versão: 1.0 -> 1.1; 1.1 -> 1.2
      const nextVersion = `${highestMajor}.${highestMinor + 1}`

      // Determinar vendedor herdado com prioridade: vendedor da proposta original,
      // ou authUserId se nenhum vendedor estava definido
      const resolvedVendedor = originalProposal.getString('vendedor') || authUserId || null

      // 3. Obter itens originais da quote da proposta
      let sourceItems = []
      const originalQuoteId = originalProposal.getString('orcamento_origem')
      if (originalQuoteId) {
        try {
          sourceItems = $app.findRecordsByFilter(
            'quote_items',
            `orcamento = "${originalQuoteId}"`,
            'created',
            500,
            0,
          )
        } catch (_) {}
      }

      // Se não achou na quote direta, tentar buscar em quote com o mesmo número
      if (sourceItems.length === 0) {
        try {
          const siblingQuotes = $app.findRecordsByFilter(
            'quotes',
            `numero = "${num}"`,
            '-created',
            20,
            0,
          )
          for (let q = 0; q < siblingQuotes.length; q++) {
            const sqItems = $app.findRecordsByFilter(
              'quote_items',
              `orcamento = "${siblingQuotes[q].id}"`,
              'created',
              500,
              0,
            )
            if (sqItems && sqItems.length > 0) {
              sourceItems = sqItems
              break
            }
          }
        } catch (_) {}
      }

      // Se ainda não achou, buscar em proposal_versions
      if (sourceItems.length === 0) {
        try {
          const pVersions = $app.findRecordsByFilter(
            'proposal_versions',
            `numero = "${num}"`,
            '-created',
            20,
            0,
          )
          for (let v = 0; v < pVersions.length; v++) {
            const rawIt = pVersions[v].get('snapshot_itens')
            let parsed = []
            if (Array.isArray(rawIt)) parsed = rawIt
            else if (typeof rawIt === 'string') {
              try {
                parsed = JSON.parse(rawIt)
              } catch (_) {}
            }
            if (parsed && parsed.length > 0) {
              sourceItems = parsed
              break
            }
          }
        } catch (_) {}
      }

      // 4. Executar criação atômica no banco
      const colQuotes = $app.findCollectionByNameOrId('quotes')
      const colQuoteItems = $app.findCollectionByNameOrId('quote_items')
      const colProposals = $app.findCollectionByNameOrId('proposals')
      const colProposalVersions = $app.findCollectionByNameOrId('proposal_versions')

      // Identificar usuário autenticado (se houver)
      let authUserId = ''
      try {
        if (e.auth) {
          authUserId = e.auth.id
        } else if (e.requestInfo && e.requestInfo().auth) {
          authUserId = e.requestInfo().auth.id
        }
      } catch (_) {}

      // Obter dados da quote original (para copiar dados de pagamento/ambiente se existirem)
      let origQuoteRec = null
      if (originalQuoteId) {
        try {
          origQuoteRec = $app.findFirstRecordByData('quotes', 'id', originalQuoteId)
        } catch (_) {}
      }

      // Preparar snapshot da versão anterior (para guardar em proposal_versions)
      const prevItemsSnapshot = []
      let calculatedSourceTotal = 0
      for (let i = 0; i < sourceItems.length; i++) {
        const it = sourceItems[i]
        const amb =
          (typeof it.getString === 'function' ? it.getString('ambiente') : it.ambiente) || 'Geral'
        const grp =
          (typeof it.getString === 'function' ? it.getString('grupo_nome') : it.grupo_nome) ||
          (typeof it.getString === 'function' ? it.getString('sistema_nome') : it.sistema_nome) ||
          'Geral'
        const sysId =
          (typeof it.getString === 'function' ? it.getString('sistema_id') : it.sistema_id) || null
        const sysNome =
          (typeof it.getString === 'function' ? it.getString('sistema_nome') : it.sistema_nome) ||
          grp
        const prod =
          (typeof it.getString === 'function'
            ? it.getString('produto')
            : it.produto || it.produtoId) || null
        const nome =
          (typeof it.getString === 'function'
            ? it.getString('nome_item')
            : it.nome_item || it.nome) || ''
        const qtd =
          (typeof it.getFloat === 'function' ? it.getFloat('quantidade') : Number(it.quantidade)) ||
          1
        const pu =
          (typeof it.getFloat === 'function'
            ? it.getFloat('preco_unitario')
            : Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco)) || 0
        const desc =
          (typeof it.getFloat === 'function'
            ? it.getFloat('desconto_percentual')
            : Number(
                it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto,
              )) || 0
        const sub =
          (typeof it.getFloat === 'function'
            ? it.getFloat('subtotal')
            : Number(
                it.subtotal !== undefined && Number(it.subtotal) > 0
                  ? it.subtotal
                  : pu * qtd * (1 - desc / 100),
              )) || 0
        const tipo =
          (typeof it.getString === 'function'
            ? it.getString('tipo_item')
            : it.tipo_item || it.tipo) || 'produto'

        calculatedSourceTotal += sub
        prevItemsSnapshot.push({
          ambiente: amb,
          grupo_nome: grp,
          sistema_id: sysId,
          sistema_nome: sysNome,
          produto: prod,
          nome_item: nome,
          quantidade: qtd,
          preco_unitario: pu,
          desconto_percentual: desc,
          subtotal: sub,
          tipo_item: tipo,
        })
      }

      const originalTotalValue =
        calculatedSourceTotal > 0 ? calculatedSourceTotal : originalProposal.getFloat('valor') || 0

      // Gravar snapshot da versão anterior em proposal_versions se ainda não existir
      try {
        let existingSnap = null
        try {
          existingSnap = $app.findRecordsByFilter(
            'proposal_versions',
            `proposta = "${originalProposal.id}" && versao = "${currentVerStr}"`,
            '',
            1,
            0,
          )
        } catch (_) {}

        if (!existingSnap || existingSnap.length === 0) {
          const snapRec = new Record(colProposalVersions)
          snapRec.set('proposta', originalProposal.id)
          snapRec.set('versao', currentVerStr)
          snapRec.set('numero', num)
          snapRec.set('snapshot_proposta', {
            id: originalProposal.id,
            numero: num,
            versao: currentVerStr,
            cliente: originalProposal.getString('cliente'),
            descricao: originalProposal.getString('descricao'),
            valor: originalTotalValue,
            data: originalProposal.getString('data'),
            validade: originalProposal.getString('validade'),
            status: originalProposal.getString('status'),
            contato_aos_cuidados: originalProposal.getString('contato_aos_cuidados'),
            vendedor: originalProposal.getString('vendedor'),
            meios_pagamento: originalProposal.get('meios_pagamento'),
            forma_pagamento_tipo: originalProposal.getString('forma_pagamento_tipo'),
            forma_pagamento_detalhe: originalProposal.getString('forma_pagamento_detalhe'),
            condicoes_garantia_texto: originalProposal.getString('condicoes_garantia_texto'),
            observacoes_padrao_texto: originalProposal.getString('observacoes_padrao_texto'),
            prazo_execucao: originalProposal.getString('prazo_execucao'),
            ocultar_valores_servicos: originalProposal.getBool('ocultar_valores_servicos'),
          })
          snapRec.set('snapshot_itens', prevItemsSnapshot)
          snapRec.set('valor_total', originalTotalValue)
          snapRec.set(
            'observacao_versao',
            `Versão ${currentVerStr} preservada antes de gerar ${nextVersion}`,
          )
          if (authUserId) {
            snapRec.set('criado_por', authUserId)
          }
          $app.save(snapRec)
        }
      } catch (errSnap) {
        console.log('[variacao] Aviso ao gravar snapshot prévio:', errSnap)
      }

      // Executar criação da quote, quote_items e nova proposta
      let newProposal = null

      $app.runInTransaction((txApp) => {
        // A. Criar nova quote para a variação
        const newQuote = new Record(colQuotes)
        newQuote.set('numero', num)
        newQuote.set('versao', nextVersion)
        newQuote.set('cliente', originalProposal.getString('cliente'))
        if (resolvedVendedor) {
          newQuote.set('vendedor', resolvedVendedor)
        }
        newQuote.set(
          'ambiente',
          originalProposal.getString('descricao') ||
            (origQuoteRec ? origQuoteRec.getString('ambiente') : 'Geral'),
        )
        newQuote.set('data_emissao', new Date().toISOString().slice(0, 10))
        newQuote.set(
          'validade',
          originalProposal.getString('validade') ||
            new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        )
        newQuote.set('status', 'Rascunho')
        newQuote.set(
          'observacoes',
          originalProposal.getString('observacoes_padrao_texto') ||
            (origQuoteRec ? origQuoteRec.getString('observacoes') : ''),
        )
        newQuote.set(
          'meios_pagamento',
          originalProposal.get('meios_pagamento') ||
            (origQuoteRec
              ? origQuoteRec.get('meios_pagamento')
              : ['Boleto', 'Transferência Bancária']),
        )
        newQuote.set(
          'forma_pagamento_tipo',
          originalProposal.getString('forma_pagamento_tipo') ||
            (origQuoteRec
              ? origQuoteRec.getString('forma_pagamento_tipo')
              : '50% Sinal + 50% ao Término'),
        )
        newQuote.set(
          'forma_pagamento_detalhe',
          originalProposal.getString('forma_pagamento_detalhe') ||
            (origQuoteRec ? origQuoteRec.getString('forma_pagamento_detalhe') : ''),
        )
        newQuote.set(
          'contato_aos_cuidados',
          originalProposal.getString('contato_aos_cuidados') ||
            (origQuoteRec ? origQuoteRec.getString('contato_aos_cuidados') : ''),
        )
        newQuote.set(
          'prazo_execucao',
          originalProposal.getString('prazo_execucao') ||
            (origQuoteRec ? origQuoteRec.getString('prazo_execucao') : ''),
        )
        txApp.save(newQuote)

        // B. Recriar quote_items na nova quote
        let newTotalCalc = 0
        const copiedItemsForSnap = []

        for (let i = 0; i < prevItemsSnapshot.length; i++) {
          const it = prevItemsSnapshot[i]
          const itRec = new Record(colQuoteItems)
          itRec.set('orcamento', newQuote.id)
          itRec.set('ambiente', it.ambiente)
          itRec.set('grupo_nome', it.grupo_nome)
          itRec.set('sistema_id', it.sistema_id)
          itRec.set('sistema_nome', it.sistema_nome)
          itRec.set('produto', it.produto)
          itRec.set('nome_item', it.nome_item)
          itRec.set('quantidade', it.quantidade)
          itRec.set('preco_unitario', it.preco_unitario)
          itRec.set('desconto_percentual', it.desconto_percentual)
          itRec.set('subtotal', it.subtotal)
          itRec.set('tipo_item', it.tipo_item)
          txApp.save(itRec)

          newTotalCalc += it.subtotal
          copiedItemsForSnap.push(
            Object.assign(
              {
                id: itRec.id,
                orcamento: newQuote.id,
              },
              it,
            ),
          )
        }

        const finalTotal = newTotalCalc > 0 ? newTotalCalc : originalTotalValue

        // C. Montar histórico resumido de versões
        let existingHistory = []
        try {
          const rawHist = originalProposal.get('historico_versoes')
          if (Array.isArray(rawHist)) {
            existingHistory = rawHist.slice()
          } else if (typeof rawHist === 'string') {
            existingHistory = JSON.parse(rawHist)
          }
        } catch (_) {}

        const hasOldInHist = existingHistory.some(function (h) {
          return h && h.versao === currentVerStr
        })
        if (!hasOldInHist) {
          existingHistory.push({
            versao: currentVerStr,
            data_alteracao: new Date().toISOString(),
            descricao_resumo: `Versão ${currentVerStr}`,
            valor: originalTotalValue,
            numero: num,
          })
        }

        existingHistory.unshift({
          versao: nextVersion,
          data_alteracao: new Date().toISOString(),
          usuario: authUserId,
          descricao_resumo: `Versão ${nextVersion} gerada a partir da ver ${currentVerStr}`,
          valor: finalTotal,
          numero: num,
        })

        // D. Criar novo registro em proposals com o MESMO numero e versao incrementada
        newProposal = new Record(colProposals)
        newProposal.set('numero', num)
        newProposal.set('versao', nextVersion)
        newProposal.set('proposta_pai', originalProposal.id)
        newProposal.set('cliente', originalProposal.getString('cliente'))
        newProposal.set('descricao', originalProposal.getString('descricao'))
        newProposal.set('valor', finalTotal)
        newProposal.set('data', new Date().toISOString().slice(0, 10))
        newProposal.set(
          'validade',
          originalProposal.getString('validade') ||
            new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        )
        newProposal.set('status', 'Rascunho')
        newProposal.set('orcamento_origem', newQuote.id)
        newProposal.set('contato_aos_cuidados', originalProposal.getString('contato_aos_cuidados'))
        newProposal.set('vendedor', resolvedVendedor)
        newProposal.set(
          'meios_pagamento',
          originalProposal.get('meios_pagamento') || ['Boleto', 'Transferência Bancária'],
        )
        newProposal.set(
          'forma_pagamento_tipo',
          originalProposal.getString('forma_pagamento_tipo') || '50% Sinal + 50% ao Término',
        )
        newProposal.set(
          'forma_pagamento_detalhe',
          originalProposal.getString('forma_pagamento_detalhe'),
        )
        // REGRA ESTRUTURAL (Sinal + Parcelas): copiar parcelas_json da origem ou derivar
        // da condição gravada (v0.0.1062). Valor gravado = JSON.stringify de array (nunca
        // objeto Go cru — lição v0.0.1039).
        var parcelasJsonOrigem = originalProposal.get('parcelas_json')
        var parcelasArray = []
        if (Array.isArray(parcelasJsonOrigem)) {
          parcelasArray = parcelasJsonOrigem
        } else if (typeof parcelasJsonOrigem === 'string' && parcelasJsonOrigem.trim()) {
          try {
            var parsedParcelas = JSON.parse(parcelasJsonOrigem)
            if (Array.isArray(parsedParcelas)) parcelasArray = parsedParcelas
          } catch (_) {}
        }
        if (parcelasArray.length === 0) {
          var fpt = String(originalProposal.getString('forma_pagamento_tipo') || '').trim()
          var fpd = String(originalProposal.getString('forma_pagamento_detalhe') || '').trim()
          if (fpt === 'Sinal (30% a 50%) + Parcelas (2 a 5)') {
            var mPct = fpd.match(/(\d{1,2})\s*%/)
            var pctSinal = mPct ? Math.min(95, Math.max(5, parseInt(mPct[1], 10))) : 30
            var nParc = 0
            var mParc = fpd.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
            if (mParc) {
              nParc = Math.min(24, Math.max(1, parseInt(mParc[1], 10)))
            } else {
              var nums = fpd.match(/\d+/g)
              if (nums && nums.length >= 2) nParc = Math.min(24, Math.max(1, parseInt(nums[1], 10)))
            }
            if (nParc >= 1 && finalTotal > 0) {
              var vSinal = Math.round(finalTotal * (pctSinal / 100) * 100) / 100
              var restante = Math.round((finalTotal - vSinal) * 100) / 100
              var vParcela = Math.round((restante / nParc) * 100) / 100
              var acc = 0
              parcelasArray.push({
                descricao: 'Sinal (' + pctSinal + '%)',
                valor: vSinal,
                dias: 0,
                tipo: 'sinal',
              })
              for (var pi = 1; pi <= nParc; pi++) {
                var isLast = pi === nParc
                var val = isLast ? Math.round((restante - acc) * 100) / 100 : vParcela
                acc += val
                parcelasArray.push({
                  descricao: 'Parcela ' + pi + '/' + nParc + ' (mensal)',
                  valor: val,
                  dias: pi * 30,
                  tipo: 'parcela',
                })
              }
            }
          }
        }
        if (parcelasArray.length > 0) {
          newProposal.set('parcelas_json', JSON.stringify(parcelasArray))
        }
        newProposal.set(
          'condicoes_garantia_texto',
          originalProposal.getString('condicoes_garantia_texto'),
        )
        newProposal.set(
          'observacoes_padrao_texto',
          originalProposal.getString('observacoes_padrao_texto'),
        )
        newProposal.set('prazo_execucao', originalProposal.getString('prazo_execucao'))
        newProposal.set(
          'ocultar_valores_servicos',
          originalProposal.getBool('ocultar_valores_servicos'),
        )
        newProposal.set('historico_versoes', existingHistory)

        txApp.save(newProposal)

        // E. Gravar snapshot da nova versão em proposal_versions
        try {
          const newSnap = new Record(colProposalVersions)
          newSnap.set('proposta', newProposal.id)
          newSnap.set('versao', nextVersion)
          newSnap.set('numero', num)
          newSnap.set('snapshot_proposta', {
            id: newProposal.id,
            numero: num,
            versao: nextVersion,
            cliente: newProposal.getString('cliente'),
            descricao: newProposal.getString('descricao'),
            valor: finalTotal,
            data: newProposal.getString('data'),
            validade: newProposal.getString('validade'),
            status: 'Rascunho',
            contato_aos_cuidados: newProposal.getString('contato_aos_cuidados'),
            vendedor: resolvedVendedor,
            meios_pagamento: newProposal.get('meios_pagamento'),
            forma_pagamento_tipo: newProposal.getString('forma_pagamento_tipo'),
            forma_pagamento_detalhe: newProposal.getString('forma_pagamento_detalhe'),
            parcelas_json: parcelasArray,
            condicoes_garantia_texto: newProposal.getString('condicoes_garantia_texto'),
            observacoes_padrao_texto: newProposal.getString('observacoes_padrao_texto'),
            prazo_execucao: newProposal.getString('prazo_execucao'),
            ocultar_valores_servicos: newProposal.getBool('ocultar_valores_servicos'),
          })
          newSnap.set('snapshot_itens', copiedItemsForSnap)
          newSnap.set('valor_total', finalTotal)
          newSnap.set(
            'observacao_versao',
            `Versão ativa ${nextVersion} gerada em ${new Date().toISOString().slice(0, 10)}`,
          )
          if (authUserId) {
            newSnap.set('criado_por', authUserId)
          }
          txApp.save(newSnap)
        } catch (snapErr) {
          console.log('[variacao] Aviso ao gravar snapshot da nova versão:', snapErr)
        }
      })

      return e.json(200, {
        ok: true,
        message: `Variação ${nextVersion} criada com sucesso para a proposta ${num}`,
        proposal: newProposal,
        next_version: nextVersion,
        original_version: currentVerStr,
        items_copied: prevItemsSnapshot.length,
      })
    } catch (err) {
      console.log('[variacao] Erro fatal:', err)
      return e.json(500, {
        ok: false,
        error: 'Falha ao criar variação da proposta: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
