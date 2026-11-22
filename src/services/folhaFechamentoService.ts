import pb from '@/lib/pocketbase/client'

/**
 * Fase 3 do DP — Fechamento da folha e holerite.
 * Consome (sem alterar) folhaCalculoService (Fase 2) e folhaAprovacoesService (Fase 1).
 *
 * Regra (Combinados, slug folha-fase3-fechamento-holerite):
 * - Holerite só de competência FECHADA; fechamento bloqueado por pendências
 *   de aprovação (folha_aprovacoes sem decisão) e por ajustes de ponto
 *   pendentes no espelho (time_adjustments status=pendente).
 * - Competência fechada (folha_fechamento) é TRAVADA: não recalcula.
 */

export interface FolhaFechamentoModel {
  id: string
  ano: number
  mes: number
  fechado_por: string
  data_fechamento: string
  total_colaboradores: number
  total_bruto: number
  total_descontos: number
  total_liquido: number
  total_fgts: number
  total_inss: number
  total_irrf: number
  snapshot_json: string
  created: string
  updated: string
}

export interface HoleriteLinha {
  rotulo: string
  referencia: string
  valor: number
}

export interface HoleriteData {
  colaboradorId: string
  nome: string
  tipoContratacao: string
  cargo: string
  salarioBase: number
  competencia: string
  proventos: HoleriteLinha[]
  descontos: HoleriteLinha[]
  fgtsInfo: HoleriteLinha | null
  totalProventos: number
  totalDescontos: number
  valorLiquido: number
  fechado: boolean
  dataFechamento: string | null
  fechadoPor: string
}

export interface PendenciaBloqueio {
  colaboradorId: string
  nome: string
  aprovacoesPendentes: number
  ajustesPontoPendentes: number
  semCalculo: boolean
}

