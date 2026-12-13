import pb from '@/lib/pocketbase/client'
import { formatCurrency } from '@/lib/formatters'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import {
  ProjectModel,
  ProjectCostEntryModel,
  ProjectLaborCrewMember,
  ProposalModel,
  ProjectStatus,
  ProjectCostType,
  InboundInvoiceModel,
  CustomerModel,
  EmployeeModel,
  getNextSequence,
} from '@/types/erp'
import { calculateHaversineDistance } from './geolocationService'
import { calculateVehiclesConsumption } from './vehicleFleetService'
import { calcularCustoEstimadoDeProposta } from '@/lib/custoEstimadoObra'

/**
 * Ciclo de vida do projeto (v0.0.1024):
 * - Concluir: projeta vira status 'concluido' — em toda a coleção projects só é
 *   permitido editar quando status !== 'concluido' (trava também no pb_hook projects_protection).
 * - Reativar: volta 'concluido' -> 'em_andamento' — SOMENTE gestor (isGestor),
 *   com verificação também no backend (user_roles.role/nivel_acesso).
 * - Excluir: bloqueado pelo backend quando o projeto tem vínculos (custos apontados,
 *   OS, proposta, despesas) — nesses casos o projeto deve ser cancelado, nunca apagado,
 *   para não apagar custos que alimentam o Financeiro.
 */
export interface ProjectLinkedCounts {
  lancamentos: number
  ordensServico: number
  propostas: number
}

export async function countProjectLinks(projectId: string): Promise<ProjectLinkedCounts> {
  const [lancamentos, ordensServico, propostas] = await Promise.all([
    pb.collection('project_cost_entries').getList(1, 1, {
      filter: `project = "${projectId}" && (status != 'anulado' || status = '')`,
    }),
    pb.collection('service_orders').getList(1, 1, { filter: `project = "${projectId}"` }),
    pb.collection('propostas').getList(1, 1, { filter: `projeto = "${projectId}"` }),
  ])
  return {
    lancamentos: lancamentos.totalItems,
    ordensServico: ordensServico.totalItems,
    propostas: propostas.totalItems,
  }
}

export async function concludeProject(projectId: string): Promise<ProjectModel> {
  const updated = await pb.collection('projects').update(projectId, { status: 'concluido' })
  return updated as unknown as ProjectModel
}

export async function reactivateProject(projectId: string): Promise<ProjectModel> {
  const updated = await pb.collection('projects').update(projectId, { status: 'em_andamento' })
  return updated as unknown as ProjectModel
}

export interface ProjectSummary {
  projeto: ProjectModel
  orcamentoPrevisto: number
  orcamentoMateriaisPrevisto: number
  orcamentoMoPrevisto: number
  prazoDiasPrevisto: number
  valorContratado: number
  custoTotalApontado: number
  custoMateriais: number
  custoMaoDeObra: number
  custoOutros: number
  saldoOrcamento: number
  percentualConsumoOrcamento: number
  resultadoProjetado: number // valorContratado - custoTotalApontado
  margemLucroPercentual: number // (resultadoProjetado / valorContratado) * 100 se valorContratado > 0
  statusConsumo: 'normal' | 'atencao' | 'estourado' // < 80%: normal, 80-100%: atencao, > 100%: estourado
  totalLancamentos: number
}

// Taxa diária da equipe padrão: Técnico (R$ 4.000) + Auxiliar (R$ 2.200) = R$ 6.200 / 30 dias = R$ 206,67/dia
export const DAILY_STANDARD_CREW_RATE = 206.67

/**
 * Padrões de mercado para encargos sociais e trabalhistas no setor de engenharia / segurança:
 * - CLT padrão (FGTS, INSS patronal, 13º, férias + 1/3, aviso prévio, rescisão): ~68%
 * - Contratado / PJ / Terceirizado: 0% encargos diretos
 */
export const DEFAULT_ENCARGOS_PERCENTUAL = 68.0

/**
 * Padrão para consumo e combustível quando não houver dados de frota suficientes:
 * - Consumo médio: 10 km/l
 * - Preço médio do combustível: R$ 5,89/l
 */
export const DEFAULT_CONSUMO_KM_L = 10.0
export const DEFAULT_PRECO_COMBUSTIVEL_LITRO = 5.89

/**
 * Auxiliar para converter entradas numéricas flexíveis em formato brasileiro
 * (aceita vírgula ou ponto, ex: "2,5" ou "2.5" -> 2.5)
 */
export function parseDecimalInput(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return isNaN(value) ? 0 : value
  const cleaned = String(value).trim().replace(/\s/g, '').replace(',', '.')
  const parsed = parseFloat(cleaned)
  return isNaN(parsed) ? 0 : parsed
}

/**
 * Calcula a distância em km de ida e volta entre a residência do funcionário e o cliente
 */
