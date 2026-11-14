import pb from '@/lib/pocketbase/client'
import {
  PricingSettingsModel,
  PricingComponent,
  LOCACAO_PRAZOS,
  parseLocacaoIndices,
  PriceTableModel,
  CustomerClassification,
  ProductModel,
  EmployeeModel,
  SimplesFaixa,
  SimplesHistoryModel,
  HrProvisionModel,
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

// -------------------------------------------------------------
// BLOCO 1: ESTRUTURA DE EQUIPE E CUSTO DE MÃO DE OBRA
// -------------------------------------------------------------
export type EstruturaExecucaoTipo =
  | '1 técnico'
  | '1 técnico + 1 auxiliar'
  | '2 técnicos'
  | '1 técnico + 2 auxiliares'
  | '2 técnicos + 2 auxiliares'
  | '1 engenheiro'
  | '1 engenheiro + 1 técnico'
  | '1 engenheiro + 2 técnicos + 2 auxiliares'

export const ESTRUTURA_EXECUCAO_OPCOES: EstruturaExecucaoTipo[] = [
  '1 técnico',
  '1 técnico + 1 auxiliar',
  '2 técnicos',
  '1 técnico + 2 auxiliares',
  '2 técnicos + 2 auxiliares',
  '1 engenheiro',
  '1 engenheiro + 1 técnico',
  '1 engenheiro + 2 técnicos + 2 auxiliares',
]

export const ESTRUTURA_COMPOSICAO: Record<
  EstruturaExecucaoTipo,
  { engenheiros: number; tecnicos: number; auxiliares: number }
> = {
  '1 técnico': { engenheiros: 0, tecnicos: 1, auxiliares: 0 },
  '1 técnico + 1 auxiliar': { engenheiros: 0, tecnicos: 1, auxiliares: 1 },
  '2 técnicos': { engenheiros: 0, tecnicos: 2, auxiliares: 0 },
  '1 técnico + 2 auxiliares': { engenheiros: 0, tecnicos: 1, auxiliares: 2 },
  '2 técnicos + 2 auxiliares': { engenheiros: 0, tecnicos: 2, auxiliares: 2 },
  '1 engenheiro': { engenheiros: 1, tecnicos: 0, auxiliares: 0 },
  '1 engenheiro + 1 técnico': { engenheiros: 1, tecnicos: 1, auxiliares: 0 },
  '1 engenheiro + 2 técnicos + 2 auxiliares': { engenheiros: 1, tecnicos: 2, auxiliares: 2 },
}

// Horas mensais padrão CLT: 220 horas (fixo por convenção trabalhista brasileira)
export const HORAS_MENSAIS_PADRAO = 220

export interface LaborRateReference {
  salarioTecnico: number
  salarioAuxiliar: number
  salarioEngenheiro: number
  origemTecnico: 'funcionarios' | 'configuracao'
  origemAuxiliar: 'funcionarios' | 'configuracao'
  origemEngenheiro: 'funcionarios' | 'cargos_rh' | 'configuracao'
  encargosPercentual: number
  custoHoraTecnico: number
  custoHoraAuxiliar: number
  custoHoraEngenheiro: number
}

/**
 * Converte string 'H:MM' ou 'HH:MM' (ex: '1:30') em horas decimais (ex: 1.5).
 */
export function timeStringToDecimalHours(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  const str = String(val).trim()
  if (!str) return 0

  if (str.includes(':')) {
    const parts = str.split(':')
    const h = parseInt(parts[0], 10) || 0
    const m = parseInt(parts[1], 10) || 0
    return Number((h + m / 60).toFixed(4))
  }

  const num = parseFloat(str.replace(',', '.'))
  return isNaN(num) ? 0 : num
}

/**
 * Converte horas decimais (ex: 1.5) para string formatada '1:30'.
 */
export function decimalHoursToTimeString(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || isNaN(hours) || hours <= 0) return '0:00'
  const totalMinutes = Math.round(hours * 60)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

/**
 * Deriva os salários de referência a partir dos funcionários cadastrados ativos:
 * - Salário técnico = MENOR salário entre ativos com cargo de técnico (sênior)
 * - Salário auxiliar = MAIOR salário entre ativos com cargo de auxiliar (auxiliar 2)
 * Se não houver, utiliza os placeholders configuráveis de pricing_settings.
 */
export async function getLaborRateReferences(
  settings?: PricingSettingsModel | null,
): Promise<LaborRateReference> {
  const currentSettings = settings || (await getPricingSettings())
  const fallbackTecnico = Number(currentSettings.salario_ref_tecnico) || 3500
  const fallbackAuxiliar = Number(currentSettings.salario_ref_auxiliar) || 2200
  const fallbackEngenheiro = Number(currentSettings.salario_ref_engenheiro) || 6250
  const encargos = Number(currentSettings.encargos_medios_folha_percentual) || 70

  let menorTecnico: number | null = null
  let maiorAuxiliar: number | null = null
  const salariosCoordenadores: number[] = []

  try {
    const employees = await pb.collection('employees').getFullList<EmployeeModel>({
      filter: 'status = "Ativo"',
    })

    for (const emp of employees) {
      const cargo = (emp.cargo || '').toLowerCase()
      // Suporte tanto a emp.salario_base quanto a emp.salario se existir em modelo legado
      const sal = Number(emp.salario_base) || Number((emp as any).salario) || 0
      if (sal <= 0) continue

      const isCoordenador =
        cargo.includes('coordenador') && (cargo.includes('técnic') || cargo.includes('tecnic'))
      const isTecnico = !isCoordenador && (cargo.includes('técnic') || cargo.includes('tecnic'))
      const isAuxiliar = cargo.includes('auxiliar') || cargo.includes('ajudante')

      if (isCoordenador) {
        salariosCoordenadores.push(sal)
      }

      if (isTecnico) {
        if (menorTecnico === null || sal < menorTecnico) {
          menorTecnico = sal
        }
      }
      if (isAuxiliar) {
        if (maiorAuxiliar === null || sal > maiorAuxiliar) {
          maiorAuxiliar = sal
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao derivar salários de referência dos funcionários:', err)
  }

  // Se não houver coordenadores técnicos ativos no cadastro de employees,
  // consulta a tabela de cargos e salários (rh_job_positions) como segundo critério dinâmico
  let mediaCoordenador: number | null = null
  let origemEngenheiro: 'funcionarios' | 'cargos_rh' | 'configuracao' = 'configuracao'

  if (salariosCoordenadores.length > 0) {
    const soma = salariosCoordenadores.reduce((acc, v) => acc + v, 0)
    mediaCoordenador = Number((soma / salariosCoordenadores.length).toFixed(2))
    origemEngenheiro = 'funcionarios'
  } else {
    try {
      const jobPositions = await pb.collection('rh_job_positions').getList(1, 10, {
        filter: 'titulo ~ "Coordenador" && ativo = true',
      })
      const pos = jobPositions.items.find((p: any) => {
        const tit = (p.titulo || '').toLowerCase()
        return tit.includes('coordenador') && (tit.includes('técnic') || tit.includes('tecnic'))
      })
      if (pos) {
        const salMedio = Number((pos as any).salario_medio) || 0
        if (salMedio > 0) {
          mediaCoordenador = salMedio
          origemEngenheiro = 'cargos_rh'
        }
      }
    } catch (rhErr) {
      console.warn('Erro ao consultar cargo de Coordenador Técnico em rh_job_positions:', rhErr)
    }
  }

  const salarioTecnico = menorTecnico !== null ? menorTecnico : fallbackTecnico
  const salarioAuxiliar = maiorAuxiliar !== null ? maiorAuxiliar : fallbackAuxiliar
  const salarioEngenheiro = mediaCoordenador !== null ? mediaCoordenador : fallbackEngenheiro

  const origemTecnico = menorTecnico !== null ? 'funcionarios' : 'configuracao'
  const origemAuxiliar = maiorAuxiliar !== null ? 'funcionarios' : 'configuracao'

  // Custo/hora = (salário mensal × (1 + encargos%/100)) ÷ 220
  const multiplicadorEncargos = 1 + encargos / 100
  const custoHoraTecnico = Number(
    ((salarioTecnico * multiplicadorEncargos) / HORAS_MENSAIS_PADRAO).toFixed(2),
  )
  const custoHoraAuxiliar = Number(
    ((salarioAuxiliar * multiplicadorEncargos) / HORAS_MENSAIS_PADRAO).toFixed(2),
  )
  const custoHoraEngenheiro = Number(
    ((salarioEngenheiro * multiplicadorEncargos) / HORAS_MENSAIS_PADRAO).toFixed(2),
  )

  return {
    salarioTecnico,
    salarioAuxiliar,
    salarioEngenheiro,
    origemTecnico,
    origemAuxiliar,
    origemEngenheiro,
    encargosPercentual: encargos,
    custoHoraTecnico,
    custoHoraAuxiliar,
    custoHoraEngenheiro,
  }
}

/**
 * Calcula o custo de mão de obra de um serviço com base no tempo e na estrutura da equipe.
 */
export function calculateServiceLaborCost(params: {
  tempoHoras: number
  estrutura: EstruturaExecucaoTipo | string | null | undefined
  custoHoraTecnico: number
  custoHoraAuxiliar: number
  custoHoraEngenheiro?: number
}): {
  horas: number
  engenheiros: number
  tecnicos: number
  auxiliares: number
  custoHoraEngenheiro: number
  custoHoraTecnico: number
  custoHoraAuxiliar: number
  custoHoraEquipe: number
  custoTotalMaoDeObra: number
} {
  const horas = Math.max(0, Number(params.tempoHoras) || 0)
  const estrutura = (params.estrutura || '1 técnico') as EstruturaExecucaoTipo
  const composicao = ESTRUTURA_COMPOSICAO[estrutura] || {
    engenheiros: 0,
    tecnicos: 1,
    auxiliares: 0,
  }
  const custoHoraEng = Number(params.custoHoraEngenheiro) || 0
  const custoHoraTec = Number(params.custoHoraTecnico) || 0
  const custoHoraAux = Number(params.custoHoraAuxiliar) || 0

  const custoHoraEquipe = Number(
    (
      (composicao.engenheiros || 0) * custoHoraEng +
      (composicao.tecnicos || 0) * custoHoraTec +
      (composicao.auxiliares || 0) * custoHoraAux
    ).toFixed(2),
  )

  const custoTotalMaoDeObra = Number((horas * custoHoraEquipe).toFixed(2))

  return {
    horas,
    engenheiros: composicao.engenheiros || 0,
    tecnicos: composicao.tecnicos || 0,
    auxiliares: composicao.auxiliares || 0,
    custoHoraEngenheiro: custoHoraEng,
    custoHoraTecnico: custoHoraTec,
    custoHoraAuxiliar: custoHoraAux,
    custoHoraEquipe,
    custoTotalMaoDeObra,
  }
}

// -------------------------------------------------------------
// BLOCO 3: SIMPLES NACIONAL (FAIXAS OFICIAIS, RBT12 E CÁLCULO)
// -------------------------------------------------------------
export const DEFAULT_SIMPLES_FAIXAS_PRODUTOS: SimplesFaixa[] = [
  { faixa: 1, limite_superior: 180000, aliquota: 4.0, deducao: 0 },
  { faixa: 2, limite_superior: 360000, aliquota: 7.3, deducao: 5940 },
  { faixa: 3, limite_superior: 720000, aliquota: 9.5, deducao: 13860 },
  { faixa: 4, limite_superior: 1800000, aliquota: 10.7, deducao: 22500 },
  { faixa: 5, limite_superior: 3600000, aliquota: 14.3, deducao: 87300 },
  { faixa: 6, limite_superior: 4800000, aliquota: 19.0, deducao: 378000 },
]

export const DEFAULT_SIMPLES_FAIXAS_SERVICOS: SimplesFaixa[] = [
  { faixa: 1, limite_superior: 180000, aliquota: 6.0, deducao: 0 },
  { faixa: 2, limite_superior: 360000, aliquota: 11.2, deducao: 9360 },
  { faixa: 3, limite_superior: 720000, aliquota: 13.5, deducao: 17640 },
  { faixa: 4, limite_superior: 1800000, aliquota: 16.0, deducao: 35640 },
  { faixa: 5, limite_superior: 3600000, aliquota: 21.0, deducao: 125640 },
  { faixa: 6, limite_superior: 4800000, aliquota: 33.0, deducao: 648000 },
]

export interface SimplesCalculationResult {
  rbt12: number
  mesCompetencia: string
  produtos: {
    faixa: number
    faixaNome: string
    aliquotaNominal: number
    deducao: number
    aliquotaEfetiva: number
  }
  servicos: {
    faixa: number
    faixaNome: string
    aliquotaNominal: number
    deducao: number
    aliquotaEfetiva: number
  }
  faturamentoMeses: Array<{ mes: string; total: number; qtdNotas: number }>
}

/**
 * Fórmula oficial do Simples Nacional:
 * Alíquota Efetiva = ((RBT12 × Alíquota Nominal) − Parcela a Deduzir) ÷ RBT12
 * Para 1ª faixa ou RBT12 pequeno, a dedução é zero e a efetiva = nominal.
 */
export function calculateSimplesEffectiveRate(
  rbt12: number,
  faixas: SimplesFaixa[],
): {
  faixa: number
  faixaNome: string
  aliquotaNominal: number
  deducao: number
  aliquotaEfetiva: number
} {
  const safeRbt = Math.max(0, Number(rbt12) || 0)
  const sorted = [...faixas].sort((a, b) => a.limite_superior - b.limite_superior)

  // Seleciona a faixa com base no RBT12
  let matched = sorted[0]
  for (const f of sorted) {
    if (safeRbt <= f.limite_superior) {
      matched = f
      break
    }
    matched = f
  }

  if (!matched) {
    matched = { faixa: 1, limite_superior: 180000, aliquota: 4.0, deducao: 0 }
  }

  // Se o faturamento for 0 ou dentro da 1ª faixa (sem dedução), alíquota é a nominal da faixa 1
  if (safeRbt <= 0 || matched.deducao === 0) {
    return {
      faixa: matched.faixa,
      faixaNome: `${matched.faixa}ª Faixa (até R$ ${matched.limite_superior.toLocaleString('pt-BR')})`,
      aliquotaNominal: matched.aliquota,
      deducao: matched.deducao,
      aliquotaEfetiva: Number(matched.aliquota.toFixed(2)),
    }
  }

  // Alíquota Efetiva = ((RBT12 * Aliq% - Parcela) / RBT12) * 100
  const aliqDecimal = matched.aliquota / 100
  const valorImposto = safeRbt * aliqDecimal - matched.deducao
  const efetiva = (valorImposto / safeRbt) * 100
  const safeEfetiva = Math.max(0, Number(efetiva.toFixed(2)))

  return {
    faixa: matched.faixa,
    faixaNome: `${matched.faixa}ª Faixa (até R$ ${matched.limite_superior.toLocaleString('pt-BR')})`,
    aliquotaNominal: matched.aliquota,
    deducao: matched.deducao,
    aliquotaEfetiva: safeEfetiva,
  }
}

/**
 * Calcula a Receita Bruta Total dos últimos 12 meses (RBT12) a partir de faturas/receitas no PocketBase.
 */
export async function calculateRBT12FromFinancial(): Promise<{
  rbt12: number
  faturamentoMeses: Array<{ mes: string; total: number; qtdNotas: number }>
}> {
  const agora = new Date()
  // 12 meses anteriores ao mês corrente
  const dozeMesesAtras = new Date(agora.getFullYear(), agora.getMonth() - 12, 1)
  const dataIsoInicio = dozeMesesAtras.toISOString().split('T')[0]

  let totalRbt12 = 0
  const mapaMeses: Record<string, { total: number; qtdNotas: number }> = {}

  // Inicializar os últimos 12 meses com 0
  for (let i = 12; i >= 1; i--) {
    const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    mapaMeses[key] = { total: 0, qtdNotas: 0 }
  }

  try {
    // Buscar faturas emitidas / pagas nos últimos 12 meses
    const filterInvoices = `data_emissao >= "${dataIsoInicio}" && status != "Cancelada"`
    const invoices = await pb.collection('invoices').getFullList<any>({
      filter: filterInvoices,
    })

    for (const inv of invoices) {
      // Ignorar faturas filhas desdobradas vinculadas a fatura-mãe para evitar duplicidade
      if (inv.fatura_pai) {
        continue
      }
      const valor = Number(inv.valor) || Number(inv.valor_total) || 0
      const dStr = inv.data_emissao || inv.created || ''
      const mes = dStr.slice(0, 7) // "YYYY-MM"
      if (mapaMeses[mes]) {
        mapaMeses[mes].total += valor
        mapaMeses[mes].qtdNotas++
        totalRbt12 += valor
      }
    }
  } catch (err) {
    console.warn('Erro ao consultar faturas para cálculo do RBT12:', err)
  }

  const faturamentoMeses = Object.entries(mapaMeses)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mes, dados]) => ({
      mes,
      total: Number(dados.total.toFixed(2)),
      qtdNotas: dados.qtdNotas,
    }))

  return {
    rbt12: Number(totalRbt12.toFixed(2)),
    faturamentoMeses,
  }
}

/**
 * Atualiza o componente de impostos nas cadeias de produtos e serviços COM a alíquota calculada do Simples.
 * PRESERVA os demais percentuais da cadeia (taxa adm, comissão, margem etc).
 */
export async function updateSimplesTaxInPricingSettings(
  params: {
    aliquotaProdutos: number
    aliquotaServicos: number
    rbt12: number
    faixaProdutosNome: string
    faixaServicosNome: string
    origem: 'cron_mensal' | 'manual_painel' | 'on_demand_view'
    executadoPor?: string
  },
  settingsOverride?: PricingSettingsModel,
): Promise<{
  settings: PricingSettingsModel
  recalculateResult: RecalculateBaseResult
}> {
  const current = settingsOverride || (await getPricingSettings())
  const mesAtual = new Date().toISOString().slice(0, 7)

  // 1. Atualizar componente de imposto em produtos
  const compsProd = [
    ...(current.componentes_produtos && current.componentes_produtos.length > 0
      ? current.componentes_produtos
      : DEFAULT_PRODUTOS_COMPONENTS),
  ]
  const idxProdImposto = compsProd.findIndex(
    (c) =>
      c.tipo === 'imposto' ||
      c.id.includes('imposto') ||
      c.nome.toLowerCase().includes('simples') ||
      c.nome.toLowerCase().includes('imposto'),
  )
  if (idxProdImposto >= 0) {
    compsProd[idxProdImposto] = {
      ...compsProd[idxProdImposto],
      percentual: params.aliquotaProdutos,
    }
  }

  // 2. Atualizar componente de imposto em serviços
  const compsServ = [
    ...(current.componentes_servicos && current.componentes_servicos.length > 0
      ? current.componentes_servicos
      : DEFAULT_SERVICOS_COMPONENTS),
  ]
  const idxServImposto = compsServ.findIndex(
    (c) =>
      c.tipo === 'imposto' ||
      c.id.includes('imposto') ||
      c.nome.toLowerCase().includes('simples') ||
      c.nome.toLowerCase().includes('imposto') ||
      c.nome.toLowerCase().includes('iss'),
  )
  if (idxServImposto >= 0) {
    compsServ[idxServImposto] = {
      ...compsServ[idxServImposto],
      percentual: params.aliquotaServicos,
    }
  }

  const updatedSettingsPayload: Partial<PricingSettingsModel> = {
    ...current,
    componentes_produtos: compsProd,
    componentes_servicos: compsServ,
    simples_rbt12_atual: params.rbt12,
    simples_faixa_aplicada_produtos: params.faixaProdutosNome,
    simples_faixa_aplicada_servicos: params.faixaServicosNome,
    simples_aliquota_produtos: params.aliquotaProdutos,
    simples_aliquota_servicos: params.aliquotaServicos,
    simples_ultimo_calculo: new Date().toISOString(),
    simples_mes_vigente: mesAtual,
  }

  const savedSettings = await savePricingSettings(updatedSettingsPayload, current.id)

  // 3. Recalcular toda a base de itens de produtos e serviços
  const recalculateResult = await recalculateAllProductsAndServices(savedSettings)

  // 4. Gravar auditoria em simples_history
  try {
    const existingHistory = await pb
      .collection('simples_history')
      .getList<SimplesHistoryModel>(1, 1, {
        filter: `mes_competencia = "${mesAtual}"`,
      })
      .catch(() => ({ items: [] }))

    const historyPayload = {
      mes_competencia: mesAtual,
      data_calculo: new Date().toISOString(),
      rbt12: params.rbt12,
      faixa_produtos: params.faixaProdutosNome,
      aliquota_produtos: params.aliquotaProdutos,
      faixa_servicos: params.faixaServicosNome,
      aliquota_servicos: params.aliquotaServicos,
      origem_calculo: params.origem,
      itens_recalculados: recalculateResult.recalculados,
      executado_por: params.executadoPor || 'Sistema',
    }

    if (existingHistory.items.length > 0) {
      await pb.collection('simples_history').update(existingHistory.items[0].id, historyPayload)
    } else {
      await pb.collection('simples_history').create(historyPayload)
    }
  } catch (err) {
    console.warn('Erro ao salvar simples_history:', err)
  }

  return {
    settings: savedSettings,
    recalculateResult,
  }
}

// -------------------------------------------------------------
// BLOCO 2: PROVISÃO DE FÉRIAS E 13º (RH / DASHBOARD ADMINISTRATIVO)
// -------------------------------------------------------------
export interface EmployeeProvisionCalc {
  funcionario: EmployeeModel
  salario: number
  mesesDecorridos: number
  provisaoFerias: number // Salário × (meses/12) × (4/3)  [1/12 de férias + 1/3 constitucional]
  provisao13: number // Salário × (meses/12) [1/12 por mês decorrido]
  totalProvisao: number
  hasDataAdmissao: boolean
}

export interface CompanyProvisionsSummary {
  mesAno: string
  mesesDecorridos: number
  totalAtivos: number
  totalComAdmissao: number
  totalSemAdmissao: number
  totalFolhaMensal: number
  totalProvisaoFerias: number
  totalProvisao13: number
  totalGeral: number
  funcionarios: EmployeeProvisionCalc[]
  funcionariosSemAdmissao: EmployeeModel[]
}

/**
 * Calcula a provisão de férias (+1/3 constitucional) e 13º para todos os funcionários ativos.
 * Regra do enunciado:
 * - Provisão 13º = 1/12 do salário por mês decorrido no ano.
 * - Provisão Férias = 1/12 do salário + 1/3 constitucional = salário × (1/12) × (4/3).
 * Trata colaboradores sem data de admissão: não derruba o cálculo, soma apenas quem tem data válida
 * e aponta quantos estão pendentes de preenchimento cadastral.
 */
export function calculateCompanyProvisions(
  employees: EmployeeModel[],
  mesReferenciaDate?: Date,
): CompanyProvisionsSummary {
  const ref = mesReferenciaDate || new Date()
  const anoRef = ref.getFullYear()
  const mesRef = ref.getMonth() + 1 // Jan = 1, Out = 10, Dez = 12
  const mesAno = `${anoRef}-${String(mesRef).padStart(2, '0')}`

  const ativos = (employees || []).filter((e) => {
    const st = (e?.status || '').toLowerCase()
    const isAtivo = st === 'ativo' || st === 'férias' || st === 'ferias'
    // Se o funcionário tiver a flag ativa de não provisionar férias/13º, respeitar a regra
    if (e?.nao_provisionar_ferias_13) {
      return false
    }
    return isAtivo
  })

  let totalFolhaMensal = 0
  let totalProvisaoFerias = 0
  let totalProvisao13 = 0

  const items: EmployeeProvisionCalc[] = []
  const semAdmissao: EmployeeModel[] = []

  ativos.forEach((emp) => {
    const salario = Number(emp.salario_base) || Number((emp as any).salario) || 0
    const rawAdmissao = emp.data_admissao ? String(emp.data_admissao).trim() : ''
    const hasDataAdmissao = !!rawAdmissao && !isNaN(new Date(rawAdmissao).getTime())

    if (!hasDataAdmissao) {
      semAdmissao.push(emp)
      items.push({
        funcionario: emp,
        salario,
        mesesDecorridos: 0,
        provisaoFerias: 0,
        provisao13: 0,
        totalProvisao: 0,
        hasDataAdmissao: false,
      })
      return
    }

    // Calcula avos decorridos no ano corrente considerando a data de admissão
    const dtAdmissao = new Date(rawAdmissao)
    const anoAdmissao = dtAdmissao.getFullYear()
    const mesAdmissao = dtAdmissao.getMonth() + 1
    const diaAdmissao = dtAdmissao.getDate()

    let mesesNoAno = mesRef
    if (anoAdmissao === anoRef) {
      // Admitido este ano: fração pro-rata (CLT: >= 15 dias no mês de admissão conta como mês inteiro)
      const primeiroMesConta = diaAdmissao <= 15 ? mesAdmissao : mesAdmissao + 1
      mesesNoAno = Math.max(0, mesRef - primeiroMesConta + 1)
    } else if (anoAdmissao > anoRef) {
      mesesNoAno = 0
    }

    totalFolhaMensal += salario

    // Cálculo pro-rata no ano:
    // 13º: (Salário / 12) × mesesNoAno
    const provisao13 = Number(((salario / 12) * mesesNoAno).toFixed(2))

    // Férias: (Salário / 12) × (4 / 3) × mesesNoAno
    const provisaoFerias = Number(((salario / 12) * (4 / 3) * mesesNoAno).toFixed(2))

    const totalProvisao = Number((provisao13 + provisaoFerias).toFixed(2))

    totalProvisao13 += provisao13
    totalProvisaoFerias += provisaoFerias

    items.push({
      funcionario: emp,
      salario,
      mesesDecorridos: mesesNoAno,
      provisaoFerias,
      provisao13,
      totalProvisao,
      hasDataAdmissao: true,
    })
  })

  return {
    mesAno,
    mesesDecorridos: mesRef,
    totalAtivos: ativos.length,
    totalComAdmissao: ativos.length - semAdmissao.length,
    totalSemAdmissao: semAdmissao.length,
    totalFolhaMensal: Number(totalFolhaMensal.toFixed(2)),
    totalProvisaoFerias: Number(totalProvisaoFerias.toFixed(2)),
    totalProvisao13: Number(totalProvisao13.toFixed(2)),
    totalGeral: Number((totalProvisaoFerias + totalProvisao13).toFixed(2)),
    funcionarios: items,
    funcionariosSemAdmissao: semAdmissao,
  }
}

/**
 * Salva um snapshot mensal da provisão de férias e 13º na coleção hr_provisions.
 */
export async function saveHrProvisionSnapshot(
  summary: CompanyProvisionsSummary,
  usuario?: { id: string; nome: string },
): Promise<HrProvisionModel> {
  const payload = {
    mes_ano: summary.mesAno,
    data_referencia: new Date().toISOString(),
    total_funcionarios_ativos: summary.totalAtivos,
    total_folha_mensal: summary.totalFolhaMensal,
    total_provisao_ferias: summary.totalProvisaoFerias,
    total_provisao_13: summary.totalProvisao13,
    total_geral_provisao: summary.totalGeral,
    detalhes_funcionarios: summary.funcionarios.map((f) => ({
      funcionario_id: f.funcionario.id,
      funcionario_nome: f.funcionario.nome,
      cargo: f.funcionario.cargo || 'Não especificado',
      tipo_contrato: f.funcionario.tipo_contrato || 'CLT',
      salario_base: f.salario,
      meses_decorridos: f.mesesDecorridos,
      provisao_ferias: f.provisaoFerias,
      provisao_13: f.provisao13,
      total: f.totalProvisao,
    })),
    registrado_por_id: usuario?.id || '',
    registrado_por_nome: usuario?.nome || 'Gestor',
  }

  const existing = await pb
    .collection('hr_provisions')
    .getList<HrProvisionModel>(1, 1, { filter: `mes_ano = "${summary.mesAno}"` })
    .catch(() => ({ items: [] }))

  if (existing.items.length > 0) {
    return await pb
      .collection('hr_provisions')
      .update<HrProvisionModel>(existing.items[0].id, payload)
  }

  return await pb.collection('hr_provisions').create<HrProvisionModel>(payload)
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
        locacao_indices: parseLocacaoIndices(item.locacao_indices),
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
      locacao_indices: parseLocacaoIndices(null),
      simples_recalculo_automatico: false,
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
      locacao_indices: parseLocacaoIndices(null),
      simples_recalculo_automatico: false,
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
  const payload: any = {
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

  if (settings.salario_ref_tecnico !== undefined) {
    payload.salario_ref_tecnico = Number(settings.salario_ref_tecnico) || 0
  }
  if (settings.salario_ref_auxiliar !== undefined) {
    payload.salario_ref_auxiliar = Number(settings.salario_ref_auxiliar) || 0
  }
  if (settings.salario_ref_engenheiro !== undefined) {
    payload.salario_ref_engenheiro = Number(settings.salario_ref_engenheiro) || 0
  }
  if (settings.encargos_medios_folha_percentual !== undefined) {
    payload.encargos_medios_folha_percentual =
      Number(settings.encargos_medios_folha_percentual) || 0
  }
  if (settings.simples_faixas_produtos !== undefined) {
    payload.simples_faixas_produtos = settings.simples_faixas_produtos
  }
  if (settings.simples_faixas_servicos !== undefined) {
    payload.simples_faixas_servicos = settings.simples_faixas_servicos
  }
  if (settings.simples_rbt12_atual !== undefined) {
    payload.simples_rbt12_atual = Number(settings.simples_rbt12_atual) || 0
  }
  if (settings.simples_faixa_aplicada_produtos !== undefined) {
    payload.simples_faixa_aplicada_produtos = settings.simples_faixa_aplicada_produtos
  }
  if (settings.simples_faixa_aplicada_servicos !== undefined) {
    payload.simples_faixa_aplicada_servicos = settings.simples_faixa_aplicada_servicos
  }
  if (settings.simples_aliquota_produtos !== undefined) {
    payload.simples_aliquota_produtos = Number(settings.simples_aliquota_produtos) || 0
  }
  if (settings.simples_aliquota_servicos !== undefined) {
    payload.simples_aliquota_servicos = Number(settings.simples_aliquota_servicos) || 0
  }
  if (settings.simples_ultimo_calculo !== undefined) {
    payload.simples_ultimo_calculo = settings.simples_ultimo_calculo
  }
  if (settings.simples_mes_vigente !== undefined) {
    payload.simples_mes_vigente = settings.simples_mes_vigente
  }
  if (settings.simples_recalculo_automatico !== undefined) {
    payload.simples_recalculo_automatico = !!settings.simples_recalculo_automatico
  }
  if (settings.locacao_indices !== undefined) {
    // v0.0.624 — Fórmula da locação: grava apenas prazos com índice válido (> 0)
    const idx = parseLocacaoIndices(settings.locacao_indices)
    const limpo: Record<string, number> = {}
    for (const prazo of LOCACAO_PRAZOS) {
      limpo[String(prazo)] = idx[prazo]
    }
    payload.locacao_indices = limpo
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
