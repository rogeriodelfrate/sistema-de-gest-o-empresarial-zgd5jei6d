import pb from '@/lib/pocketbase/client'
import {
  PricingSettingsModel,
  PricingComponent,
  PriceTableModel,
  CustomerClassification,
} from '@/types/erp'

export const DEFAULT_PRICING_COMPONENTS: PricingComponent[] = [
  {
    id: 'comp-1',
    nome: 'Impostos (Simples / CBS / IBS)',
    percentual: 14.5,
    habilitado: true,
    ordem: 1,
    tipo: 'imposto',
  },
  {
    id: 'comp-2',
    nome: 'Taxa Administrativa (Estrutura / Operação)',
    percentual: 15.0,
    habilitado: true,
    ordem: 2,
    tipo: 'taxa_adm',
  },
  {
    id: 'comp-3',
    nome: 'Comissão Comercial / Vendas',
    percentual: 5.0,
    habilitado: true,
    ordem: 3,
    tipo: 'comissao',
  },
  {
    id: 'comp-4',
    nome: 'Margem de Lucro Líquida Alvo',
    percentual: 20.0,
    habilitado: true,
    ordem: 4,
    tipo: 'margem',
  },
]

export const DEFAULT_ADMIN_SUGGESTION = {
  custo_pessoal_anual: 360000,
  custo_operacional_anual: 180000,
  custo_materiais_anual: 120000,
  meta_faturamento_anual: 4400000,
}

/**
 * Calcula a soma dos percentuais ativos da cadeia oficial de precificação.
 * Ex: 14.5 + 15 + 5 + 20 = 54.5%
 */
export function calculateTotalMarkupRate(componentes: PricingComponent[]): number {
  if (!Array.isArray(componentes)) return 0
  return componentes
    .filter((c) => c.habilitado)
    .reduce((sum, c) => sum + (Number(c.percentual) || 0), 0)
}

/**
 * CÁLCULO OFICIAL DA PRECIFICAÇÃO:
 * Base de cálculo por Markup Multiplicador derivado da cadeia percentual:
 * Soma dos percentuais = S% (ex: 54.5%).
 * Preço de venda oficial = Custo * (1 + S / 100).
 * Exemplo: Custo R$ 100,00 e componentes somando 54.5% => Preço = R$ 154,50.
 *
 * Markup resultante comercial (dado de saída): Preço / Custo
 * Ex: 154.50 / 100 = 1.545x
 */
export function calculateOfficialPrice(
  custo: number,
  componentes: PricingComponent[],
): {
  precoSugerido: number
  totalPercentual: number
  markupResultante: number
  lucroBruto: number
} {
  const safeCost = Math.max(0, Number(custo) || 0)
  const totalPercentual = calculateTotalMarkupRate(componentes)

  if (safeCost <= 0) {
    return {
      precoSugerido: 0,
      totalPercentual,
      markupResultante: 1 + totalPercentual / 100,
      lucroBruto: 0,
    }
  }

  const fator = 1 + totalPercentual / 100
  const precoSugerido = Math.round(safeCost * fator * 100) / 100
  const markupResultante = safeCost > 0 ? Number((precoSugerido / safeCost).toFixed(4)) : fator
  const lucroBruto = Math.max(0, precoSugerido - safeCost)

  return {
    precoSugerido,
    totalPercentual,
    markupResultante,
    lucroBruto,
  }
}

/**
 * Calcula o markup resultante a partir do preço final e custo.
 * Regra: Markup é um RESULTADO da operação comercial e NÃO um dado de entrada.
 */
export function calculateResultingMarkup(preco: number, custo: number): number {
  const safePreco = Number(preco) || 0
  const safeCusto = Number(custo) || 0
  if (safeCusto <= 0) return 0
  return Number((safePreco / safeCusto).toFixed(2))
}

/**
 * Calcula a sugestão de taxa administrativa pelo tamanho da organização:
 * Sugestão (%) = ((Custo Pessoal + Custo Operacional + Custo Materiais) / Meta Faturamento Anual) * 100
 */