export function calculateCrewMemberRoundTripDistance(
  employee: EmployeeModel | null | undefined,
  customer: CustomerModel | null | undefined,
): { distanciaIdaKm: number; distanciaIdaVoltaKm: number; hasCoordinates: boolean } {
  if (
    !employee ||
    !customer ||
    typeof employee.latitude !== 'number' ||
    typeof employee.longitude !== 'number' ||
    typeof customer.latitude !== 'number' ||
    typeof customer.longitude !== 'number' ||
    !employee.latitude ||
    !customer.latitude
  ) {
    return { distanciaIdaKm: 0, distanciaIdaVoltaKm: 0, hasCoordinates: false }
  }

  const distMeters = calculateHaversineDistance(
    employee.latitude,
    employee.longitude,
    customer.latitude,
    customer.longitude,
  )

  if (distMeters === Infinity || isNaN(distMeters)) {
    return { distanciaIdaKm: 0, distanciaIdaVoltaKm: 0, hasCoordinates: false }
  }

  // Fator de rota urbana real: ~1.25x da linha reta de Haversine
  const distanciaRealMeters = distMeters * 1.25
  const distanciaIdaKm = Math.round((distanciaRealMeters / 1000) * 10) / 10
  const distanciaIdaVoltaKm = Math.round(distanciaIdaKm * 2 * 10) / 10

  return { distanciaIdaKm, distanciaIdaVoltaKm, hasCoordinates: true }
}

/**
 * Fórmula de apuração do custo da obra por colaborador:
 * Custo do colaborador = (salário + custo médio de encargos + a média de gasto com combustível da casa do colaborador até o cliente) × dias indicados.
 */
export function calculateCrewMemberCost(params: {
  salarioMensal: number
  dias: number
  tipoContrato?: string
  percentualEncargos?: number
  distanciaKmIdaVolta?: number
  consumoKmL?: number
  precoLitroCombustivel?: number
  custoCombustivelDiarioFixo?: number // sobrescrita manual se informada
}): {
  salarioDiario: number
  encargosDiarios: number
  combustivelDiario: number
  custoDiarioTotal: number
  custoTotalColaborador: number
} {
  const {
    salarioMensal,
    dias,
    tipoContrato = 'CLT',
    percentualEncargos = DEFAULT_ENCARGOS_PERCENTUAL,
    distanciaKmIdaVolta = 0,
    consumoKmL = DEFAULT_CONSUMO_KM_L,
    precoLitroCombustivel = DEFAULT_PRECO_COMBUSTIVEL_LITRO,
    custoCombustivelDiarioFixo,
  } = params

  // 1. Salário diário: CLT base 30 dias (ou 22 dias úteis, convenção contábil padrão 30 dias corridos)
  const isContratado = tipoContrato === 'Contratado' || tipoContrato === 'PJ'
  const salarioDiario = salarioMensal > 0 ? salarioMensal / 30 : 0

  // 2. Encargos médios diários:
  // Se for CLT aplica percentual informado (default 68%); se for Contratado/PJ encargos = 0
  const encPerc = isContratado ? 0 : percentualEncargos
  const encargosDiarios = (salarioDiario * encPerc) / 100

  // 3. Combustível diário ida e volta:
  // (distância ida e volta ÷ km/l) × preço do litro
  let combustivelDiario = 0
  if (custoCombustivelDiarioFixo !== undefined && custoCombustivelDiarioFixo >= 0) {
    combustivelDiario = custoCombustivelDiarioFixo
  } else if (distanciaKmIdaVolta > 0 && consumoKmL > 0 && precoLitroCombustivel > 0) {
    const litrosNecessarios = distanciaKmIdaVolta / consumoKmL
    combustivelDiario = litrosNecessarios * precoLitroCombustivel
  }

  // 4. Custo diário total do colaborador
  const custoDiarioTotal = salarioDiario + encargosDiarios + combustivelDiario

  // 5. Custo multiplicado pelos dias de atividade (aceita decimais)
  const custoTotalColaborador = custoDiarioTotal * Math.max(0, dias)

  const round2 = (num: number) => Math.round(num * 100) / 100

  return {
    salarioDiario: round2(salarioDiario),
    encargosDiarios: round2(encargosDiarios),
    combustivelDiario: round2(combustivelDiario),
    custoDiarioTotal: round2(custoDiarioTotal),
    custoTotalColaborador: round2(custoTotalColaborador),
  }
}

/**
 * Obtém médias de combustível e consumo da frota cadastrada no sistema
 */
export async function getFleetAverageFuelStats(): Promise<{
  consumoMedioKmL: number
  precoMedioLitro: number
}> {
  try {
    const statsMap = await calculateVehiclesConsumption()
    let totalLitros = 0
    let totalValor = 0
    let countKmL = 0
    let sumKmL = 0

    statsMap.forEach((v) => {
      if (v.mediaKmL && v.mediaKmL > 0) {
        sumKmL += v.mediaKmL
        countKmL++
      }
      totalLitros += v.totalLitros || 0
      totalValor += v.custoTotalCombustivel || 0
    })

    const consumoMedioKmL =
      countKmL > 0 ? Math.round((sumKmL / countKmL) * 10) / 10 : DEFAULT_CONSUMO_KM_L
    const precoMedioLitro =
      totalLitros > 0
        ? Math.round((totalValor / totalLitros) * 100) / 100
        : DEFAULT_PRECO_COMBUSTIVEL_LITRO

    return {
      consumoMedioKmL: consumoMedioKmL > 0 ? consumoMedioKmL : DEFAULT_CONSUMO_KM_L,
      precoMedioLitro: precoMedioLitro > 0 ? precoMedioLitro : DEFAULT_PRECO_COMBUSTIVEL_LITRO,
    }
  } catch (err) {
    console.warn('Erro ao obter médias de consumo da frota:', err)
    return {
      consumoMedioKmL: DEFAULT_CONSUMO_KM_L,
      precoMedioLitro: DEFAULT_PRECO_COMBUSTIVEL_LITRO,
    }
  }
}

