import pb from '@/lib/pocketbase/client'
import { NfeItemLinkModel, ProductModel } from '@/types/erp'

/**
 * Normaliza textos para casamento resiliente:
 * - Converte para minúsculas
 * - Remove acentos
 * - Remove pontuações e múltiplos espaços
 */
export function normalizeItemText(text?: string | null): string {
  if (!text) return ''
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normaliza CNPJ removendo formatação
 */
export function cleanCnpj(cnpj?: string | null): string {
  if (!cnpj) return ''
  return cnpj.replace(/\D/g, '').trim()
}

export interface MatchLinkParams {
  supplierCnpj?: string
  supplierProductCode?: string
  supplierDescription?: string
  ncm?: string
}

export interface MatchLinkResult {
  linkId: string
  productId: string
  productCode?: string
  productName?: string
  customName?: string
}

/**
 * Carrega todos os links existentes no banco para cache em memória ou consulta direta
 */
export async function getAllNfeItemLinks(): Promise<NfeItemLinkModel[]> {
  try {
    return await pb.collection('nfe_item_links').getFullList<NfeItemLinkModel>({
      expand: 'product',
      sort: '-updated',
    })
  } catch (err) {
    console.warn('Erro ao carregar vínculos de itens de NF-e:', err)
    return []
  }
}

/**
 * Tenta encontrar um vínculo para um item importado.
 * Regras de prioridade:
 * 1. Mesmo CNPJ do emitente + Mesmo código do produto no fornecedor
 * 2. Mesmo CNPJ do emitente + Mesma descrição normalizada
 * 3. Mesmo CNPJ do emitente + Mesmo código NCM (se código coincidir)
 * 4. Mesma descrição normalizada (caso o mesmo item já tenha sido cadastrado com vínculo)
 */
export function findMatchingLink(
  item: MatchLinkParams,
  cachedLinks: NfeItemLinkModel[],
): MatchLinkResult | null {
  const cnpj = cleanCnpj(item.supplierCnpj)
  const code = (item.supplierProductCode || '').trim()
  const descNorm = normalizeItemText(item.supplierDescription)
  const ncm = (item.ncm || '').replace(/\D/g, '')

  // 1. Mesmo CNPJ + mesmo código do produto na nota
  if (cnpj && code) {
    const match = cachedLinks.find(
      (l) => cleanCnpj(l.supplier_cnpj) === cnpj && (l.supplier_product_code || '').trim() === code,
    )
    if (match) {
      return {
        linkId: match.id,
        productId: match.product,
        productCode: match.expand?.product?.codigo,
        productName: match.expand?.product?.nome,
        customName: match.custom_name,
      }
    }
  }

  // 2. Mesmo CNPJ + mesma descrição normalizada
  if (cnpj && descNorm) {
    const match = cachedLinks.find(
      (l) =>
        cleanCnpj(l.supplier_cnpj) === cnpj &&
        (l.supplier_description_normalized === descNorm ||
          normalizeItemText(l.supplier_description) === descNorm),
    )
    if (match) {
      return {
        linkId: match.id,
        productId: match.product,
        productCode: match.expand?.product?.codigo,
        productName: match.expand?.product?.nome,
        customName: match.custom_name,
      }
    }
  }

  // 3. Mesma descrição normalizada globalmente (se não houver CNPJ específico ou fornecedor similar)
  if (descNorm && descNorm.length >= 4) {
    const match = cachedLinks.find(
      (l) =>
        l.supplier_description_normalized === descNorm ||
        normalizeItemText(l.supplier_description) === descNorm,
    )
    if (match) {
      return {
        linkId: match.id,
        productId: match.product,
        productCode: match.expand?.product?.codigo,
        productName: match.expand?.product?.nome,
        customName: match.custom_name,
      }
    }
  }

  return null
}

export interface SaveLinkParams {
  supplierCnpj?: string
  supplierProductCode?: string
  supplierDescription?: string
  ncm?: string
  productId: string
  customName?: string
}

/**
 * Cria ou atualiza um vínculo persistente entre o item do fornecedor e o catálogo.
 */
export async function saveNfeItemLink(params: SaveLinkParams): Promise<NfeItemLinkModel> {
  const cnpj = cleanCnpj(params.supplierCnpj)
  const code = (params.supplierProductCode || '').trim()
  const descNorm = normalizeItemText(params.supplierDescription)
  const ncm = (params.ncm || '').trim()

  // Verificar se já existe um link para este CNPJ + Código ou CNPJ + Descrição
  let existingId: string | null = null
  try {
    let filter = ''
    if (cnpj && code) {
      filter = `supplier_cnpj = "${cnpj}" && supplier_product_code = "${code}"`
    } else if (cnpj && descNorm) {
      filter = `supplier_cnpj = "${cnpj}" && supplier_description_normalized = "${descNorm}"`
    }

    if (filter) {
      const existing = await pb
        .collection('nfe_item_links')
        .getFirstListItem<NfeItemLinkModel>(filter)
      if (existing) {
        existingId = existing.id
      }
    }
  } catch {
    // Não encontrado, criaremos novo
  }

  const payload = {
    supplier_cnpj: cnpj,
    supplier_product_code: code,
    supplier_description: params.supplierDescription || '',
    supplier_description_normalized: descNorm,
    ncm,
    product: params.productId,
    custom_name: params.customName || '',
  }

  if (existingId) {
    return await pb.collection('nfe_item_links').update<NfeItemLinkModel>(existingId, payload, {
      expand: 'product',
    })
  } else {
    return await pb.collection('nfe_item_links').create<NfeItemLinkModel>(payload, {
      expand: 'product',
    })
  }
}

/**
 * Remove um vínculo salvo caso o usuário queira desvincular.
 */
export async function deleteNfeItemLink(linkId: string): Promise<boolean> {
  try {
    await pb.collection('nfe_item_links').delete(linkId)
    return true
  } catch (err) {
    console.error('Erro ao deletar vínculo de NF-e:', err)
    return false
  }
}