export function calculateSuggestedAdminRate(params: {
  custoPessoalAnual: number
  custoOperacionalAnual: number
  custoMateriaisAnual: number
  metaFaturamentoAnual: number
}): {
  taxaSugerida: number
  totalCustosAnuais: number
  metaFaturamento: number
} {
  const totalCustosAnuais =
    (Number(params.custoPessoalAnual) || 0) +
    (Number(params.custoOperacionalAnual) || 0) +
    (Number(params.custoMateriaisAnual) || 0)

  const metaFaturamento = Number(params.metaFaturamentoAnual) || 0
  if (metaFaturamento <= 0) {
    return { taxaSugerida: 0, totalCustosAnuais, metaFaturamento }
  }

  const taxaSugerida = Number(((totalCustosAnuais / metaFaturamento) * 100).toFixed(2))
  return {
    taxaSugerida,
    totalCustosAnuais,
    metaFaturamento,
  }
}

/**
 * Obtém ou inicializa as configurações globais de precificação (Singleton)
 */
export async function getPricingSettings(): Promise<PricingSettingsModel> {
  try {
    const list = await pb.collection('pricing_settings').getList<PricingSettingsModel>(1, 1, {
      filter: 'singleton_key = "default"',
    })

    if (list.items.length > 0) {
      const item = list.items[0]
      let comps = item.componentes
      if (typeof comps === 'string') {
        try {
          comps = JSON.parse(comps)
        } catch {
          comps = DEFAULT_PRICING_COMPONENTS
        }
      }
      if (!Array.isArray(comps) || comps.length === 0) {
        comps = DEFAULT_PRICING_COMPONENTS
      }
      return {
        ...item,
        componentes: comps,
      }
    }

    // Criar se não existir
    const created = await pb.collection('pricing_settings').create<PricingSettingsModel>({
      singleton_key: 'default',
      taxa_administrativa_oficial: 15,
      custo_pessoal_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_anual,
      custo_operacional_anual: DEFAULT_ADMIN_SUGGESTION.custo_operacional_anual,
      custo_materiais_anual: DEFAULT_ADMIN_SUGGESTION.custo_materiais_anual,
      meta_faturamento_anual: DEFAULT_ADMIN_SUGGESTION.meta_faturamento_anual,
      taxa_adm_sugerida_calculada: 15,
      componentes: DEFAULT_PRICING_COMPONENTS,
    })
    return created
  } catch (err) {
    console.warn('Erro ao carregar pricing_settings do PocketBase, usando defaults:', err)
    return {
      id: 'default',
      singleton_key: 'default',
      taxa_administrativa_oficial: 15,
      custo_pessoal_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_anual,
      custo_operacional_anual: DEFAULT_ADMIN_SUGGESTION.custo_operacional_anual,
      custo_materiais_anual: DEFAULT_ADMIN_SUGGESTION.custo_materiais_anual,
      meta_faturamento_anual: DEFAULT_ADMIN_SUGGESTION.meta_faturamento_anual,
      taxa_adm_sugerida_calculada: 15,
      componentes: DEFAULT_PRICING_COMPONENTS,
      created: '',
      updated: '',
      collectionId: '',
      collectionName: 'pricing_settings',
    }
  }
}

/**
 * Salva as configurações globais de precificação
 */
export async function savePricingSettings(
  settings: Partial<PricingSettingsModel>,
  existingId?: string,
): Promise<PricingSettingsModel> {
  const payload = {
    singleton_key: 'default',
    componentes: settings.componentes || DEFAULT_PRICING_COMPONENTS,
    taxa_administrativa_oficial: Number(settings.taxa_administrativa_oficial) || 0,
    custo_pessoal_anual: Number(settings.custo_pessoal_anual) || 0,
    custo_operacional_anual: Number(settings.custo_operacional_anual) || 0,
    custo_materiais_anual: Number(settings.custo_materiais_anual) || 0,
    meta_faturamento_anual: Number(settings.meta_faturamento_anual) || 0,
    taxa_adm_sugerida_calculada: Number(settings.taxa_adm_sugerida_calculada) || 0,
  }

  if (existingId && existingId !== 'default') {
    return await pb.collection('pricing_settings').update<PricingSettingsModel>(existingId, payload)
  }

  // Tenta achar
  const existing = await pb
    .collection('pricing_settings')
    .getList<PricingSettingsModel>(1, 1, { filter: 'singleton_key = "default"' })
    .catch(() => ({ items: [] }))

  if (existing.items.length > 0) {
    return await pb
      .collection('pricing_settings')
      .update<PricingSettingsModel>(existing.items[0].id, payload)
  }

  return await pb.collection('pricing_settings').create<PricingSettingsModel>(payload)
}