export interface AllocatedItemSummary {
  notaId: string
  itemCodigo: string
  itemDescricao: string
  quantidadeTotalNota: number
  valorTotalNota: number
  quantidadeAlocada: number
  valorAlocado: number
  quantidadeRestante: number
  valorRestante: number
  percentualAlocado: number
}

// ---------------------------------------------------------------------------
// PROJETOS (CRUD & LISTAGEM)
// ---------------------------------------------------------------------------

export async function listProjects(filters?: {
  status?: string
  clienteId?: string
  search?: string
}): Promise<ProjectModel[]> {
  try {
    const filterParts: string[] = []
    if (filters?.status && filters.status !== 'todos') {
      filterParts.push(`status = "${filters.status}"`)
    }
    if (filters?.clienteId) {
      filterParts.push(`cliente = "${filters.clienteId}"`)
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim()
      filterParts.push(`(nome ~ "${q}" || codigo ~ "${q}" || descricao ~ "${q}")`)
    }

    return await pb.collection('projects').getFullList<ProjectModel>({
      filter: filterParts.length > 0 ? filterParts.join(' && ') : undefined,
      sort: 'nome',
      expand: 'cliente,proposta,ordem_servico,responsavel',
    })
  } catch (err) {
    console.error('Erro ao listar projetos:', err)
    throw err
  }
}

export async function getProjectById(id: string): Promise<ProjectModel> {
  return await pb.collection('projects').getOne<ProjectModel>(id, {
    expand: 'cliente,proposta,ordem_servico,responsavel',
  })
}

export async function createProject(
  data: Partial<ProjectModel>,
  userId?: string,
): Promise<ProjectModel> {
  const codigo = data.codigo?.trim() || (await getNextSequence('projects', 'PRJ'))
  // Relações vazias devem ir como null — string "" gera 400 "Failed to create record".
  const payload: Record<string, any> = {
    nome: data.nome?.trim() || 'Novo Projeto / Obra',
    codigo,
    descricao: data.descricao?.trim() || '',
    cliente: sanitizeRelation(data.cliente),
    endereco_execucao: sanitizeRelation(data.endereco_execucao),
    status: data.status || 'planejamento',
    origem: data.origem || 'Manual',
    data_inicio_prevista: sanitizeDate(data.data_inicio_prevista),
    data_fim_prevista: sanitizeDate(data.data_fim_prevista),
    data_inicio_real: sanitizeDate(data.data_inicio_real),
    data_fim_real: sanitizeDate(data.data_fim_real),
    orcamento_previsto: Number(data.orcamento_previsto) || 0,
    orcamento_materiais_previsto:
      data.orcamento_materiais_previsto !== undefined
        ? Number(data.orcamento_materiais_previsto)
        : undefined,
    orcamento_mo_previsto:
      data.orcamento_mo_previsto !== undefined ? Number(data.orcamento_mo_previsto) : undefined,
    prazo_dias_previsto:
      data.prazo_dias_previsto !== undefined ? Number(data.prazo_dias_previsto) : undefined,
    valor_contratado: Number(data.valor_contratado) || 0,
    proposta: sanitizeRelation(data.proposta),
    ordem_servico: sanitizeRelation(data.ordem_servico),
    responsavel: sanitizeRelation(data.responsavel || userId),
    observacoes: data.observacoes?.trim() || '',
  }
  return await pb.collection('projects').create<ProjectModel>(payload)
}

export async function updateProject(
  id: string,
  data: Partial<ProjectModel>,
): Promise<ProjectModel> {
  const payload: Record<string, any> = { ...data }
  if (payload.orcamento_previsto !== undefined) {
    payload.orcamento_previsto = Number(payload.orcamento_previsto) || 0
  }
  if (payload.valor_contratado !== undefined) {
    payload.valor_contratado = Number(payload.valor_contratado) || 0
  }
  // Mesma sanitização do create: relações vazias viram null, datas parciais normalizadas.
  payload.cliente = sanitizeRelation(payload.cliente)
  payload.endereco_execucao = sanitizeRelation(payload.endereco_execucao)
  payload.proposta = sanitizeRelation(payload.proposta)
  payload.ordem_servico = sanitizeRelation(payload.ordem_servico)
  payload.responsavel = sanitizeRelation(payload.responsavel)
  payload.data_inicio_prevista = sanitizeDate(payload.data_inicio_prevista)
  payload.data_fim_prevista = sanitizeDate(payload.data_fim_prevista)
  payload.data_inicio_real = sanitizeDate(payload.data_inicio_real)
  payload.data_fim_real = sanitizeDate(payload.data_fim_real)
  return await pb.collection('projects').update<ProjectModel>(id, payload)
}

export async function deleteProject(id: string): Promise<boolean> {
  return await pb.collection('projects').delete(id)
}

/**
 * Conclui o projeto: status = 'concluido' (modo somente leitura — protegido
 * server-side pelo hook projects_protection.pb.js até um gestor reativar).
 */
export async function concluirProjeto(id: string): Promise<ProjectModel> {
  return await pb.collection('projects').update<ProjectModel>(id, { status: 'concluido' })
}

