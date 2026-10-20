import pb from '@/lib/pocketbase/client'
import { CombinedRuleModel, CombinedRuleStatus } from '@/types/erp'

export interface CreateCombinedRuleData {
  slug?: string
  titulo: string
  descricao: string
  status: CombinedRuleStatus
  data_registro?: string
  data_ultima_atualizacao?: string
  observacao_pendente?: string
  categoria?: string
  ordem?: number
}

export interface UpdateCombinedRuleData {
  slug?: string
  titulo?: string
  descricao?: string
  status?: CombinedRuleStatus
  data_ultima_atualizacao?: string
  observacao_pendente?: string
  categoria?: string
  ordem?: number
}

/**
 * Listar todos os combinados e regras acordados com o usuário
 */
export async function getCombinedRules(): Promise<CombinedRuleModel[]> {
  try {
    const records = await pb.collection('combined_rules').getFullList<CombinedRuleModel>({
      sort: 'ordem,created',
    })
    return records
  } catch (error) {
    console.error('Erro ao buscar combinados e regras:', error)
    return []
  }
}

/**
 * Obter um combinado específico por ID
 */
export async function getCombinedRuleById(id: string): Promise<CombinedRuleModel | null> {
  try {
    return await pb.collection('combined_rules').getOne<CombinedRuleModel>(id)
  } catch (error) {
    console.error(`Erro ao buscar combinado ${id}:`, error)
    return null
  }
}

/**
 * Criar um novo combinado/regra
 */
export async function createCombinedRule(data: CreateCombinedRuleData): Promise<CombinedRuleModel> {
  const payload = {
    ...data,
    data_registro: data.data_registro || new Date().toISOString(),
    data_ultima_atualizacao: data.data_ultima_atualizacao || new Date().toISOString(),
  }
  return await pb.collection('combined_rules').create<CombinedRuleModel>(payload)
}

/**
 * Atualizar um combinado existente (apenas Admin/Gestor conforme permissão)
 */
export async function updateCombinedRule(
  id: string,
  data: UpdateCombinedRuleData,
): Promise<CombinedRuleModel> {
  const payload = {
    ...data,
    data_ultima_atualizacao: new Date().toISOString(),
  }
  return await pb.collection('combined_rules').update<CombinedRuleModel>(id, payload)
}

/**
 * Excluir um combinado
 */
export async function deleteCombinedRule(id: string): Promise<boolean> {
  try {
    await pb.collection('combined_rules').delete(id)
    return true
  } catch (error) {
    console.error(`Erro ao excluir combinado ${id}:`, error)
    throw error
  }
}

/**
 * Obter um combinado específico por SLUG
 */
export async function getCombinedRuleBySlug(slug: string): Promise<CombinedRuleModel | null> {
  try {
    return await pb
      .collection('combined_rules')
      .getFirstListItem<CombinedRuleModel>(`slug = "${slug}"`)
  } catch (error) {
    return null
  }
}

/**
 * Upsert idempotente de regra combinada por slug
 */
export async function upsertCombinedRuleBySlug(
  slug: string,
  data: CreateCombinedRuleData,
): Promise<CombinedRuleModel> {
  const existing = await getCombinedRuleBySlug(slug)
  if (existing) {
    return await updateCombinedRule(existing.id, {
      ...data,
      slug,
    })
  }
  return await createCombinedRule({
    ...data,
    slug,
  })
}