/**
 * Lista todas as tabelas de preço com os ajustes de serviços e produtos
 */
export async function listPriceTables(): Promise<PriceTableModel[]> {
  try {
    const list = await pb.collection('price_tables').getFullList<PriceTableModel>({
      sort: 'ordem,nome',
    })
    return list
  } catch (err) {
    console.error('Erro ao listar tabelas de preço:', err)
    return []
  }
}

/**
 * Resolve qual tabela de preço aplicar para uma classificação de cliente:
 * - Pessoa Física, Pessoa Jurídica, Indústria, Parceria Comercial => Tabela Oficial (sem ajuste)
 * - Comissão Básica => Tabela 'Comissão Básica' (-5% serviços, 0% produtos)
 * - Comissão Especial => Tabela 'Comissão Especial' (+5% serviços, +10% produtos)
 * - Comissão Executivo => Tabela 'Comissão Executivo' (-8% serviços, -3% produtos)
 */
export function resolveTableForCustomerClassification(
  classification: CustomerClassification | string | undefined,
  tables: PriceTableModel[],
): {
  table: PriceTableModel | null
  nome: string
  percentualServicos: number
  percentualProdutos: number
  ehEspecial: boolean
} {
  const norm = (classification || 'Pessoa Jurídica').trim()

  // Buscar tabela vinculada especificamente à classificação
  let found = tables.find(
    (t) =>
      t.status !== 'Inativa' &&
      t.classificacao_cliente &&
      t.classificacao_cliente.toLowerCase() === norm.toLowerCase(),
  )

  // Se não achou, buscar pelo nome
  if (!found) {
    found = tables.find(
      (t) => t.status !== 'Inativa' && t.nome.toLowerCase() === norm.toLowerCase(),
    )
  }

  // Se não é comissão (PF, PJ, Indústria, Parceria), a tabela oficial é aplicada
  const ehComissao = norm.startsWith('Comissão')
  if (!found || !ehComissao) {
    const oficial =
      tables.find((t) => t.status !== 'Inativa' && (t.padrao || t.nome.includes('Oficial'))) ||
      tables[0] ||
      null

    return {
      table: oficial,
      nome: oficial?.nome || 'Tabela Oficial (Geral)',
      percentualServicos: Number(oficial?.percentual_servicos) || 0,
      percentualProdutos: Number(oficial?.percentual_produtos) || 0,
      ehEspecial: false,
    }
  }

  return {
    table: found,
    nome: found.nome,
    percentualServicos: Number(found.percentual_servicos) || 0,
    percentualProdutos: Number(found.percentual_produtos) || 0,
    ehEspecial: true,
  }
}

/**
 * Aplica o percentual de ajuste da tabela sobre o preço base do item (seja produto ou serviço)
 * Novo preço = precoBase * (1 + ajustePercentual / 100)
 */
export function applyTableAdjustmentToPrice(precoBase: number, ajustePercentual: number): number {
  const safePreco = Number(precoBase) || 0
  const safeAjuste = Number(ajustePercentual) || 0
  if (safePreco <= 0 || safeAjuste === 0) return safePreco
  const result = safePreco * (1 + safeAjuste / 100)
  return Math.round(result * 100) / 100
}

/**
 * Aprova uma solicitação de condições comerciais pontuais
 */