/**
 * Reativa o projeto: status volta a 'em_andamento'. O hook server-side recusa
 * a operação para quem não é Admin/Gestor (user_roles), mesmo chamando a API direto.
 */
export async function reativarProjeto(id: string): Promise<ProjectModel> {
  return await pb.collection('projects').update<ProjectModel>(id, { status: 'em_andamento' })
}

// ---------------------------------------------------------------------------
// APONTAMENTOS DE CUSTOS (LANCAMENTOS)
// ---------------------------------------------------------------------------

export async function listProjectCostEntries(projectId: string): Promise<ProjectCostEntryModel[]> {
  try {
    // Custos do projeto = alocações ATIVAS de notas recebidas (anti-dupla-contagem:
    // a nota de entrada já gerou despesa no Financeiro — aqui é só atribuição de custo)
    return await pb.collection('project_cost_entries').getFullList<ProjectCostEntryModel>({
      filter: `projeto = "${projectId}" && (status = "" || status != "anulado")`,
      sort: '-data,-created',
      expand: 'nota_fiscal,funcionario,registrado_por',
    })
  } catch (err) {
    console.error('Erro ao listar lançamentos de custos do projeto:', err)
    return []
  }
}

export async function createCostEntry(
  data: Partial<ProjectCostEntryModel>,
  userId?: string,
): Promise<ProjectCostEntryModel> {
  const payload: Record<string, any> = {
    projeto: sanitizeRelation(data.projeto),
    tipo: data.tipo,
    descricao: sanitizeText(data.descricao) || 'Lançamento de custo',
    data: sanitizeDate(data.data) || `${new Date().toISOString().slice(0, 10)} 00:00:00.000Z`,
    valor: Number(data.valor) || 0,
    categoria: sanitizeText(data.categoria) || 'Geral',
    registrado_por: sanitizeRelation(userId || data.registrado_por),
    observacoes: sanitizeText(data.observacoes),
    status: data.status || 'ativo',
    consumo_direto: data.consumo_direto === true,

    // Material NF
    nota_fiscal: sanitizeRelation(data.nota_fiscal),
    item_nf_codigo: sanitizeText(data.item_nf_codigo),
    item_nf_descricao: sanitizeText(data.item_nf_descricao),
    quantidade_alocada:
      data.quantidade_alocada !== undefined && data.quantidade_alocada !== null
        ? Number(data.quantidade_alocada)
        : null,
    unidade_medida: sanitizeText(data.unidade_medida),
    valor_unitario:
      data.valor_unitario !== undefined && data.valor_unitario !== null
        ? Number(data.valor_unitario)
        : null,

    // Mão de Obra
    funcionario: sanitizeRelation(data.funcionario),
    unidade_tempo:
      data.unidade_tempo === 'horas' || data.unidade_tempo === 'dias' ? data.unidade_tempo : null,
    quantidade_tempo:
      data.quantidade_tempo !== undefined && data.quantidade_tempo !== null
        ? Number(data.quantidade_tempo)
        : null,
    valor_taxa_tempo:
      data.valor_taxa_tempo !== undefined && data.valor_taxa_tempo !== null
        ? Number(data.valor_taxa_tempo)
        : null,

    // Mão de Obra Multi-colaborador & Composição da Fórmula
    equipe_json: Array.isArray(data.equipe_json) ? data.equipe_json : null,
    taxa_encargos_percentual:
      data.taxa_encargos_percentual !== undefined && data.taxa_encargos_percentual !== null
        ? Number(data.taxa_encargos_percentual)
        : null,
    custo_combustivel_total:
      data.custo_combustivel_total !== undefined && data.custo_combustivel_total !== null
        ? Number(data.custo_combustivel_total)
        : null,
    distancia_km_total:
      data.distancia_km_total !== undefined && data.distancia_km_total !== null
        ? Number(data.distancia_km_total)
        : null,
  }
  return await pb.collection('project_cost_entries').create<ProjectCostEntryModel>(payload)
}

export async function updateCostEntry(
  id: string,
  data: Partial<ProjectCostEntryModel>,
): Promise<ProjectCostEntryModel> {
  const payload: Record<string, any> = { ...data }
  if (payload.valor !== undefined) {
    payload.valor = Number(payload.valor) || 0
  }
  if (payload.quantidade_tempo !== undefined && payload.quantidade_tempo !== null) {
    payload.quantidade_tempo = Number(payload.quantidade_tempo)
  }
  if (payload.valor_taxa_tempo !== undefined && payload.valor_taxa_tempo !== null) {
    payload.valor_taxa_tempo = Number(payload.valor_taxa_tempo)
  }
  if (payload.taxa_encargos_percentual !== undefined && payload.taxa_encargos_percentual !== null) {
    payload.taxa_encargos_percentual = Number(payload.taxa_encargos_percentual)
  }
  if (payload.custo_combustivel_total !== undefined && payload.custo_combustivel_total !== null) {
    payload.custo_combustivel_total = Number(payload.custo_combustivel_total)
  }
  if (payload.distancia_km_total !== undefined && payload.distancia_km_total !== null) {
    payload.distancia_km_total = Number(payload.distancia_km_total)
  }
  if (data.equipe_json !== undefined) {
    payload.equipe_json = Array.isArray(data.equipe_json) ? data.equipe_json : null
  }
  return await pb.collection('project_cost_entries').update<ProjectCostEntryModel>(id, payload)
}

