import pb from '@/lib/pocketbase/client'
import {
  ProjectModel,
  ProjectCostEntryModel,
  ProjectStatus,
  ProjectCostType,
  InboundInvoiceModel,
  getNextSequence,
} from '@/types/erp'

export interface ProjectSummary {
  projeto: ProjectModel
  orcamentoPrevisto: number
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
      sort: '-created',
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
  const codigo = data.codigo || (await getNextSequence('projects', 'PRJ'))
  const payload: Partial<ProjectModel> = {
    nome: data.nome?.trim() || 'Novo Projeto / Obra',
    codigo,
    descricao: data.descricao?.trim() || '',
    cliente: data.cliente || '',
    status: data.status || 'planejamento',
    data_inicio_prevista: data.data_inicio_prevista || undefined,
    data_fim_prevista: data.data_fim_prevista || undefined,
    data_inicio_real: data.data_inicio_real || undefined,
    data_fim_real: data.data_fim_real || undefined,
    orcamento_previsto: Number(data.orcamento_previsto) || 0,
    valor_contratado: Number(data.valor_contratado) || 0,
    proposta: data.proposta || undefined,
    ordem_servico: data.ordem_servico || undefined,
    responsavel: data.responsavel || userId || undefined,
    observacoes: data.observacoes?.trim() || '',
  }
  return await pb.collection('projects').create<ProjectModel>(payload)
}

export async function updateProject(
  id: string,
  data: Partial<ProjectModel>,
): Promise<ProjectModel> {
  const payload: Partial<ProjectModel> = { ...data }
  if (payload.orcamento_previsto !== undefined) {
    payload.orcamento_previsto = Number(payload.orcamento_previsto) || 0
  }
  if (payload.valor_contratado !== undefined) {
    payload.valor_contratado = Number(payload.valor_contratado) || 0
  }
  return await pb.collection('projects').update<ProjectModel>(id, payload)
}

export async function deleteProject(id: string): Promise<boolean> {
  return await pb.collection('projects').delete(id)
}

// ---------------------------------------------------------------------------
// APONTAMENTOS DE CUSTOS (LANCAMENTOS)
// ---------------------------------------------------------------------------

export async function listProjectCostEntries(projectId: string): Promise<ProjectCostEntryModel[]> {
  try {
    return await pb.collection('project_cost_entries').getFullList<ProjectCostEntryModel>({
      filter: `projeto = "${projectId}"`,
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
  const payload: Partial<ProjectCostEntryModel> = {
    projeto: data.projeto,
    tipo: data.tipo,
    descricao: data.descricao?.trim() || 'Lançamento de custo',
    data: data.data || new Date().toISOString().slice(0, 10),
    valor: Number(data.valor) || 0,
    categoria: data.categoria || 'Geral',
    registrado_por: userId || undefined,
    observacoes: data.observacoes?.trim() || '',

    // Material NF
    nota_fiscal: data.nota_fiscal || undefined,
    item_nf_codigo: data.item_nf_codigo || undefined,
    item_nf_descricao: data.item_nf_descricao || undefined,
    quantidade_alocada:
      data.quantidade_alocada !== undefined ? Number(data.quantidade_alocada) : undefined,
    unidade_medida: data.unidade_medida || undefined,
    valor_unitario: data.valor_unitario !== undefined ? Number(data.valor_unitario) : undefined,

    // Mão de Obra
    funcionario: data.funcionario || undefined,
    unidade_tempo: data.unidade_tempo || undefined,
    quantidade_tempo:
      data.quantidade_tempo !== undefined ? Number(data.quantidade_tempo) : undefined,
    valor_taxa_tempo:
      data.valor_taxa_tempo !== undefined ? Number(data.valor_taxa_tempo) : undefined,
  }
  return await pb.collection('project_cost_entries').create<ProjectCostEntryModel>(payload)
}

export async function updateCostEntry(
  id: string,
  data: Partial<ProjectCostEntryModel>,
): Promise<ProjectCostEntryModel> {
  const payload: Partial<ProjectCostEntryModel> = { ...data }
  if (payload.valor !== undefined) {
    payload.valor = Number(payload.valor) || 0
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
 * Consulta todos os apontamentos já feitos para uma nota fiscal específica,
 * permitindo saber quanto de cada item já foi alocado em quaisquer projetos.
 */
export async function getInvoiceAllocations(invoiceId: string): Promise<ProjectCostEntryModel[]> {
  try {
    return await pb.collection('project_cost_entries').getFullList<ProjectCostEntryModel>({
      filter: `nota_fiscal = "${invoiceId}"`,
      sort: '-data',
      expand: 'projeto',
    })
  } catch (err) {
    console.error('Erro ao consultar alocações da nota fiscal:', err)
    return []
  }
}

/**
 * Calcula o saldo alocado vs restante de um item específico de uma nota fiscal.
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
