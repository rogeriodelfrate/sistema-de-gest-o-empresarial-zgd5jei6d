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
 * Regras fixas consolidadas do sistema para auto-sincronização no painel Combinados & Regras
 */
export const CORE_COMBINED_RULES: Array<CreateCombinedRuleData & { slug: string }> = [
  {
    slug: 'nota-valor-integral-uma-vez',
    titulo: 'Nota fiscal no valor integral, uma única vez por natureza (sem divisão por parcelas)',
    descricao:
      'A nota fiscal é gerada uma vez só no valor integral por natureza de operação: NF-e de materiais para o valor integral dos produtos e NFS-e de serviços para o valor integral da mão de obra. Nunca dividir o valor total das notas pelo número de faturas/parcelas nem gerar metades divididas.',
    categoria: 'Fiscal',
    status: 'ativo',
    ordem: 20,
    observacao_pendente: 'Regra ativa no fluxo de faturamento e aprovação de propostas.',
  },
  {
    slug: 'contas-a-receber-separados-das-notas',
    titulo: 'Contas a receber (vencimentos) separados das notas fiscais',
    descricao:
      'O contas a receber (vencimentos e parcelas) não é a mesma coisa que as notas fiscais e deve ser gerado separadamente no fluxo financeiro, rigorosamente conforme as condições e prazos acordados na proposta comercial, garantindo controle independente e conciliação bancária precisa.',
    categoria: 'Financeiro',
    status: 'ativo',
    ordem: 21,
    observacao_pendente: 'Regra ativa no módulo Financeiro e recebíveis.',
  },
  {
    slug: 'controle-pagamento-juntas-ou-separadas',
    titulo: 'Controle de pagamento de faturas: NF-e + NFS-e juntas ou separadas',
    descricao:
      'Controle formal de como as notas fiscais serão liquidadas pelo cliente: NF-e + NFS-e pagas juntas no mesmo recebível/pagamento ou separadas, cada qual com seu registro financeiro independente alocado nas datas de vencimento correspondentes.',
    categoria: 'Financeiro',
    status: 'ativo',
    ordem: 22,
    observacao_pendente: 'Opção selecionável na proposta e no financeiro.',
  },
  {
    slug: 'cartao-parcelas-ou-antecipacao-com-taxa',
    titulo:
      'Cartão de crédito no financeiro: parcelas individuais ou antecipação com taxa descontada',
    descricao:
      'No faturamento com cartão de crédito, o sistema abre escolha entre: (a) indicação de vencimentos individuais de cada parcela ou (b) antecipação total de todas as parcelas em uma data única, com campo para informar a taxa de antecipação (%) a ser descontada do total bruto gerando o valor líquido a receber.',
    categoria: 'Financeiro',
    status: 'ativo',
    ordem: 23,
    observacao_pendente: 'Campos ativos na proposta e no contas a receber.',
  },
  {
    slug: 'nfe-materiais-faturas-duplicatas-dados-bancarios',
    titulo: 'NF-e de materiais com faturas/duplicatas e dados de pagamento bancário/PIX no DANFE',
    descricao:
      'Na emissão de NF-e via Focus NFe, incluir obrigatoriamente: (1) o bloco FATURA/DUPLICATA com número sequencial (001, 002...), vencimento e valor de cada parcela acordada, e (2) os dados bancários completos da empresa (Banco, Agência, Conta Corrente, CNPJ e PIX) mais o vencimento nas Informações Complementares do DANFE.',
    categoria: 'Fiscal',
    status: 'ativo',
    ordem: 24,
    observacao_pendente: 'Implementado no hook Focus NF-e e Configurações Fiscais.',
  },
  {
    slug: 'proposta-ambientes-fases-visiveis',
    titulo:
      'Proposta: ambientes (fases) sempre visíveis como seções, com subtotal por ambiente e resumo por ambiente no quadro de valores',
    descricao:
      'Ambientes cadastrados na proposta funcionam como fases e devem sempre aparecer como seções explícitas no documento impresso/PDF e visualização (mesmo sem sistema). Cada seção de ambiente exibe seu subtotal de custos e o quadro de valores consolida as linhas por ambiente antes do total geral.',
    categoria: 'Comercial',
    status: 'ativo',
    ordem: 25,
    observacao_pendente:
      'Ambientes sempre visíveis como fases com subtotais e resumo no quadro de valores.',
  },
]

/**
 * Garante que todas as regras fiscais/financeiras obrigatórias existam no banco com status 'ativo'
 */
export async function syncCoreCombinedRules(): Promise<void> {
  for (const rule of CORE_COMBINED_RULES) {
    try {
      await upsertCombinedRuleBySlug(rule.slug, rule)
    } catch (e) {
      console.warn('[combinedRulesService] Erro ao sincronizar regra core:', rule.slug, e)
    }
  }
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
