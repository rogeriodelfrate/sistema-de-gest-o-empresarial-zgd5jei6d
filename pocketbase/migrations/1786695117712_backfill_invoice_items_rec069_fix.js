/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1786695117712 — Backfill REAL do bug REC-069.
 *
 * A migration 1784900000083 foi aplicada com um bug: lia `proposta.getString('orcamento')`
 * (campo inexistente — o campo real é `orcamento_origem`), então copiou 0 itens.
 * Esta migration corrective executa o backfill com o campo correto:
 *
 * 1. REC-069: copia os itens de serviço da Proposta 278/26 (via quote_items do
 *    orçamento 2aaptok3asecpzy) para invoice_items vinculados à fatura, com LC 116.
 * 2. Varredura estrutural: TODAS as faturas desdobradas_servico/desdobrada_produto com
 *    link_proposta e ZERO itens em invoice_items recebem o mesmo backfill (serviço →
 *    fatura de serviço, produto → fatura de produto).
 *
 * Idempotente: pula faturas que já têm itens; dentro da fatura, pula nome duplicado.
 * Disciplina fiscal: serviço NUNCA leva NCM/CFOP; produto NUNCA leva campos municipais.
 * Roda inline contra o banco real (sem auto-chamada HTTP).
 */
migrate((app) => {
  // --- helpers -------------------------------------------------------------

  const classifySrv = (qIt, prodRec) => {
    const tipoFiscalIt = qIt.getString('tipo_item_fiscal') || ''
    const tipoItemIt = qIt.getString('tipo_item') || ''
    const prodTipoIt = prodRec ? (prodRec.getString('tipo') || '').toLowerCase().trim() : ''
    if (tipoFiscalIt === 'servico' || tipoItemIt === 'servico') return true
    if (tipoFiscalIt === 'produto' || tipoItemIt === 'produto') return false
    if (prodTipoIt === 'servico' || prodTipoIt === 'serviço') return true
    if (prodTipoIt === 'produto') return false
    return Boolean(
      qIt.getString('lc116') ||
      qIt.getString('lc116_codigo6') ||
      qIt.getString('codigo_servico_municipal'),
    )
  }

  const copiarItensParaFatura = (app, inv, qItems, logTag) => {
    const colInvItems = app.findCollectionByNameOrId('invoice_items')
    const invTipo = inv.getString('tipo') || 'servico'
    let criados = 0
    let soma = 0
    for (let i = 0; i < qItems.length; i++) {
      const qIt = qItems[i]
      const subIt =
        qIt.getFloat('subtotal') || qIt.getFloat('quantidade') * qIt.getFloat('preco_unitario') || 0
      const prodIdIt = qIt.getString('produto')
      let prodRecIt = null
      if (prodIdIt) {
        try {
          prodRecIt = app.findFirstRecordByData('products', 'id', prodIdIt)
        } catch (_) {}
      }
      const isSrvIt = classifySrv(qIt, prodRecIt)
      if (isSrvIt && invTipo !== 'servico') continue
      if (!isSrvIt && invTipo !== 'produto') continue

      const nomeIt = qIt.getString('nome_item') || 'Item da Fatura'
      const safeName = nomeIt.replace(/"/g, '\\"')
      const dup = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${inv.id}" && nome_item = "${safeName}"`,
        'created',
        1,
        0,
      )
      if (dup.length > 0) continue

      const novoItem = new Record(colInvItems)
      novoItem.set('fatura', inv.id)
      novoItem.set('produto', prodIdIt || '')
      novoItem.set('nome_item', nomeIt)
      novoItem.set('quantidade', qIt.getFloat('quantidade') || 1)
      novoItem.set('preco_unitario', qIt.getFloat('preco_unitario') || subIt)
      novoItem.set('subtotal', subIt)
      novoItem.set('custo_unitario', prodRecIt ? prodRecIt.getFloat('custo_unitario') || 0 : 0)
      novoItem.set(
        'ncm',
        isSrvIt ? '' : qIt.getString('ncm') || (prodRecIt ? prodRecIt.getString('ncm') || '' : ''),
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
      criados++
      soma += subIt
    }
    console.log(
      `[migration 1786695117712] ${logTag}: ${criados} itens criados, soma R$ ${soma.toFixed(2)}`,
    )
    return { criados, soma }
  }

  const orcamentoDaProposta = (proposta) => {
    const viaOrigem = proposta.getString('orcamento_origem') || ''
    if (viaOrigem) return viaOrigem
    // fallback defensivo: campo antigo 'orcamento', se existir em alguma versão
    try {
      const viaAntigo = proposta.getString('orcamento')
      if (viaAntigo) return viaAntigo
    } catch (_) {}
    return ''
  }

  // --- 1. REC-069 -----------------------------------------------------------

  try {
    const rec069 = app.findFirstRecordByData('invoices', 'numero', 'REC-069')
    if (rec069) {
      const jaTem = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${rec069.id}"`,
        'created',
        1,
        0,
      )
      if (jaTem.length === 0) {
        const propId = rec069.getString('link_proposta')
        if (propId) {
          try {
            const proposta = app.findRecordById('proposals', propId)
            const orcId = orcamentoDaProposta(proposta)
            if (orcId) {
              const qIt069 = app.findRecordsByFilter(
                'quote_items',
                `orcamento = "${orcId}"`,
                'created',
                500,
                0,
              )
              copiarItensParaFatura(app, rec069, qIt069, `REC-069 (${propId})`)
            } else {
              console.warn('[migration 1786695117712] REC-069: proposta sem orçamento de origem')
            }
          } catch (err069) {
            console.warn('[migration 1786695117712] REC-069: proposta não encontrada:', err069)
          }
        }
      } else {
        console.log('[migration 1786695117712] REC-069 já possui itens — nada a fazer')
      }
    } else {
      console.warn('[migration 1786695117712] REC-069 não encontrada')
    }
  } catch (err069Top) {
    console.warn('[migration 1786695117712] Falha no bloco REC-069:', err069Top)
  }

  // --- 2. Varredura: faturas desdobradas com link_proposta e zero itens -----

  let varridas = 0
  let backfilladas = 0
  try {
    const vazias = app.findRecordsByFilter(
      'invoices',
      'link_proposta != "" && (nota_divisao = "desdobrada_servico" || nota_divisao = "desdobrada_produto")',
      'created',
      500,
      0,
    )
    for (let v = 0; v < vazias.length; v++) {
      const inv = vazias[v]
      const temItens = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${inv.id}"`,
        'created',
        1,
        0,
      )
      if (temItens.length > 0) continue

      const propId = inv.getString('link_proposta')
      if (!propId) continue
      let proposta = null
      try {
        proposta = app.findRecordById('proposals', propId)
      } catch (_) {}
      if (!proposta) continue
      const orcId = orcamentoDaProposta(proposta)
      if (!orcId) continue

      let qItensV = []
      try {
        qItensV = app.findRecordsByFilter(
          'quote_items',
          `orcamento = "${orcId}"`,
          'created',
          500,
          0,
        )
      } catch (_) {}
      if (qItensV.length === 0) continue

      try {
        const r = copiarItensParaFatura(app, inv, qItensV, `varredura ${inv.getString('numero')}`)
        varridas++
        if (r.criados > 0) backfilladas++
      } catch (errV) {
        console.warn('[migration 1786695117712] Erro no backfill da varredura:', errV)
      }
    }
  } catch (errVarredura) {
    console.warn('[migration 1786695117712] Falha não bloqueante na varredura:', errVarredura)
  }
  console.log(
    `[migration 1786695117712] Varredura concluída: ${varridas} faturas sem itens lidas, ${backfilladas} backfilladas`,
  )
}, null)
