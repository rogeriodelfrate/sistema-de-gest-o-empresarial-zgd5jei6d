/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1784900000083: Backfill de invoice_items para faturas-mãe geradas de
 * proposta que nasceram SEM itens (bug REC-069).
 *
 * 1. Backfill específico da REC-069 (Proposta 278/26 — Remanejamento Leitor Facial,
 *    R$ 1.070,00, somente itens de serviço), copiando os itens de serviço da
 *    Proposta 278/26 (via quote_items do orçamento vinculado) para invoice_items
 *    vinculados à fatura, com LC 116 preenchida.
 *
 * 2. Varredura estrutural: localiza TODAS as faturas desdobradas_servico/desdobrada_produto
 *    com link_proposta preenchido e ZERO itens em invoice_items, e backfilla do mesmo jeito
 *    (itens de serviço → fatura de serviço; itens de produto → fatura de produto).
 *
 * Idempotente: pula faturas que já possuem itens; dentro da fatura, pula item duplicado
 * (mesmo nome_item). Serviço NUNCA recebe NCM/CFOP; produto NUNCA recebe campos
 * municipais. Não altera registros estruturais além de invoice_items.
 */
migrate((app) => {
  // --- helpers -------------------------------------------------------------

  const isServicoItem = (qIt, prodRec) => {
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

  const copiarItensParaFatura = (app, inv, qItems) => {
    const colInvItems = app.findCollectionByNameOrId('invoice_items')
    const invTipo = inv.getString('tipo') || 'servico'
    let criados = 0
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
      const isSrvIt = isServicoItem(qIt, prodRecIt)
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
    }
    return criados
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
            const orcId = proposta.getString('orcamento_origem')
            if (orcId) {
              const qIt069 = app.findRecordsByFilter(
                'quote_items',
                `orcamento = "${orcId}"`,
                'created',
                100,
                0,
              )
              const criados069 = copiarItensParaFatura(app, rec069, qIt069)
              console.log(`[migration 1784900000083] REC-069: ${criados069} itens backfillados`)
            }
          } catch (err069) {
            console.warn('[migration 1784900000083] REC-069: proposta não encontrada:', err069)
          }
        }
      }
    }
  } catch (err069Top) {
    console.warn(
      '[migration 1784900000083] REC-069 não encontrada (ok se ainda não existir):',
      err069Top,
    )
  }

  // --- 2. Varredura: faturas desdobradas com link_proposta e zero itens -----

  let varridas = 0
  let backfilladas = 0
  try {
    const vazias = app.findRecordsByFilter(
      'invoices',
      'link_proposta != "" && (nota_divisao = "desdobrada_servico" || nota_divisao = "desdobrada_produto")',
      'created',
      200,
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
      const orcId = proposta.getString('orcamento_origem')
      if (!orcId) continue

      let qItensV = []
      try {
        qItensV = app.findRecordsByFilter(
          'quote_items',
          `orcamento = "${orcId}"`,
          'created',
          100,
          0,
        )
      } catch (_) {}
      if (qItensV.length === 0) continue

      try {
        const criadosV = copiarItensParaFatura(app, inv, qItensV)
        varridas++
        if (criadosV > 0) {
          backfilladas++
          console.log(
            `[migration 1784900000083] ${inv.getString('numero')}: ${criadosV} itens backfillados (varredura)`,
          )
        }
      } catch (errV) {
        console.warn('[migration 1784900000083] Erro no backfill da varredura:', errV)
      }
    }
  } catch (errVarredura) {
    console.warn('[migration 1784900000083] Falha não bloqueante na varredura:', errVarredura)
  }
  console.log(
    `[migration 1784900000083] Varredura: ${varridas} faturas lidas, ${backfilladas} backfilladas`,
  )
}, null)
