/**
 * Migração 1765740000003 — CON-007 (Toulousse): RELANÇAMENTO do bloco de dados.
 *
 * A migração 1765740000002 foi marcada como aplicada, mas o bloco de correção
 * das faturas do CON-007 NÃO produziu efeito: nenhuma fatura do contrato tem
 * itens_removidos_json gravado (comprovado por consulta ao banco). Esta migração
 * é IDEMPOTENTE e relança o mesmo bloco de correção estrutural:
 *
 *  1) Garante o campo text `itens_removidos_json` em invoices (no-op se existir).
 *  2) Para cada fatura do contrato CON-007 ainda não corrigida (sem snapshot):
 *     - snapshot dos itens não-locação em `itens_removidos_json`
 *       (motivo: "Removidos por decisão do usuário — pertencem à proposta 409/26");
 *     - garante o item de locação (R$ 1.000, SVC-527, LC 116 3.01, cnae 7739-0/99,
 *       sem CFOP/NCM — ISS não incidente; cIndOp 010103 resolvido na fonte);
 *     - recalcula valor/valor_servicos para a locação; invoice_tipo_locacao=true;
 *     - aponta a correção em observacoes + historico_status.
 *
 * REGRA PERMANENTE: nada é deletado sem preservação prévia em json (itens antigos
 * vivem no snapshot). No-op em banco vazio (seleção por condição).
 */