export async function deleteCostEntry(id: string): Promise<boolean> {
  return await pb.collection('project_cost_entries').delete(id)
}

// ---------------------------------------------------------------------------
// RASTREABILIDADE DE ITENS DE NOTAS FISCAIS (ALOCAÇÕES TOTAIS / PARCIAIS)
// ---------------------------------------------------------------------------

/**
 * Consulta todas as alocações ativas já feitas para uma nota fiscal específica,
 * permitindo saber quanto de cada item já foi alocado em quaisquer projetos.
 */
export async function getInvoiceAllocations(invoiceId: string): Promise<ProjectCostEntryModel[]> {
  try {
    // Apenas alocações ATIVAS — anuladas (nota cancelada) não contam (PocketBase
    // "!=" não casa select vazio: linhas antigas sem status entram pelo (status = "" || status != "anulado"))
    return await pb.collection('project_cost_entries').getFullList<ProjectCostEntryModel>({
      filter: `nota_fiscal = "${invoiceId}" && (status = "" || status != "anulado")`,
      sort: '-data',
      expand: 'projeto',
    })
  } catch (err) {
    console.error('Erro ao consultar alocações da nota fiscal:', err)
    return []
  }
}

/**
 * Calcula o saldo alocado (apenas alocações ativas) vs restante de um item da nota.
 */
export function calculateItemAllocationStatus(params: {
  invoiceId: string
  itemCodigo: string
  itemDescricao: string
  quantidadeTotal: number
  subtotal: number
  allInvoiceAllocations: ProjectCostEntryModel[]
  currentEntryId?: string // Ignorar lançamento atual em caso de edição
}): AllocatedItemSummary {
  const {
    invoiceId,
    itemCodigo,
    itemDescricao,
    quantidadeTotal,
    subtotal,
    allInvoiceAllocations,
    currentEntryId,
  } = params

  const matchingEntries = allInvoiceAllocations.filter(
    (e) =>
      e.nota_fiscal === invoiceId &&
      (e.item_nf_codigo === itemCodigo || e.item_nf_descricao === itemDescricao) &&
      (!currentEntryId || e.id !== currentEntryId),
  )

  const quantidadeAlocada = matchingEntries.reduce(
    (acc, curr) => acc + (Number(curr.quantidade_alocada) || 0),
    0,
  )
  const valorAlocado = matchingEntries.reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0)

  const quantidadeRestante = Math.max(0, quantidadeTotal - quantidadeAlocada)
  const valorRestante = Math.max(0, subtotal - valorAlocado)
  const percentualAlocado =
    quantidadeTotal > 0
      ? Math.min(100, (quantidadeAlocada / quantidadeTotal) * 100)
      : subtotal > 0
        ? Math.min(100, (valorAlocado / subtotal) * 100)
        : 0

  return {
    notaId: invoiceId,
    itemCodigo,
    itemDescricao,
    quantidadeTotalNota: quantidadeTotal,
    valorTotalNota: subtotal,
    quantidadeAlocada,
    valorAlocado,
    quantidadeRestante,
    valorRestante,
    percentualAlocado,
  }
}

// ---------------------------------------------------------------------------
// CÁLCULO DE RESUMO FINANCEIRO E EXPECTATIVA DO PROJETO
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// GERAÇÃO AUTOMÁTICA DE PROJETO A PARTIR DE PROPOSTA ACEITA
// ---------------------------------------------------------------------------

export interface EstimateCostResult {
  custoMateriaisPrevisto: number
  custoMoPrevisto: number
  prazoDias: number
  custoTotalEstimado: number
  totalItensAvaliados: number
}

/**
 * Calcula a estimativa de custo de uma proposta:
 * (a) Custos previstos dos itens orçados (produtos.custo_unitario fallback ultimo_preco_pago, senão 0)
 * (b) Custo de equipe padrão: R$ 206,67/dia × prazo_execucao em dias
 */