const MES_LABELS = [
  '',
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export const labelCompetencia = (ano: number, mes: number): string =>
  `${MES_LABELS[mes] ?? String(mes)}/${ano}`

const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const formatBrl = brl

/** Busca o fechamento gravado da competência (null = aberta). */
export async function buscarFechamento(
  ano: number,
  mes: number,
): Promise<FolhaFechamentoModel | null> {
  try {
    return await pb
      .collection('folha_fechamento')
      .getFirstListItem<FolhaFechamentoModel>(`ano = ${ano} && mes = ${mes}`)
  } catch {
    return null
  }
}

/** Lista todos os fechamentos (histórico). */
export async function listarFechamentos(): Promise<FolhaFechamentoModel[]> {
  return pb.collection('folha_fechamento').getFullList<FolhaFechamentoModel>({ sort: '-ano,-mes' })
}

export interface PendenciasBloqueioResultado {
  pendencias: PendenciaBloqueio[]
  totalAprovacoes: number
  totalAjustes: number
}

/**
 * Pendências que BLOQUEIAM o fechamento:
 * (a) folha_aprovacoes com status=pendente na competência;
 * (b) time_adjustments com status=pendente no mês (espelho do ponto).
 * (c) colaborador com aprovações mas sem folha_calculo gravada.
 */
export async function listarPendenciasBloqueio(
  ano: number,
  mes: number,
): Promise<PendenciasBloqueioResultado> {
  const refYyyymmdd = `${ano}-${String(mes).padStart(2, '0')}`
  const dataInicio = `${refYyyymmdd}-01`
  const dataFim = `${refYyyymmdd}-31`

  const [aprovacoes, calculos, ajustes] = await Promise.all([
    pb.collection('folha_aprovacoes').getFullList<{
      colaborador: string
      nome_colaborador: string
      status: string
    }>({ filter: `ano = ${ano} && mes = ${mes}`, requestKey: null }),
    pb.collection('folha_calculo').getFullList<{ colaborador: string; nome_colaborador: string }>({
      filter: `ano = ${ano} && mes = ${mes}`,
      requestKey: null,
    }),
    pb.collection('time_adjustments').getFullList<{ funcionario: string }>({
      filter: `status = 'pendente' && data_referencia >= '${dataInicio}' && data_referencia <= '${dataFim}'`,
      requestKey: null,
    }),
  ])

  // time_adjustments.funcionario é relation para USERS (não para employees):
  // resolver o employee via campo 'user' do vínculo employees→users.
  const userIds = Array.from(new Set(ajustes.map((aj) => aj.funcionario).filter(Boolean)))
  const empPorUserId = new Map<string, { id: string; nome: string }>()
  await Promise.all(
    userIds.map(async (uid) => {
      try {
        const emp = await pb
          .collection('employees')
          .getFirstListItem<{ id: string; nome: string }>(`user = '${uid}'`, { requestKey: null })
        if (emp) empPorUserId.set(uid, { id: emp.id, nome: emp.nome })
      } catch {
        // sem employee vinculado — pendência fica no id do user com nome genérico
      }
    }),
  )

  const nomes = new Map<string, string>()
  const porColaborador = new Map<string, { aprovacoes: number; ajustes: number }>()

  const garantir = (id: string, nome: string) => {
    if (!porColaborador.has(id)) porColaborador.set(id, { aprovacoes: 0, ajustes: 0 })
    if (!nomes.has(id)) nomes.set(id, nome || 'Colaborador')
    return porColaborador.get(id)!
  }

  for (const a of aprovacoes) {
    if (a.status === 'pendente') garantir(a.colaborador, a.nome_colaborador).aprovacoes++
  }
  for (const aj of ajustes) {
    const emp = empPorUserId.get(aj.funcionario)
    garantir(emp ? emp.id : aj.funcionario, emp ? emp.nome : 'Usuário sem colaborador vinculado')
      .ajustes++
  }

  // Colaborador com aprovações mas sem folha calculada também bloqueia.
  const idsComCalculo = new Set(calculos.map((c) => c.colaborador))
  const pendencias: PendenciaBloqueio[] = []
  const idsComPendencia = new Set<string>()
  for (const [id, cont] of porColaborador) {
    if (cont.aprovacoes === 0 && cont.ajustes === 0) continue
    idsComPendencia.add(id)
    pendencias.push({
      colaboradorId: id,
      nome: nomes.get(id) || 'Colaborador',
      aprovacoesPendentes: cont.aprovacoes,
      ajustesPontoPendentes: cont.ajustes,
      semCalculo: !idsComCalculo.has(id),
    })
  }
  pendencias.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return {
    pendencias,
    totalAprovacoes: pendencias.reduce((s, p) => s + p.aprovacoesPendentes, 0),
    totalAjustes: pendencias.reduce((s, p) => s + p.ajustesPontoPendentes, 0),
  }
}

export interface RevisaoColaborador {
  colaboradorId: string
  nome: string
  tipoContratacao: string
  totalBruto: number
  totalDescontos: number
  valorLiquido: number
  fgts: number
}

/** Revisão por colaborador: registros de folha_calculo da competência. */
export async function listarRevisao(ano: number, mes: number): Promise<RevisaoColaborador[]> {
  const regs = await pb.collection('folha_calculo').getFullList<{
    colaborador: string
    nome_colaborador: string
    tipo_contratacao: string
    total_bruto: number
    total_descontos: number
    valor_liquido: number
    fgts: number
  }>({ filter: `ano = ${ano} && mes = ${mes}`, requestKey: null })

  return regs.map((r) => ({
    colaboradorId: r.colaborador,
    nome: r.nome_colaborador,
    tipoContratacao: r.tipo_contratacao,
    totalBruto: Number(r.total_bruto || 0),
    totalDescontos: Number(r.total_descontos || 0),
    valorLiquido: Number(r.valor_liquido || 0),
    fgts: Number(r.fgts || 0),
  }))
}

/** Fecha a competência: valida bloqueios e grava folha_fechamento com snapshot. */
export async function fecharCompetencia(
  ano: number,
  mes: number,
  fechadoPor: string,
): Promise<FolhaFechamentoModel> {
  const existente = await buscarFechamento(ano, mes)
  if (existente) throw new Error(`Competência ${labelCompetencia(ano, mes)} já está fechada.`)

  const bloq = await listarPendenciasBloqueio(ano, mes)
  if (bloq.pendencias.length > 0) {
    const detalhes = bloq.pendencias
      .slice(0, 5)
      .map((p) => {
        const itens: string[] = []
        if (p.aprovacoesPendentes > 0) itens.push(`${p.aprovacoesPendentes} aprovação(ões)`)
        if (p.ajustesPontoPendentes > 0) itens.push(`${p.ajustesPontoPendentes} ajuste(s) de ponto`)
        if (p.semCalculo) itens.push('folha não calculada')
        return `${p.nome}: ${itens.join(', ')}`
      })
      .join('; ')
    throw new Error(
      `Fechamento bloqueado por ${bloq.pendencias.length} colaborador(es) com pendências: ${detalhes}${bloq.pendencias.length > 5 ? '…' : ''}`,
    )
  }

  const revisao = await listarRevisao(ano, mes)
  const totais = {
    totalColaboradores: revisao.length,
    totalBruto: Number(revisao.reduce((s, r) => s + r.totalBruto, 0).toFixed(2)),
    totalDescontos: Number(revisao.reduce((s, r) => s + r.totalDescontos, 0).toFixed(2)),
    totalLiquido: Number(revisao.reduce((s, r) => s + r.valorLiquido, 0).toFixed(2)),
    totalFgts: Number(revisao.reduce((s, r) => s + r.fgts, 0).toFixed(2)),
    totalInss: 0,
    totalIrrf: 0,
  }

  // inss/irrf vêm do snapshot da folha_calculo (campos já persistidos)
  const calcsBrutos = await pb
    .collection('folha_calculo')
    .getFullList<{ inss: number; irrf: number }>({
      filter: `ano = ${ano} && mes = ${mes}`,
      requestKey: null,
    })
  totais.totalInss = Number(calcsBrutos.reduce((s, c) => s + Number(c.inss || 0), 0).toFixed(2))
  totais.totalIrrf = Number(calcsBrutos.reduce((s, c) => s + Number(c.irrf || 0), 0).toFixed(2))

  const snapshot = {
    competência: labelCompetencia(ano, mes),
    colaboradores: revisao.map((r) => ({
      colaboradorId: r.colaboradorId,
      nome: r.nome,
      tipoContratacao: r.tipoContratacao,
      totalBruto: r.totalBruto,
      totalDescontos: r.totalDescontos,
      valorLiquido: r.valorLiquido,
      fgts: r.fgts,
    })),
    totais,
  }

  return pb.collection('folha_fechamento').create({
    ano,
    mes,
    fechado_por: fechadoPor,
    data_fechamento: new Date().toISOString(),
    total_colaboradores: totais.totalColaboradores,
    total_bruto: totais.totalBruto,
    total_descontos: totais.totalDescontos,
    total_liquido: totais.totalLiquido,
    total_fgts: totais.totalFgts,
    total_inss: totais.totalInss,
    total_irrf: totais.totalIrrf,
    snapshot_json: JSON.stringify(snapshot),
  })
}

/** Monta os dados do holerite a partir do registro de folha_calculo. */
export function montarHolerite(
  calc: {
    colaborador: string
    nome_colaborador: string
    tipo_contratacao: string
    ano: number
    mes: number
    salario_base: number
    valor_horas_extras: number
    minutos_extras_pagar: number
    minutos_extras_banco: number
    desconto_faltas: number
    minutos_faltas: number
    total_beneficios: number
    total_descontos_beneficios: number
    base_inss: number
    aliquotaInss?: number
    inss: number
    base_irrf: number
    irrf: number
    fgts: number
    total_bruto: number
    total_descontos: number
    valor_liquido: number
  },
  fechamento: FolhaFechamentoModel | null,
): HoleriteData {
  const isClt = calc.tipo_contratacao === 'CLT'
  const proventos: HoleriteLinha[] = [
    { rotulo: 'Salário base', referencia: '220 h', valor: Number(calc.salario_base || 0) },
  ]
  if (Number(calc.valor_horas_extras || 0) > 0) {
    proventos.push({
      rotulo: 'Horas extras',
      referencia: `${calc.minutos_extras_pagar} min`,
      valor: Number(calc.valor_horas_extras || 0),
    })
  }
  if (Number(calc.total_beneficios || 0) > 0) {
    proventos.push({
      rotulo: 'Benefícios (não descontáveis)',
      referencia: '',
      valor: Number(calc.total_beneficios || 0),
    })
  }

  const descontos: HoleriteLinha[] = []
  if (isClt) {
    if (Number(calc.inss || 0) > 0) {
      descontos.push({
        rotulo: 'INSS',
        referencia: `base ${brl(Number(calc.base_inss || 0))}`,
        valor: Number(calc.inss || 0),
      })
    }
    if (Number(calc.irrf || 0) > 0) {
      descontos.push({
        rotulo: 'IRRF',
        referencia: `base ${brl(Number(calc.base_irrf || 0))}`,
        valor: Number(calc.irrf || 0),
      })
    }
    if (Number(calc.desconto_faltas || 0) > 0) {
      descontos.push({
        rotulo: 'Faltas',
        referencia: `${calc.minutos_faltas} min`,
        valor: Number(calc.desconto_faltas || 0),
      })
    }
    if (Number(calc.total_descontos_beneficios || 0) > 0) {
      descontos.push({
        rotulo: 'Desconto de benefícios',
        referencia: '',
        valor: Number(calc.total_descontos_beneficios || 0),
      })
    }
  }

  const fgtsInfo =
    isClt && Number(calc.fgts || 0) > 0
      ? {
          rotulo: 'FGTS (apurado — não descontado do salário)',
          referencia: `base ${brl(Number(calc.base_inss || 0))}`,
          valor: Number(calc.fgts || 0),
        }
      : null

  return {
    colaboradorId: calc.colaborador,
    nome: calc.nome_colaborador,
    tipoContratacao: calc.tipo_contratacao,
    cargo: '',
    salarioBase: Number(calc.salario_base || 0),
    competencia: labelCompetencia(calc.ano, calc.mes),
    proventos,
    descontos,
    fgtsInfo,
    totalProventos: Number(calc.total_bruto || 0),
    totalDescontos: Number(calc.total_descontos || 0),
    valorLiquido: Number(calc.valor_liquido || 0),
    fechado: !!fechamento,
    dataFechamento: fechamento?.data_fechamento ?? null,
    fechadoPor: fechamento?.fechado_por ?? '',
  }
}

/** Busca os holerites de um colaborador (para a consulta do próprio colaborador). */
export async function listarHoleritesColaborador(colaboradorId: string): Promise<
  Array<{
    calc: Parameters<typeof montarHolerite>[0]
    fechamento: FolhaFechamentoModel | null
    holerite: HoleriteData
  }>
> {
  const [calcs, fechamentos] = await Promise.all([
    pb
      .collection('folha_calculo')
      .getFullList<Parameters<typeof montarHolerite>[0] & { created: string }>({
        filter: `colaborador = '${colaboradorId}'`,
        sort: '-ano,-mes',
        requestKey: null,
      }),
    listarFechamentos(),
  ])
  return calcs.map((calc) => {
    const fech = fechamentos.find((f) => f.ano === calc.ano && f.mes === calc.mes) ?? null
    return { calc, fechamento: fech, holerite: montarHolerite(calc, fech) }
  })
}
