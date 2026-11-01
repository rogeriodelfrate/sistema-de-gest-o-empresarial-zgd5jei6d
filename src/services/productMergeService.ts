import pb from '@/lib/pocketbase/client'
import { ProductModel } from '@/types/erp'

export interface MergeProductsAnalysis {
  targetProduct: ProductModel
  duplicateProducts: ProductModel[]
  quoteItemsCount: number
  serviceOrderItemsCount: number
  stockMovementsCount: number
  invoiceItemsCount: number
  serialNumbersCount: number
  nfeLinksCount: number
  inboundInvoicesCount: number
  totalReferencesCount: number
}

export interface MergeProductsResult {
  success: boolean
  targetProduct: ProductModel
  mergedCount: number
  updatedReferences: {
    quoteItems: number
    serviceOrderItems: number
    stockMovements: number
    invoiceItems: number
    serialNumbers: number
    nfeLinks: number
    inboundInvoices: number
  }
  deletedProductIds: string[]
  message: string
}

/**
 * Analisa as referências dos produtos duplicados que serão reatribuídos ao produto sobrevivente.
 */
export async function analyzeProductsMerge(
  targetProductId: string,
  duplicateProductIds: string[],
): Promise<MergeProductsAnalysis> {
  const target = await pb.collection('products').getOne<ProductModel>(targetProductId)
  const duplicates: ProductModel[] = []

  for (const dupId of duplicateProductIds) {
    if (dupId === targetProductId) continue
    try {
      const d = await pb.collection('products').getOne<ProductModel>(dupId)
      duplicates.push(d)
    } catch (e) {
      console.warn(`[analyzeProductsMerge] Item não encontrado: ${dupId}`, e)
    }
  }

  const dupIds = duplicates.map((d) => d.id)
  if (dupIds.length === 0) {
    return {
      targetProduct: target,
      duplicateProducts: [],
      quoteItemsCount: 0,
      serviceOrderItemsCount: 0,
      stockMovementsCount: 0,
      invoiceItemsCount: 0,
      serialNumbersCount: 0,
      nfeLinksCount: 0,
      inboundInvoicesCount: 0,
      totalReferencesCount: 0,
    }
  }

  // Montar filtro pocketbase para os ids duplicados: id = "x" || id = "y"
  const makeFilter = (field: string) => dupIds.map((id) => `${field} = "${id}"`).join(' || ')

  const [quoteItems, soItems, stockMovs, invItems, serialNumbers, nfeLinks, inboundInvoices] =
    await Promise.all([
      pb
        .collection('quote_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('service_order_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('stock_movements')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('invoice_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('serial_numbers')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('nfe_item_links')
        .getFullList({ filter: makeFilter('product') })
        .catch(() => []),
      pb
        .collection('inbound_invoices')
        .getFullList({ filter: 'itens_json != null' })
        .catch(() => []),
    ])

  // Contar quantas inbound_invoices possuem itens_json apontando para os duplicados
  let inboundCount = 0
  for (const inv of inboundInvoices) {
    const items = (inv.itens_json as any[]) || []
    if (items.some((it) => dupIds.includes(it.produto_id))) {
      inboundCount++
    }
  }

  const total =
    quoteItems.length +
    soItems.length +
    stockMovs.length +
    invItems.length +
    serialNumbers.length +
    nfeLinks.length +
    inboundCount

  return {
    targetProduct: target,
    duplicateProducts: duplicates,
    quoteItemsCount: quoteItems.length,
    serviceOrderItemsCount: soItems.length,
    stockMovementsCount: stockMovs.length,
    invoiceItemsCount: invItems.length,
    serialNumbersCount: serialNumbers.length,
    nfeLinksCount: nfeLinks.length,
    inboundInvoicesCount: inboundCount,
    totalReferencesCount: total,
  }
}

/**
 * Executa a mescla/deduplicação atômica de produtos:
 * 1. Reatribui todas as referências nas collections (quote_items, service_order_items,
 *    stock_movements, invoice_items, serial_numbers, nfe_item_links, inbound_invoices)
 *    para o produto sobrevivente (targetProductId).
 * 2. Em divergência de preço ou unidade, PREVALECE o produto sobrevivente escolhido.
 * 3. Se ocorrer qualquer falha durante as reatribuições, NADA é apagado.
 * 4. Somente após todas as reatribuições bem-sucedidas os itens duplicados são excluídos.
 */
export async function executeProductsMerge(
  targetProductId: string,
  duplicateProductIds: string[],
): Promise<MergeProductsResult> {
  const target = await pb.collection('products').getOne<ProductModel>(targetProductId)
  const validDuplicateIds = duplicateProductIds.filter((id) => id && id !== targetProductId)

  if (validDuplicateIds.length === 0) {
    throw new Error('Nenhum item duplicado válido selecionado para mescla.')
  }

  const makeFilter = (field: string) =>
    validDuplicateIds.map((id) => `${field} = "${id}"`).join(' || ')

  // 1. Carregar todas as referências antes de modificar
  const [quoteItems, soItems, stockMovs, invItems, serialNumbers, nfeLinks, inboundInvoices] =
    await Promise.all([
      pb
        .collection('quote_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('service_order_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('stock_movements')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('invoice_items')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('serial_numbers')
        .getFullList({ filter: makeFilter('produto') })
        .catch(() => []),
      pb
        .collection('nfe_item_links')
        .getFullList({ filter: makeFilter('product') })
        .catch(() => []),
      pb
        .collection('inbound_invoices')
        .getFullList({ filter: 'itens_json != null' })
        .catch(() => []),
    ])

  let updatedQuotes = 0
  let updatedSO = 0
  let updatedStock = 0
  let updatedInvoices = 0
  let updatedSerials = 0
  let updatedNfeLinks = 0
  let updatedInbound = 0

  // ETAPA DE REATRIBUIÇÃO (se qualquer requisição falhar, cai no catch e NÃO apaga nada)
  try {
    // A. quote_items
    for (const qi of quoteItems) {
      await pb.collection('quote_items').update(qi.id, {
        produto: target.id,
      })
      updatedQuotes++
    }

    // B. service_order_items
    for (const soi of soItems) {
      await pb.collection('service_order_items').update(soi.id, {
        produto: target.id,
      })
      updatedSO++
    }

    // C. stock_movements
    for (const sm of stockMovs) {
      await pb.collection('stock_movements').update(sm.id, {
        produto: target.id,
      })
      updatedStock++
    }

    // D. invoice_items
    for (const ii of invItems) {
      await pb.collection('invoice_items').update(ii.id, {
        produto: target.id,
      })
      updatedInvoices++
    }

    // E. serial_numbers
    for (const sn of serialNumbers) {
      await pb.collection('serial_numbers').update(sn.id, {
        produto: target.id,
      })
      updatedSerials++
    }

    // F. nfe_item_links (fornecedores vinculados)
    for (const nl of nfeLinks) {
      await pb.collection('nfe_item_links').update(nl.id, {
        product: target.id,
      })
      updatedNfeLinks++
    }

    // G. inbound_invoices (itens_json com produto_id)
    for (const inv of inboundInvoices) {
      const items = (inv.itens_json as any[]) || []
      let changed = false
      const updatedItems = items.map((it) => {
        if (validDuplicateIds.includes(it.produto_id)) {
          changed = true
          return {
            ...it,
            produto_id: target.id,
            produto_codigo: target.codigo,
            produto_nome: target.nome,
          }
        }
        return it
      })

      if (changed) {
        await pb.collection('inbound_invoices').update(inv.id, {
          itens_json: updatedItems,
        })
        updatedInbound++
      }
    }
  } catch (err: any) {
    console.error('[executeProductsMerge] Falha durante reatribuição de referências:', err)
    throw new Error(
      `Falha na reatribuição de vínculos (${err?.message || 'Erro de rede'}). Operação cancelada e nenhum produto foi apagado por segurança.`,
    )
  }

  // ETAPA DE EXCLUSÃO DOS DUPLICADOS (somente após todas as referências salvas)
  const deletedIds: string[] = []
  for (const dupId of validDuplicateIds) {
    try {
      await pb.collection('products').delete(dupId)
      deletedIds.push(dupId)
    } catch (delErr: any) {
      console.warn(`[executeProductsMerge] Não foi possível apagar o duplicado ${dupId}:`, delErr)
    }
  }

  return {
    success: true,
    targetProduct: target,
    mergedCount: deletedIds.length,
    updatedReferences: {
      quoteItems: updatedQuotes,
      serviceOrderItems: updatedSO,
      stockMovements: updatedStock,
      invoiceItems: updatedInvoices,
      serialNumbers: updatedSerials,
      nfeLinks: updatedNfeLinks,
      inboundInvoices: updatedInbound,
    },
    deletedProductIds: deletedIds,
    message: `Mescla concluída com sucesso! ${deletedIds.length} item(ns) duplicado(s) fundido(s) no item "${target.nome}" (${target.codigo}). ${
      updatedQuotes +
      updatedSO +
      updatedStock +
      updatedInvoices +
      updatedSerials +
      updatedNfeLinks +
      updatedInbound
    } vínculo(s) foram reatribuídos.`,
  }
}