export async function calculateEstimatedCostForProposal(
  proposal: ProposalModel,
): Promise<EstimateCostResult> {
  let custoMateriaisPrevisto = 0
  let totalItensAvaliados = 0

  // (a) Buscar itens do orçamento de origem
  const orcamentoId = proposal.orcamento_origem
  if (orcamentoId) {
    try {
      const quoteItems = await pb.collection('quote_items').getFullList<any>({
        filter: `orcamento = "${orcamentoId}"`,
      })

      // Coletar produtos vinculados para buscar custos unitários
      const productIds = Array.from(
        new Set(quoteItems.map((qi) => qi.produto).filter(Boolean)),
      ) as string[]

      const productCostMap = new Map<string, number>()
      if (productIds.length > 0) {
        // Buscar em lotes caso haja muitos produtos
        const filterStr = productIds.map((pid) => `id = "${pid}"`).join(' || ')
        const productsList = await pb.collection('products').getFullList<any>({
          filter: filterStr,
        })
        productsList.forEach((prod) => {
          const cost = Number(prod.custo_unitario) || Number(prod.ultimo_preco_pago) || 0
          productCostMap.set(prod.id, cost)
        })
      }

      for (const item of quoteItems) {
        totalItensAvaliados++
        const qtd = Number(item.quantidade) || 0
        let unitCost = 0
        if (item.produto && productCostMap.has(item.produto)) {
          unitCost = productCostMap.get(item.produto) || 0
        }
        custoMateriaisPrevisto += qtd * unitCost
      }
    } catch (err) {
      console.warn('Erro ao consultar itens do orçamento para custo previsto:', err)
    }
  }

  // (b) Prazo e equipe padrão
  // Equipe padrão = R$ 206,67 / dia
  const prazoRaw = String(proposal.prazo_execucao || '').trim()
  let prazoDias = 0
  const matchDigits = prazoRaw.match(/\d+/)
  if (matchDigits) {
    prazoDias = Math.max(1, parseInt(matchDigits[0], 10))
  } else {
    // Se não especificado ou vazio, assumir mínimo 1 dia para projetos aceitos
    prazoDias = 1
  }

  const custoMoPrevisto = Math.round(prazoDias * DAILY_STANDARD_CREW_RATE * 100) / 100
  custoMateriaisPrevisto = Math.round(custoMateriaisPrevisto * 100) / 100
  const custoTotalEstimado = Math.round((custoMateriaisPrevisto + custoMoPrevisto) * 100) / 100

  return {
    custoMateriaisPrevisto,
    custoMoPrevisto,
    prazoDias,
    custoTotalEstimado,
    totalItensAvaliados,
  }
}

export interface GenerateProjectForProposalResult {
  generated: boolean
  alreadyExisted: boolean
  project?: ProjectModel
  message: string
}

/**
 * Cria ou recupera o projeto para uma proposta aceita (idempotente: não duplica se já existir).
 */
export async function generateProjectForAcceptedProposal(
  proposal: ProposalModel,
  userId?: string,
): Promise<GenerateProjectForProposalResult> {
  try {
    // 1. Checagem de idempotência: verificar se já existe projeto atrelado a esta proposta
    const existing = await pb.collection('projects').getFullList<ProjectModel>({
      filter: `proposta = "${proposal.id}"`,
      limit: 1,
    })

    if (existing && existing.length > 0) {
      return {
        generated: false,
        alreadyExisted: true,
        project: existing[0],
        message: `Projeto "${existing[0].nome}" (${existing[0].codigo || 'PRJ'}) já existe para a proposta.`,
      }
    }

    // 2. Calcular custos estimados: Σ (total do item ÷ markup vigente da
    //    precificação) — SNAPSHOT no momento do vínculo, produtos × serviços.
    //    Fallback: estimativa pré-existente (custo unitário + equipe padrão)
    //    quando a proposta não tem orçamento de origem com itens utilizáveis.
    const baseEstimate = await calculateEstimatedCostForProposal(proposal)
    let orcamentoPrevisto = baseEstimate.custoTotalEstimado
    let orcamentoMateriais = baseEstimate.custoMateriaisPrevisto
    let orcamentoMo = baseEstimate.custoMoPrevisto
    try {
      const custoMarkup = await calcularCustoEstimadoDeProposta(proposal.id)
      if (custoMarkup && (custoMarkup.custoTotal > 0 || custoMarkup.itensAvaliados > 0)) {
        orcamentoPrevisto = custoMarkup.custoTotal
        orcamentoMateriais = custoMarkup.custoProdutos
        orcamentoMo = custoMarkup.custoServicos
      }
    } catch (err) {
      console.warn('Custo estimado por markup indisponível; usando estimativa padrão:', err)
    }
    const estimate = { ...baseEstimate }

    // 3. Datas previstas
    const today = new Date().toISOString().slice(0, 10)
    const baseDate = proposal.data ? proposal.data.slice(0, 10) : today
    const dataInicioPrevista = today
    const fimDate = new Date(today)
    fimDate.setDate(fimDate.getDate() + estimate.prazoDias)
    const dataFimPrevista = fimDate.toISOString().slice(0, 10)

    // 4. Nome do projeto: "Projeto - [Número da Proposta] - [Descrição ou Cliente]"
    const numProp = proposal.numero || 'Proposta'
    const descProp = proposal.descricao ? ` - ${proposal.descricao}` : ''
    const nomeProjeto = `Projeto ${numProp}${descProp}`.slice(0, 150)

    // 5. Criar registro no projects
    const createdProject = await createProject(
      {
        nome: nomeProjeto,
        descricao: `Projeto gerado automaticamente a partir da aprovação da Proposta ${numProp}. Prazo estimado: ${estimate.prazoDias} dias.`,
        cliente: proposal.cliente || undefined,
        status: 'em_andamento',
        origem: 'Proposta',
        proposta: proposal.id,
        valor_contratado: Number(proposal.valor) || 0,
        orcamento_previsto: orcamentoPrevisto,
        orcamento_materiais_previsto: orcamentoMateriais,
        orcamento_mo_previsto: orcamentoMo,
        prazo_dias_previsto: estimate.prazoDias,
        data_inicio_prevista: dataInicioPrevista,
        data_fim_prevista: dataFimPrevista,
        responsavel: proposal.vendedor || userId || undefined,
        observacoes: `Custo previsto: ${formatCurrency(orcamentoPrevisto)} (Materiais: ${formatCurrency(orcamentoMateriais)} + Equipe padrão: ${formatCurrency(orcamentoMo)} por ${estimate.prazoDias} dias).`,
      },
      userId,
    )

    return {
      generated: true,
      alreadyExisted: false,
      project: createdProject,
      message: `Projeto ${createdProject.codigo || ''} gerado automaticamente com orçamento previsto de ${formatCurrency(orcamentoPrevisto)}.`,
    }
  } catch (err: any) {
    console.error('Erro ao gerar projeto automático para proposta:', err)
    throw err
  }
}