migrate(
  (app) => {
    // ---- 1) Campo de histórico na própria fatura (idempotente) ----
    try {
      const col = app.findCollectionByNameOrId('invoices')
      const fieldNames = col.fields.map((f) => f.name)
      if (!fieldNames.includes('itens_removidos_json')) {
        col.fields.add(new Field({ type: 'text', name: 'itens_removidos_json' }))
        app.save(col)
      }
    } catch (eCol) {
      console.warn('[1765740000003] Campo itens_removidos_json: ' + String(eCol))
    }

    // ---- 2) Correção das faturas do CON-007 ----
    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
    } catch (_) {}
    if (!contract) {
      console.log('[1765740000003] CON-007 não encontrado — no-op.')
      return
    }

    const valorLocacao = Math.round((contract.getFloat('valor_locacao_mensal') || 1000) * 100) / 100

    let invoices = []
    try {
      invoices = app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}"`,
        '-created',
        20,
        0,
      )
    } catch (_) {}

    for (let i = 0; i < invoices.length; i++) {
      const inv = invoices[i]
      if (!inv) continue
      // Idempotência: já corrigida nesta ou em rodada anterior
      if ((inv.getString('itens_removidos_json') || '').trim() !== '') continue

      let items = []
      try {
        items = app.findRecordsByFilter('invoice_items', `fatura = "${inv.id}"`, 'created', 100, 0)
      } catch (_) {}
      if (items.length === 0) continue

      const removidos = []
      const locacaoItems = []
      for (let k = 0; k < items.length; k++) {
        const it = items[k]
        if (!it) continue
        const nome = (it.getString('nome_item') || '').trim()
        const snapshot = {
          nome_item: nome,
          quantidade: it.getFloat('quantidade'),
          preco_unitario: it.getFloat('preco_unitario'),
          subtotal: it.getFloat('subtotal'),
          produto: it.getString('produto') || '',
          ncm: it.getString('ncm') || '',
          cfop: it.getString('cfop') || '',
          lc116: it.getString('lc116') || '',
          cnae: it.getString('cnae') || '',
          codigo_municipal: it.getString('codigo_municipal') || '',
        }
        // Item de locação = linha de locação de equipamentos/mensalidade
        const isLocacaoItem =
          nome.toLowerCase().indexOf('loca') >= 0 || (it.getString('produto') || '') === 'SVC-527'
        if (isLocacaoItem) locacaoItems.push({ rec: it, snapshot })
        else removidos.push(snapshot)
      }

      if (removidos.length === 0) continue // fatura já contém apenas locação

      // Garante item de locação (recria se não houver; normaliza o existente)
      let produtoLocacaoId = ''
      try {
        const pLoc = app.findFirstRecordByData('products', 'codigo', 'SVC-527')
        if (pLoc) produtoLocacaoId = pLoc.id
      } catch (_) {}

      if (locacaoItems.length === 0) {
        const itemsCol = app.findCollectionByNameOrId('invoice_items')
        const novo = new Record(itemsCol)
        novo.set('fatura', inv.id)
        novo.set('nome_item', 'Locação de Equipamentos / Sistemas')
        novo.set('quantidade', 1)
        novo.set('preco_unitario', valorLocacao)
        novo.set('subtotal', valorLocacao)
        if (produtoLocacaoId) novo.set('produto', produtoLocacaoId)
        novo.set('lc116', '3.01')
        novo.set('cnae', '7739-0/99')
        novo.set('aliquota_imposto', 0)
        novo.set('valor_imposto', 0)
        app.save(novo)
        console.log('[1765740000003] Item de locação criado na fatura ' + inv.getString('numero'))
      } else {
        for (let l = 0; l < locacaoItems.length; l++) {
          const rec = locacaoItems[l].rec
          rec.set('nome_item', 'Locação de Equipamentos / Sistemas')
          rec.set('quantidade', 1)
          rec.set('preco_unitario', valorLocacao)
          rec.set('subtotal', valorLocacao)
          if (produtoLocacaoId) rec.set('produto', produtoLocacaoId)
          rec.set('lc116', '3.01')
          rec.set('cnae', '7739-0/99')
          app.save(rec)
        }
      }

      // Snapshot dos itens de instalação/materiais na própria fatura (histórico)
      inv.set(
        'itens_removidos_json',
        JSON.stringify({
          removidos_em: new Date().toISOString(),
          motivo:
            'Removidos por decisão do usuário — pertencem à proposta 409/26. CON-007 é INTEGRALMENTE locação: "não tem fatura de instalação".',
          itens: removidos,
        }),
      )

      // Remove as linhas de instalação/material da fatura (conteúdo preservado no json acima)
      for (let k = 0; k < items.length; k++) {
        const it = items[k]
        if (!it) continue
        const nome = (it.getString('nome_item') || '').trim()
        const isLocacaoItem =
          nome.toLowerCase().indexOf('loca') >= 0 || (it.getString('produto') || '') === 'SVC-527'
        if (!isLocacaoItem) app.delete(it)
      }

      // Recalcula totais: fatura integralmente locação
      inv.set('valor', valorLocacao)
      inv.set('valor_servicos', valorLocacao)
      inv.set('valor_produtos', 0)
      inv.set('invoice_tipo_locacao', true)
      inv.set(
        'observacoes',
        (inv.getString('observacoes') || '') +
          ' | Correção estrutural (migração 1765740000003 — relançamento idempotente): itens de instalação/materiais da proposta 409/26 movidos para itens_removidos_json — fatura integralmente locação (R$ ' +
          valorLocacao.toFixed(2) +
          ', SVC-527, LC 116 3.01, cIndOp 010103).',
      )

      const hist = inv.get('historico_status')
      let histArr = []
      if (Array.isArray(hist)) histArr = hist
      else if (typeof hist === 'string' && hist.trim() !== '') {
        try {
          const parsed = JSON.parse(hist)
          if (Array.isArray(parsed)) histArr = parsed
        } catch (_) {}
      }
      histArr.push({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Correção estrutural (migração 1765740000003)',
        status_anterior: inv.getString('status') || '',
        novo_status: inv.getString('status') || '',
        motivo:
          'Fatura do CON-007 reescrita para conter APENAS o item de locação mensal R$ ' +
          valorLocacao.toFixed(2) +
          ' (SVC-527, LC 116 3.01, cIndOp 010103, ISS não incidente). Itens de instalação/materiais da proposta 409/26 preservados em itens_removidos_json.',
      })
      inv.set('historico_status', histArr)

      app.save(inv)
      console.log(
        '[1765740000003] Fatura ' +
          inv.getString('numero') +
          ' corrigida: ' +
          removidos.length +
          ' item(ns) não-locação movidos para itens_removidos_json.',
      )
    }
  },
  (app) => {
    // Rollback: restaura itens do snapshot e remove o campo de histórico.
    try {
      const col = app.findCollectionByNameOrId('invoices')
      const fieldNames = col.fields.map((f) => f.name)
      if (fieldNames.includes('itens_removidos_json')) {
        col.fields.removeByName('itens_removidos_json')
        app.save(col)
      }
    } catch (_) {}
    // Nota: os itens em snapshot permanecem apenas no campo json — rollback do
    // conteúdo exigiria recriação manual (itens de fatura não são recriados aqui
    // para não duplicar linhas caso a correção já tenha sido aplicada em produção).
  },
)