export async function aprovarCondicoesProposta(
  proposalId: string,
  aprovador: { id: string; nome: string },
  parecer?: string,
): Promise<void> {
  await pb.collection('proposals').update(proposalId, {
    status_aprovacao_condicoes: 'aprovado',
    aprovador_id: aprovador.id,
    aprovador_nome: aprovador.nome,
    data_decisao_aprovacao: new Date().toISOString(),
    parecer_aprovacao: parecer || 'Condições comerciais aprovadas pelo gestor.',
  })
}

/**
 * Reprova uma solicitação de condições comerciais pontuais
 * Restaura as condições da tabela da classificação original do cliente
 */
export async function reprovarCondicoesProposta(
  proposalId: string,
  aprovador: { id: string; nome: string },
  parecer: string,
  tabelaOriginal?: {
    id: string
    nome: string
    percentualServicos: number
    percentualProdutos: number
  },
): Promise<void> {
  const payload: any = {
    status_aprovacao_condicoes: 'reprovado',
    aprovador_id: aprovador.id,
    aprovador_nome: aprovador.nome,
    data_decisao_aprovacao: new Date().toISOString(),
    parecer_aprovacao: parecer || 'Condições comerciais reprovadas pelo gestor.',
    condicoes_override: false,
  }

  if (tabelaOriginal) {
    payload.tabela_preco_id = tabelaOriginal.id
    payload.tabela_preco_nome = tabelaOriginal.nome
    payload.ajuste_servicos_percentual = tabelaOriginal.percentualServicos
    payload.ajuste_produtos_percentual = tabelaOriginal.percentualProdutos
  }

  await pb.collection('proposals').update(proposalId, payload)
}

/**
 * Registra contraproposta comercial do gestor
 */
export async function negociarCondicoesProposta(
  proposalId: string,
  gestor: { id: string; nome: string },
  contraproposta: {
    tabelaId?: string
    tabelaNome?: string
    ajusteServicos: number
    ajusteProdutos: number
    observacao: string
  },
): Promise<void> {
  const contrapropostaObj = {
    gestor_id: gestor.id,
    gestor_nome: gestor.nome,
    data: new Date().toISOString(),
    tabela_id: contraproposta.tabelaId || '',
    tabela_nome: contraproposta.tabelaNome || '',
    ajuste_servicos_percentual: Number(contraproposta.ajusteServicos) || 0,
    ajuste_produtos_percentual: Number(contraproposta.ajusteProdutos) || 0,
    observacao: contraproposta.observacao || '',
    status: 'pendente_consultor',
  }

  await pb.collection('proposals').update(proposalId, {
    status_aprovacao_condicoes: 'contraproposta',
    contraproposta_json: contrapropostaObj,
    parecer_aprovacao: contraproposta.observacao,
  })
}

/**
 * Resposta do consultor à contraproposta do gestor: aceitar ou recusar/renegociar
 */
export async function responderContraproposta(
  proposalId: string,
  acao: 'aceitar' | 'recusar',
  contraproposta: any,
  novaJustificativa?: string,
): Promise<void> {
  if (acao === 'aceitar') {
    await pb.collection('proposals').update(proposalId, {
      status_aprovacao_condicoes: 'aprovado',
      tabela_preco_id: contraproposta.tabela_id || null,
      tabela_preco_nome: contraproposta.tabela_nome || null,
      ajuste_servicos_percentual: contraproposta.ajuste_servicos_percentual || 0,
      ajuste_produtos_percentual: contraproposta.ajuste_produtos_percentual || 0,
      condicoes_override: true,
      contraproposta_json: {
        ...contraproposta,
        status: 'aceita_pelo_consultor',
        data_resposta: new Date().toISOString(),
      },
    })
  } else {
    // Recusou ou renegociou => volta a pendente com nova justificativa
    await pb.collection('proposals').update(proposalId, {
      status_aprovacao_condicoes: 'pendente',
      contraproposta_json: {
        ...contraproposta,
        status: 'recusada_pelo_consultor',
        data_resposta: new Date().toISOString(),
        nova_justificativa: novaJustificativa || '',
      },
      parecer_aprovacao: novaJustificativa
        ? `Contraproposta recusada pelo consultor: ${novaJustificativa}`
        : 'Contraproposta recusada pelo consultor.',
    })
  }
}