// ---------------------------------------------------------------------------
// APONTAMENTO REAL DE MÃO DE OBRA VIA CONCLUSÃO DE OS
// ---------------------------------------------------------------------------

export interface RegisterLaborCostFromSoResult {
  recorded: boolean
  alreadyRecorded: boolean
  costEntry?: ProjectCostEntryModel
  valor: number
  dias: number
  message: string
}

/**
 * Ao concluir uma OS (status "Concluída") que tenha data_inicio_real e data_fim_real marcadas:
 * grava apontamento de mão de obra real em project_cost_entries para os projetos vinculados à OS ou à proposta da OS.
 * Custo real = dias corridos (fim - início, mínimo 1) × R$ 206,67.
 * Idempotente: não lança duas vezes para a mesma OS.
 */
export async function registerLaborCostFromCompletedServiceOrder(
  serviceOrder: {
    id: string
    numero?: string
    status?: string
    data_inicio_real?: string
    data_fim_real?: string
    proposta_origem?: string
    responsavel?: string
    custo_atendimento?: number
  },
  userId?: string,
): Promise<RegisterLaborCostFromSoResult> {
  const soId = serviceOrder.id
  const soNumero = serviceOrder.numero || soId

  // Validar se status é Concluída
  if (serviceOrder.status !== 'Concluida') {
    return {
      recorded: false,
      alreadyRecorded: false,
      valor: 0,
      dias: 0,
      message: `OS ${soNumero} não está com status Concluída.`,
    }
  }

  // Validar datas reais
  const dataInicioStr = (serviceOrder.data_inicio_real || '').slice(0, 10)
  const dataFimStr = (serviceOrder.data_fim_real || '').slice(0, 10)
  if (!dataInicioStr || !dataFimStr) {
    return {
      recorded: false,
      alreadyRecorded: false,
      valor: 0,
      dias: 0,
      message: `OS ${soNumero} não possui data de início real e data de fim real preenchidas.`,
    }
  }

  // Verificar se o responsável é funcionário Contratado (empreitada/terceirizado)
  let funcRecord: any = null
  let isContratado = false
  if (serviceOrder.responsavel) {
    try {
      const empList = await pb.collection('employees').getFullList<any>({
        filter: `user = "${serviceOrder.responsavel}" || id = "${serviceOrder.responsavel}"`,
        limit: 1,
        requestKey: null,
      })
      if (empList.length > 0) {
        funcRecord = empList[0]
        isContratado = funcRecord.tipo_contrato === 'Contratado'
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // 1. Localizar projetos vinculados à OS:
  // (a) Diretamente pelo campo ordem_servico da collection projects
  // (b) Ou pela proposta da OS (campo proposta_origem da OS = projeto.proposta)
  let targetProjects: ProjectModel[] = []
  try {
    if (soId) {
      const directProjects = await pb.collection('projects').getFullList<ProjectModel>({
        filter: `ordem_servico = "${soId}"`,
      })
      targetProjects.push(...directProjects)
    }

    const cleanPropId = sanitizeRelation(serviceOrder.proposta_origem)
    if (cleanPropId) {
      const propProjects = await pb.collection('projects').getFullList<ProjectModel>({
        filter: `proposta = "${cleanPropId}"`,
      })
      for (const p of propProjects) {
        if (!targetProjects.some((tp) => tp.id === p.id)) {
          targetProjects.push(p)
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao buscar projetos vinculados à OS:', err)
  }

  if (targetProjects.length === 0) {
    return {
      recorded: false,
      alreadyRecorded: false,
      valor: 0,
      dias: 0,
      message: `Nenhum projeto vinculado à OS ${soNumero} ou à sua proposta de origem.`,
    }
  }

  // Calcular dias corridos (mínimo 1 dia)
  const dtInicio = new Date(dataInicioStr)
  const dtFim = new Date(dataFimStr)
  const diffTime = dtFim.getTime() - dtInicio.getTime()
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24))
  const diasCorridos = Math.max(1, diffDays >= 0 ? diffDays + 1 : 1) // inclusivo ou fim - início, mínimo 1

  // Definição do custo real:
  // Se técnico for Contratado (empreitada): NÃO gera diária CLT (R$ 206,67/dia).
  // Lança exclusivamente o custo_atendimento informado.
  let valorFinalMo = 0
  let descricaoLancamento = ''
  let obsLancamento = ''

  if (isContratado) {
    const custoAtendimento = Number(serviceOrder.custo_atendimento) || 0
    valorFinalMo = Math.round(custoAtendimento * 100) / 100
    descricaoLancamento = `Mão de Obra OS ${soNumero} — Atendimento Contratado/Empreitada (${funcRecord?.nome || 'Técnico Terceirizado'})`
    obsLancamento = `Origem automática: Conclusão da OS ${soNumero} (ID: ${soId}). Período: ${dataInicioStr} a ${dataFimStr}. Colaborador Contratado/Empreitada (sem diária CLT padrão). Custo fixo do atendimento acordado: ${formatCurrency(valorFinalMo)}.`
  } else {
    valorFinalMo = Math.round(diasCorridos * DAILY_STANDARD_CREW_RATE * 100) / 100
    descricaoLancamento = `Mão de Obra OS ${soNumero} (${diasCorridos} dia(s) corridos — Equipe padrão)`
    obsLancamento = `Origem automática: Conclusão da OS ${soNumero} (ID: ${soId}). Período: ${dataInicioStr} a ${dataFimStr}. Taxa equipe padrão CLT (R$ 206,67/dia).`
  }

  let lastEntry: ProjectCostEntryModel | undefined
  let anyRecorded = false

  // Para cada projeto vinculado, checar idempotência e gravar
  for (const proj of targetProjects) {
    try {
      // Checar se já existe apontamento de mão de obra para esta OS neste projeto
      // Identificado pela menção [OS #...] ou [OS: <id>] na descrição ou observações
      const existingEntries = await pb
        .collection('project_cost_entries')
        .getFullList<ProjectCostEntryModel>({
          filter: `projeto = "${proj.id}" && tipo = "mao_de_obra" && (descricao ~ "OS ${soNumero}" || observacoes ~ "${soId}")`,
        })

      if (existingEntries.length > 0) {
        lastEntry = existingEntries[0]
        continue
      }

      const costEntry = await createCostEntry(
        {
          projeto: proj.id,
          tipo: 'mao_de_obra',
          descricao: descricaoLancamento,
          data: dataFimStr,
          valor: valorFinalMo,
          categoria: isContratado ? 'Mão de Obra Terceirizada' : 'Mão de Obra',
          unidade_tempo: 'dias',
          quantidade_tempo: isContratado ? 1 : diasCorridos,
          valor_taxa_tempo: isContratado ? valorFinalMo : DAILY_STANDARD_CREW_RATE,
          funcionario: funcRecord?.id,
          observacoes: obsLancamento,
        },
        userId,
      )

      lastEntry = costEntry
      anyRecorded = true
    } catch (entryErr) {
      console.error(`Erro ao gravar custo de MO para projeto ${proj.id}:`, entryErr)
    }
  }

  if (anyRecorded) {
    const detailMsg = isContratado
      ? `Custo de atendimento contratado de ${formatCurrency(valorFinalMo)} apontado no projeto via OS ${soNumero}.`
      : `Custo de mão de obra de ${formatCurrency(valorFinalMo)} (${diasCorridos} dia(s)) apontado no projeto via OS ${soNumero}.`

    return {
      recorded: true,
      alreadyRecorded: false,
      costEntry: lastEntry,
      valor: valorFinalMo,
      dias: isContratado ? 1 : diasCorridos,
      message: detailMsg,
    }
  }

  return {
    recorded: false,
    alreadyRecorded: true,
    costEntry: lastEntry,
    valor: valorFinalMo,
    dias: isContratado ? 1 : diasCorridos,
    message: `Apontamento de mão de obra da OS ${soNumero} já registrado anteriormente.`,
  }
}

export function calculateProjectSummary(
  project: ProjectModel,
  entries: ProjectCostEntryModel[],
): ProjectSummary {
  let custoMateriais = 0
  let custoMaoDeObra = 0
  let custoOutros = 0

  entries.forEach((e) => {
    const val = Number(e.valor) || 0
    if (e.tipo === 'material_nf') {
      custoMateriais += val
    } else if (e.tipo === 'mao_de_obra') {
      custoMaoDeObra += val
    } else {
      custoOutros += val
    }
  })

  const custoTotalApontado = custoMateriais + custoMaoDeObra + custoOutros
  const orcamentoPrevisto = Number(project.orcamento_previsto) || 0
  const orcamentoMateriaisPrevisto = Number(project.orcamento_materiais_previsto) || 0
  const orcamentoMoPrevisto = Number(project.orcamento_mo_previsto) || 0
  const prazoDiasPrevisto = Number(project.prazo_dias_previsto) || 0
  const valorContratado = Number(project.valor_contratado) || 0
  const saldoOrcamento = orcamentoPrevisto - custoTotalApontado

  const percentualConsumoOrcamento =
    orcamentoPrevisto > 0 ? (custoTotalApontado / orcamentoPrevisto) * 100 : 0

  let statusConsumo: 'normal' | 'atencao' | 'estourado' = 'normal'
  if (percentualConsumoOrcamento > 100) {
    statusConsumo = 'estourado'
  } else if (percentualConsumoOrcamento >= 80) {
    statusConsumo = 'atencao'
  }

  const resultadoProjetado = valorContratado - custoTotalApontado
  const margemLucroPercentual =
    valorContratado > 0 ? (resultadoProjetado / valorContratado) * 100 : 0

  return {
    projeto: project,
    orcamentoPrevisto,
    orcamentoMateriaisPrevisto,
    orcamentoMoPrevisto,
    prazoDiasPrevisto,
    valorContratado,
    custoTotalApontado,
    custoMateriais,
    custoMaoDeObra,
    custoOutros,
    saldoOrcamento,
    percentualConsumoOrcamento,
    resultadoProjetado,
    margemLucroPercentual,
    statusConsumo,
    totalLancamentos: entries.length,
  }
}
