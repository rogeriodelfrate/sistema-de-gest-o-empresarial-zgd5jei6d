import pb from '@/lib/pocketbase/client'
import {
  PricingSettingsModel,
  PricingComponent,
  PriceTableModel,
  CustomerClassification,
  ProductModel,
} from '@/types/erp'

export const DEFAULT_PRICING_COMPONENTS: PricingComponent[] = [
  {
    id: 'comp-1',
    nome: 'Impostos (Simples / CBS / IBS)',
    percentual: 14.5,
    habilitado: true,
    ordem: 1,
    tipo: 'imposto',
    incide_departamentos: false,
  },
  {
    id: 'comp-2',
    nome: 'Taxa Administrativa (Estrutura / Operação)',
    percentual: 15.0,
    habilitado: true,
    ordem: 2,
    tipo: 'taxa_adm',
    incide_departamentos: true,
  },
  {
    id: 'comp-3',
    nome: 'Comissão Comercial / Vendas',
    percentual: 5.0,
    habilitado: true,
    ordem: 3,
    tipo: 'comissao',
    incide_departamentos: false,
  },
  {
    id: 'comp-4',
    nome: 'Margem de Lucro Líquida Alvo',
    percentual: 20.0,
    habilitado: true,
    ordem: 4,
    tipo: 'margem',
    incide_departamentos: false,
  },
]

export const DEFAULT_PRODUTOS_COMPONENTS: PricingComponent[] = [
  {
    id: 'prod-imposto',
    nome: 'Impostos sobre Venda de Produtos (ICMS / CBS / IBS)',
    percentual: 12.0,
    habilitado: true,
    ordem: 1,
    tipo: 'imposto',
    incide_departamentos: false,
  },
  {
    id: 'prod-taxa-adm',
    nome: 'Taxa Administrativa (Estrutura / Operação - Pessoal Adm)',
    percentual: 12.0,
    habilitado: true,
    ordem: 2,
    tipo: 'taxa_adm',
    incide_departamentos: true,
  },
  {
    id: 'prod-comissao',
    nome: 'Comissão Comercial / Vendas de Produtos',
    percentual: 4.0,
    habilitado: true,
    ordem: 3,
    tipo: 'comissao',
    incide_departamentos: false,
  },
  {
    id: 'prod-margem',
    nome: 'Margem de Lucro Líquida Alvo (Produtos)',
    percentual: 20.0,
    habilitado: true,
    ordem: 4,
    tipo: 'margem',
    incide_departamentos: false,
  },
]

export const DEFAULT_SERVICOS_COMPONENTS: PricingComponent[] = [
  {
    id: 'serv-imposto',
    nome: 'Impostos sobre Serviços Prestados (ISS / CBS / IBS)',
    percentual: 8.5,
    habilitado: true,
    ordem: 1,
    tipo: 'imposto',
    incide_departamentos: false,
  },
  {
    id: 'serv-taxa-adm',
    nome: 'Taxa Administrativa e Operacional (Técnicos + Adm)',
    percentual: 18.0,
    habilitado: true,
    ordem: 2,
    tipo: 'taxa_adm',
    incide_departamentos: true,
  },
  {
    id: 'serv-comissao',
    nome: 'Comissão Comercial / Vendas de Serviços',
    percentual: 5.0,
    habilitado: true,
    ordem: 3,
    tipo: 'comissao',
    incide_departamentos: false,
  },
  {
    id: 'serv-margem',
    nome: 'Margem de Lucro Líquida Alvo (Serviços)',
    percentual: 23.0,
    habilitado: true,
    ordem: 4,
    tipo: 'margem',
    incide_departamentos: false,
  },
]

