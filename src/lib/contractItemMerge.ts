import { ContractItemComposition } from '@/types/erp'

/**
 * Normaliza uma string de texto para comparação insensível a maiúsculas/espaços redundantes.
 */
function normalizeStr(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
}

/**
 * Normaliza número para 2 casas decimais.
 */
function round2(num: number): number {
  return Math.round((num || 0) * 100) / 100
}

/**
 * Gera uma chave de identidade para verificar se dois itens são estritamente idênticos.
 * Um item é considerado idêntico se tem:
 * - Mesmo tipo (serviço x produto)
 * - Mesma descrição (nome)
 * - Mesmo preço unitário
 * - Mesmos códigos fiscais (NCM/CFOP para produto; LC116/Cód Municipal para serviço)
 */
export function getContractItemDeduplicationKey(item: ContractItemComposition): string {
  const tipo = item.tipo_item
  const nome = normalizeStr(item.nome)
  const preco = round2(item.preco)
  const produtoId = normalizeStr(item.produtoId)

  if (tipo === 'servico') {
    const lc116 = normalizeStr(item.lc116)
    const codMun = normalizeStr(item.codigo_municipal)
    const cnae = normalizeStr(item.cnae)
    return `servico|${produtoId}|${nome}|${preco}|${lc116}|${codMun}|${cnae}`
  }

  // Produto
  const ncm = normalizeStr(item.ncm)
  const cfop = normalizeStr(item.cfop)
  return `produto|${produtoId}|${nome}|${preco}|${ncm}|${cfop}`
}

export interface MergeContractItemsResult {
  mergedItems: ContractItemComposition[]
  addedCount: number
  updatedCount: number
}

/**
 * Acrescenta itens da proposta aos itens existentes evitando duplicação:
 * - Se um item importado for idêntico (mesma descrição, preço unitário e códigos fiscais), soma a quantidade e recalcula o subtotal.
 * - Caso contrário, adiciona como nova linha.
 */
export function appendContractItemsWithoutDuplicates(
  currentItems: ContractItemComposition[],
  incomingItems: ContractItemComposition[],
): MergeContractItemsResult {
  // Faz cópia profunda dos itens atuais para evitar mutação indesejada
  const result: ContractItemComposition[] = currentItems.map((it) => ({
    ...it,
    quantidade: round2(Number(it.quantidade) || 0),
    preco: round2(Number(it.preco) || 0),
    subtotal: round2(Number(it.subtotal) || 0),
  }))

  const existingMap = new Map<string, number>()
  result.forEach((it, idx) => {
    const key = getContractItemDeduplicationKey(it)
    // Se houver mais de uma linha idêntica previamente, guarda o primeiro índice
    if (!existingMap.has(key)) {
      existingMap.set(key, idx)
    }
  })

  let addedCount = 0
  let updatedCount = 0

  for (const inc of incomingItems) {
    const key = getContractItemDeduplicationKey(inc)
    const incQtd = round2(Number(inc.quantidade) || 1)
    const incPreco = round2(Number(inc.preco) || 0)

    if (existingMap.has(key)) {
      // Item idêntico já existe: somar quantidade
      const targetIdx = existingMap.get(key)!
      const targetItem = result[targetIdx]
      const novaQtd = round2((Number(targetItem.quantidade) || 0) + incQtd)
      targetItem.quantidade = novaQtd
      targetItem.subtotal = round2(novaQtd * (Number(targetItem.preco) || incPreco))
      // Preserva o flag se já estava definido no item existente; se não estava, mantém informativo
      if (inc.cobrar_mensalmente === true) {
        targetItem.cobrar_mensalmente = true
        targetItem.informativo = false
      }
      updatedCount++
    } else {
      // Item novo: adicionar linha
      const newItem: ContractItemComposition = {
        ...inc,
        id: inc.id || 'item_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        quantidade: incQtd,
        preco: incPreco,
        subtotal: round2(incQtd * incPreco),
        cobrar_mensalmente: inc.cobrar_mensalmente ?? false,
        informativo: inc.informativo ?? true,
      }
      result.push(newItem)
      existingMap.set(key, result.length - 1)
      addedCount++
    }
  }

  return {
    mergedItems: result,
    addedCount,
    updatedCount,
  }
}