export const DEFAULT_ADMIN_SUGGESTION = {
  custo_pessoal_anual: 360000,
  custo_pessoal_produtos_anual: 120000,
  custo_pessoal_servicos_anual: 360000,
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

export interface OfficialPriceResult {
  precoSugerido: number
  totalPercentual: number
  markupResultante: number
  lucroBruto: number
  fatorDivisor: number
  isBlocked: boolean
  warningMessage?: string
}

/**
 * CÁLCULO OFICIAL DA PRECIFICAÇÃO (Pedido 1 do Usuário):
 * "A fórmula por percentual não é a mesma do markup. O preço de venda é:
 * PV = {PC / [(100 - %) / 100]}, onde PV é o preço de venda, PC é o preço de custo
 * e % é a soma dos percentuais indicados.
 * Ex. PC 100 e % 54,5. Então: 100 - 54,5 = 45,5; depois 45,5 / 100 = 0,455.
 * Depois, PC / 0,455 = 219,78, que é o PV."
 *
 * Markup resultante (Pedido 2 do Usuário):
 * "O cálculo do markup será PV / PC = 2,1978, e será uma informação, um resultado a ser consultado.
 * E não o cálculo em si."
 *
 * Proteção: caso a soma dos percentuais seja >= 100%, bloqueia e avisa para evitar divisão por zero/negativo.
 */
export function calculateOfficialPrice(
  custo: number,
  componentes: PricingComponent[],
): OfficialPriceResult {
  const safeCost = Math.max(0, Number(custo) || 0)
  const totalPercentual = Number(calculateTotalMarkupRate(componentes).toFixed(4))

  // Bloqueio de soma >= 100%
  if (totalPercentual >= 100) {
    return {
      precoSugerido: 0,
      totalPercentual,
      markupResultante: 0,
      lucroBruto: 0,
      fatorDivisor: 0,
      isBlocked: true,
      warningMessage: `A soma dos percentuais da cadeia (${totalPercentual.toFixed(2)}%) é maior ou igual a 100%. Impossível calcular preço de venda sem margem viável.`,
    }
  }

  // Divisor: (100 - %) / 100
  const fatorDivisor = (100 - totalPercentual) / 100

  if (safeCost <= 0) {
    return {
      precoSugerido: 0,
      totalPercentual,
      markupResultante: fatorDivisor > 0 ? Number((1 / fatorDivisor).toFixed(4)) : 0,
      lucroBruto: 0,
      fatorDivisor,
      isBlocked: false,
    }
  }

  const precoSugerido = Math.round((safeCost / fatorDivisor) * 100) / 100
  const markupResultante = safeCost > 0 ? Number((precoSugerido / safeCost).toFixed(4)) : 0
  const lucroBruto = Math.max(0, precoSugerido - safeCost)

  return {
    precoSugerido,
    totalPercentual,
    markupResultante,
    lucroBruto,
    fatorDivisor,
    isBlocked: false,
  }
}

/**
 * Conta rápida / estimativa inversa por markup:
 * "E servirá para uma conta rápida, em caso de um novo produto que se precise estimar o preço de venda."
 * PV = PC × markup
 */
export function estimatePriceFromMarkup(
  custo: number,
  markup: number,
): {
  precoEstimado: number
  markupInformado: number
  custo: number
  lucroEstimado: number
} {
  const safeCost = Math.max(0, Number(custo) || 0)
  const safeMarkup = Math.max(0, Number(markup) || 0)
  const precoEstimado = Math.round(safeCost * safeMarkup * 100) / 100
  const lucroEstimado = Math.max(0, precoEstimado - safeCost)

  return {
    precoEstimado,
    markupInformado: safeMarkup,
    custo: safeCost,
    lucroEstimado,
  }
}

/**
 * Calcula o markup resultante a partir do preço final e custo.
 * Regra: Markup é um RESULTADO da operação comercial e NÃO um dado de entrada (PV / PC).
 */
export function calculateResultingMarkup(preco: number, custo: number): number {
  const safePreco = Number(preco) || 0
  const safeCusto = Number(custo) || 0
  if (safeCusto <= 0) return 0
  return Number((safePreco / safeCusto).toFixed(4))
}

/**
 * Calcula a sugestão de taxa administrativa pelo tamanho da organização:
 * Sugestão (%) = ((Custo Pessoal + Custo Operacional + Custo Materiais) / Meta Faturamento Anual) * 100
 * Permite filtrar se custos operacionais ou de materiais incidem.
 */
export function calculateSuggestedAdminRate(params: {
  custoPessoalAnual: number
  custoOperacionalAnual: number
  custoMateriaisAnual: number
  metaFaturamentoAnual: number
  incluirOperacional?: boolean
  incluirMateriais?: boolean
}): {
  taxaSugerida: number
  totalCustosAnuais: number
  metaFaturamento: number
} {
  const incOper = params.incluirOperacional !== false
  const incMat = params.incluirMateriais !== false

  const totalCustosAnuais =
    (Number(params.custoPessoalAnual) || 0) +
    (incOper ? Number(params.custoOperacionalAnual) || 0 : 0) +
    (incMat ? Number(params.custoMateriaisAnual) || 0 : 0)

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

function parseComponents(raw: any, fallback: PricingComponent[]): PricingComponent[] {
  if (Array.isArray(raw) && raw.length > 0) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    } catch {
      // fallback
    }
  }
  return fallback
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
      const compsGeral = parseComponents(item.componentes, DEFAULT_PRICING_COMPONENTS)
      const compsProdutos = parseComponents(item.componentes_produtos, DEFAULT_PRODUTOS_COMPONENTS)
      const compsServicos = parseComponents(item.componentes_servicos, DEFAULT_SERVICOS_COMPONENTS)

      return {
        ...item,
        componentes: compsGeral,
        componentes_produtos: compsProdutos,
        componentes_servicos: compsServicos,
        custo_pessoal_produtos_anual:
          Number(item.custo_pessoal_produtos_anual) ||
          DEFAULT_ADMIN_SUGGESTION.custo_pessoal_produtos_anual,
        custo_pessoal_servicos_anual:
          Number(item.custo_pessoal_servicos_anual) ||
          DEFAULT_ADMIN_SUGGESTION.custo_pessoal_servicos_anual,
      }
    }

    // Criar se não existir
    const created = await pb.collection('pricing_settings').create<PricingSettingsModel>({
      singleton_key: 'default',
      taxa_administrativa_oficial: 15,
      custo_pessoal_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_anual,
      custo_pessoal_produtos_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_produtos_anual,
      custo_pessoal_servicos_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_servicos_anual,
      custo_operacional_anual: DEFAULT_ADMIN_SUGGESTION.custo_operacional_anual,
      custo_materiais_anual: DEFAULT_ADMIN_SUGGESTION.custo_materiais_anual,
      meta_faturamento_anual: DEFAULT_ADMIN_SUGGESTION.meta_faturamento_anual,
      taxa_adm_sugerida_calculada: 15,
      componentes: DEFAULT_PRICING_COMPONENTS,
      componentes_produtos: DEFAULT_PRODUTOS_COMPONENTS,
      componentes_servicos: DEFAULT_SERVICOS_COMPONENTS,
    })
    return created
  } catch (err) {
    console.warn('Erro ao carregar pricing_settings do PocketBase, usando defaults:', err)
    return {
      id: 'default',
      singleton_key: 'default',
      taxa_administrativa_oficial: 15,
      custo_pessoal_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_anual,
      custo_pessoal_produtos_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_produtos_anual,
      custo_pessoal_servicos_anual: DEFAULT_ADMIN_SUGGESTION.custo_pessoal_servicos_anual,
      custo_operacional_anual: DEFAULT_ADMIN_SUGGESTION.custo_operacional_anual,
      custo_materiais_anual: DEFAULT_ADMIN_SUGGESTION.custo_materiais_anual,
      meta_faturamento_anual: DEFAULT_ADMIN_SUGGESTION.meta_faturamento_anual,
      taxa_adm_sugerida_calculada: 15,
      componentes: DEFAULT_PRICING_COMPONENTS,
      componentes_produtos: DEFAULT_PRODUTOS_COMPONENTS,
      componentes_servicos: DEFAULT_SERVICOS_COMPONENTS,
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
    componentes_produtos: settings.componentes_produtos || DEFAULT_PRODUTOS_COMPONENTS,
    componentes_servicos: settings.componentes_servicos || DEFAULT_SERVICOS_COMPONENTS,
    taxa_administrativa_oficial: Number(settings.taxa_administrativa_oficial) || 0,
    custo_pessoal_anual: Number(settings.custo_pessoal_anual) || 0,
    custo_pessoal_produtos_anual: Number(settings.custo_pessoal_produtos_anual) || 0,
    custo_pessoal_servicos_anual: Number(settings.custo_pessoal_servicos_anual) || 0,
    custo_operacional_anual: Number(settings.custo_operacional_anual) || 0,
    custo_materiais_anual: Number(settings.custo_materiais_anual) || 0,
    meta_faturamento_anual: Number(settings.meta_faturamento_anual) || 0,
    taxa_adm_sugerida_calculada: Number(settings.taxa_adm_sugerida_calculada) || 0,
  }

  if (existingId && existingId !== 'default') {
    return await pb.collection('pricing_settings').update<PricingSettingsModel>(existingId, payload)
  }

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
 * Retorna os componentes da cadeia apropriada para o tipo de item (Produto vs Serviço)
 */
export function getComponentsForType(
  settings: PricingSettingsModel | null | undefined,
  tipo: 'Produto' | 'Serviço' | string,
): PricingComponent[] {
  if (!settings) {
    return tipo === 'Serviço' ? DEFAULT_SERVICOS_COMPONENTS : DEFAULT_PRODUTOS_COMPONENTS
  }

  if (tipo === 'Serviço') {
    if (Array.isArray(settings.componentes_servicos) && settings.componentes_servicos.length > 0) {
      return settings.componentes_servicos
    }
  } else {
    if (Array.isArray(settings.componentes_produtos) && settings.componentes_produtos.length > 0) {
      return settings.componentes_produtos
    }
  }

  // Fallback para componentes gerais ou padrão do tipo
  if (Array.isArray(settings.componentes) && settings.componentes.length > 0) {
    return settings.componentes
  }

  return tipo === 'Serviço' ? DEFAULT_SERVICOS_COMPONENTS : DEFAULT_PRODUTOS_COMPONENTS
}

export interface RecalculateItemSummary {
  id: string
  codigo: string
  nome: string
  tipo: 'Produto' | 'Serviço'
  custo: number
  precoAnterior: number
  precoNovo: number
  markupAnterior: number
  markupNovo: number
  mudou: boolean
}

export interface RecalculateBaseResult {
  totalItens: number
  recalculados: number
  inalterados: number
  erros: number
  itensAlterados: RecalculateItemSummary[]
  detalhesErros?: string[]
}

/**
 * RECALCULA TODA A BASE DE ITENS (PRODUTOS E SERVIÇOS)
 * Aplica a fórmula oficial com a cadeia apropriada (produtos vs serviços).
 * Retorna resumo completo para exibição na interface.
 */
export async function recalculateAllProductsAndServices(
  settingsOverride?: PricingSettingsModel,
): Promise<RecalculateBaseResult> {
  const currentSettings = settingsOverride || (await getPricingSettings())
  const compsProdutos = getComponentsForType(currentSettings, 'Produto')
  const compsServicos = getComponentsForType(currentSettings, 'Serviço')

  // Buscar todos os produtos e serviços ativos
  const allItems = await pb.collection('products').getFullList<ProductModel>({
    sort: 'codigo',
  })

  let recalculados = 0
  let inalterados = 0
  let erros = 0
  const itensAlterados: RecalculateItemSummary[] = []
  const detalhesErros: string[] = []

  for (const item of allItems) {
    try {
      const custo = Number(item.custo_unitario) || 0
      const precoAnterior = Number(item.preco_venda) || 0
      const isServico = item.tipo === 'Serviço'
      const comps = isServico ? compsServicos : compsProdutos

      // Se o item não tem custo (R$ 0), mantemos como está ou recalcula se custo > 0
      if (custo <= 0) {
        inalterados++
        continue
      }

      const calc = calculateOfficialPrice(custo, comps)
      if (calc.isBlocked) {
        erros++
        detalhesErros.push(`Item ${item.codigo} ignorado: soma percentual >= 100%`)
        continue
      }

      const precoNovo = calc.precoSugerido
      const markupNovo = calc.markupResultante
      const markupAnterior =
        custo > 0 ? Number((precoAnterior / custo).toFixed(4)) : Number(item.markup) || 1

      const mudou = Math.abs(precoNovo - precoAnterior) > 0.009

      if (mudou) {
        await pb.collection('products').update(item.id, {
          preco_venda: precoNovo,
          markup: markupNovo,
        })
        recalculados++
        itensAlterados.push({
          id: item.id,
          codigo: item.codigo || '—',
          nome: item.nome,
          tipo: isServico ? 'Serviço' : 'Produto',
          custo,
          precoAnterior,
          precoNovo,
          markupAnterior,
          markupNovo,
          mudou: true,
        })
      } else {
        inalterados++
      }
    } catch (err: any) {
      erros++
      detalhesErros.push(`Erro no item ${item.codigo || item.id}: ${err?.message || 'Falha'}`)
    }
  }

  return {
    totalItens: allItems.length,
    recalculados,
    inalterados,
    erros,
    itensAlterados,
    detalhesErros,
  }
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
