// Motor de cálculo da folha (Fase 2 do DP) — lado cliente.
// Espelha a matemática da prova inline da migration 1786695118022:
// base = folha_aprovacoes (decisão "pagar" entra em valor; "banco" fica no
// banco de horas); faltas não justificadas descontam; CLT sofre INSS/IRRF
// (tabelas da coleção folha_tabela_legal, pela vigência da competência) e
// FGTS apurado e destacado (não descontado do líquido); PJ/Terceirizado/
// Contratado = repasse integral sem encargos; Estágio = sem INSS/IRRF.
// DTOs rígidos — sem `any` (regra permanente do projeto).

import pb from '@/lib/pocketbase/client'
import type { DecisaoHoraExtra, FolhaAprovacaoModel } from '@/types/erp'

// ---------------------------------------------------------------- DTOs

export interface FaixaTabela {
  ate?: number
  acima?: number
  aliquota: number
  deducao: number
}

export interface FolhaTabelaLegal {
  id: string
  tabela: 'inss' | 'irrf' | 'fgts' | 'parametros'
  vigencia_inicio: string
  vigencia_fim: string
  faixas_json: string
  valor: number
  descricao: string
  ativo: boolean
}

export interface FolhaParametros {
  fatorExtra: number
  horasMesPadrao: number
}

export interface FolhaAprovacaoResumo extends FolhaAprovacaoModel {
  tipo_lancamento: FolhaAprovacaoModel['tipo_lancamento']
  decisao: DecisaoHoraExtra
  status: 'validado' | 'pendente'
}

export interface FolhaColaboradorEntrada {
  id: string
  nome: string
  tipoContratacao: 'CLT' | 'PJ' | 'Estágio' | 'Terceirizado' | 'Contratado'
  salarioBase: number
  dependentes?: number
  beneficios: { nome: string; valor: number; desconto_percentual: number; ativo: boolean }[]
  aprovacoes: FolhaAprovacaoResumo[]
}

export interface FolhaComposicao {
  tipoContratacao: FolhaColaboradorEntrada['tipoContratacao']
  salarioBase: number
  valorHora: number
  minutosExtrasPagar: number
  minutosExtrasBanco: number
  valorHorasExtras: number
  minutosFaltas: number
  descontoFaltas: number
  totalBeneficios: number
  descontoBeneficios: number
  baseInss: number
  aliquotaInss: number
  inss: number
  baseIrrf: number
  irrf: number
  fgts: number
  totalBruto: number
  totalDescontos: number
  valorLiquido: number
  tabelasVigentes: { inss: string; irrf: string; fgts: string }
}

export interface FolhaCalculoRegistro extends FolhaComposicao {
  id: string
  colaborador: string
  nomeColaborador: string
  ano: number
  mes: number
  status: 'rascunho' | 'calculada'
  calculadoPor: string
  dataCalculo: string
}

// ------------------------------------------------------------- helpers

const round2 = (v: number): number => Math.round(v * 100) / 100

const faixaPara = (faixas: FaixaTabela[], base: number): FaixaTabela => {
  for (const f of faixas) {
    if (f.ate !== undefined && base <= f.ate) return f
  }
  const acima = faixas.filter((f) => f.acima !== undefined)
  if (acima.length > 0) return acima[acima.length - 1]
  throw new Error(`Nenhuma faixa atende a base ${base.toFixed(2)} — confira a tabela legal`)
}

// ---------------------------------------------------- tabelas legais

export async function listarTabelasLegais(): Promise<FolhaTabelaLegal[]> {
  const recs = await pb.collection('folha_tabela_legal').getFullList<FolhaTabelaLegal>({
    sort: 'id',
  })
  return recs
}

export async function salvarTabelaLegal(
  id: string,
  data: Partial<
    Pick<
      FolhaTabelaLegal,
      'vigencia_inicio' | 'vigencia_fim' | 'faixas_json' | 'valor' | 'descricao' | 'ativo'
    >
  >,
): Promise<void> {
  await pb.collection('folha_tabela_legal').update(id, data)
}

export async function criarTabelaLegal(
  data: Pick<
    FolhaTabelaLegal,
    'tabela' | 'vigencia_inicio' | 'vigencia_fim' | 'faixas_json' | 'valor' | 'descricao' | 'ativo'
  >,
): Promise<void> {
  await pb.collection('folha_tabela_legal').create(data)
}

const parseFaixas = (raw: string): FaixaTabela[] => {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed as FaixaTabela[]
  } catch {
    return []
  }
}

export async function carregarTabelasVigentes(refYyyymmdd: string): Promise<{
  inss?: FolhaTabelaLegal
  irrf?: FolhaTabelaLegal
  fgts?: FolhaTabelaLegal
  faixasInss: FaixaTabela[]
  faixasIrrf: FaixaTabela[]
  percFgts: number
}> {
  const todas = await listarTabelasLegais()
  const vigente = (tipo: FolhaTabelaLegal['tabela']): FolhaTabelaLegal | undefined => {
    const candidatas = todas.filter(
      (t) => t.tabela === tipo && t.ativo && t.vigencia_inicio <= refYyyymmdd,
    )
    if (candidatas.length === 0) return undefined
    return candidatas.reduce((a, b) => (b.vigencia_inicio > a.vigencia_inicio ? b : a))
  }
  const inss = vigente('inss')
  const irrf = vigente('irrf')
  const fgts = vigente('fgts')
  if (!inss || !irrf || !fgts) {
    throw new Error(
      `Tabelas legais incompletas para a competência ${refYyyymmdd} — cadastre em Configurações › Tabelas Legais`,
    )
  }
  return {
    inss,
    irrf,
    fgts,
    faixasInss: parseFaixas(inss.faixas_json),
    faixasIrrf: parseFaixas(irrf.faixas_json),
    percFgts: fgts.valor / 100,
  }
}

export async function carregarParametros(): Promise<FolhaParametros> {
  const recs = await pb
    .collection('folha_parametros')
    .getFullList<{ singleton_key: string; fator_extra_50: number; horas_mes_padrao: number }>({
      filter: "singleton_key = 'global'",
    })
  const p = recs[0]
  return {
    fatorExtra: p?.fator_extra_50 && p.fator_extra_50 > 0 ? p.fator_extra_50 : 1.5,
    horasMesPadrao: p?.horas_mes_padrao && p.horas_mes_padrao > 0 ? p.horas_mes_padrao : 220,
  }
}

// ------------------------------------------------------------- cálculo

export function calcularFolha(
  entrada: FolhaColaboradorEntrada,
  tabelas: Awaited<ReturnType<typeof carregarTabelasVigentes>>,
  parametros: FolhaParametros,
  refYyyymmdd: string,
): FolhaComposicao {
  const { salarioBase, dependentes = 0 } = entrada

  // Aprovações (fonte da verdade): extras só se decisão = "pagar" e
  // status validado; banco NÃO entra em dinheiro; faltas descontam.
  let minutosExtrasPagar = 0
  let minutosExtrasBanco = 0
  let minutosFaltas = 0
  for (const ap of entrada.aprovacoes) {
    if (ap.tipo_lancamento === 'hora_extra') {
      if (ap.decisao === 'pagar' && ap.status === 'validado') minutosExtrasPagar += ap.minutos
      else if (ap.decisao === 'banco') minutosExtrasBanco += ap.minutos
    } else if (ap.tipo_lancamento === 'falta' && ap.status === 'validado') {
      minutosFaltas += ap.minutos
    }
  }

  const beneficiosAtivos = entrada.beneficios.filter((b) => b.ativo)
  const totalBeneficios = round2(beneficiosAtivos.reduce((s, b) => s + b.valor, 0))
  const descontoBeneficios = round2(
    beneficiosAtivos.reduce((s, b) => s + (b.valor * b.desconto_percentual) / 100, 0),
  )

  if (entrada.tipoContratacao !== 'CLT') {
    // PJ/Terceirizado/Contratado: repasse integral, sem encargos.
    // Estágio: também sem INSS/IRRF (bolsa integral).
    return {
      tipoContratacao: entrada.tipoContratacao,
      salarioBase: round2(salarioBase),
      valorHora: round2(
        salarioBase / (parametros.horasMesPadrao > 0 ? parametros.horasMesPadrao : 220),
      ),
      minutosExtrasPagar: 0,
      minutosExtrasBanco,
      valorHorasExtras: 0,
      minutosFaltas,
      descontoFaltas: 0,
      totalBeneficios,
      descontoBeneficios: 0,
      baseInss: 0,
      aliquotaInss: 0,
      inss: 0,
      baseIrrf: 0,
      irrf: 0,
      fgts: 0,
      totalBruto: round2(salarioBase),
      totalDescontos: 0,
      valorLiquido: round2(salarioBase),
      tabelasVigentes: {
        inss: tabelas.inss?.vigencia_inicio ?? '',
        irrf: tabelas.irrf?.vigencia_inicio ?? '',
        fgts: tabelas.fgts?.vigencia_inicio ?? '',
      },
    }
  }

  const horasMesPadrao = parametros.horasMesPadrao > 0 ? parametros.horasMesPadrao : 220
  const fatorExtra = parametros.fatorExtra > 0 ? parametros.fatorExtra : 1.5
  const valorHora = salarioBase / horasMesPadrao
  const valorHorasExtras = round2((minutosExtrasPagar / 60) * valorHora * fatorExtra)
  const descontoFaltas = round2((minutosFaltas / 60) * valorHora)
  const totalBruto = round2(salarioBase + valorHorasExtras)
  const baseInss = round2(totalBruto - descontoFaltas - descontoBeneficios)
  const faixaInss = faixaPara(tabelas.faixasInss, baseInss)
  const inss = round2(baseInss * faixaInss.aliquota - faixaInss.deducao)
  if (inss < 0) throw new Error(`INSS negativo para base ${baseInss.toFixed(2)}`)
  const deducaoDependente = 189.59
  const baseIrrf = round2(baseInss - inss - dependentes * deducaoDependente)
  const faixaIrrf = faixaPara(tabelas.faixasIrrf, baseIrrf)
  let irrf = round2(baseIrrf * faixaIrrf.aliquota - faixaIrrf.deducao)
  if (irrf < 0) irrf = 0
  const fgts = round2(baseInss * tabelas.percFgts)
  const totalDescontos = round2(descontoFaltas + inss + irrf + descontoBeneficios)
  const valorLiquido = round2(totalBruto - totalDescontos)

  return {
    tipoContratacao: entrada.tipoContratacao,
    salarioBase: round2(salarioBase),
    valorHora: round2(valorHora),
    minutosExtrasPagar,
    minutosExtrasBanco,
    valorHorasExtras,
    minutosFaltas,
    descontoFaltas,
    totalBeneficios,
    descontoBeneficios,
    baseInss,
    aliquotaInss: faixaInss.aliquota,
    inss,
    baseIrrf,
    irrf,
    fgts,
    totalBruto,
    totalDescontos,
    valorLiquido,
    tabelasVigentes: {
      inss: tabelas.inss?.vigencia_inicio ?? '',
      irrf: tabelas.irrf?.vigencia_inicio ?? '',
      fgts: tabelas.fgts?.vigencia_inicio ?? '',
    },
  }
}

// ------------------------------------------------- pendências do mês

export interface PendenciaFolha {
  colaboradorId: string
  nome: string
  tipoContratacao: FolhaColaboradorEntrada['tipoContratacao']
  salarioBase: number
  temAprovacoes: boolean
  calculada: boolean
}

/** Colaboradores ativos (fonte: coleção employees — tipo_contrato, salario_base, beneficios). */
export async function carregarColaboradores(): Promise<FolhaColaboradorEntrada[]> {
  const recs = await pb.collection('employees').getFullList<{
    id: string
    nome: string
    tipo_contrato?: string
    salario_base?: number
    beneficios?: { nome?: string; valor?: number; desconto_percentual?: number; ativo?: boolean }[]
  }>({ filter: `status != 'Demitido'`, sort: 'nome' })
  return recs.map((r) => ({
    id: r.id,
    nome: r.nome,
    tipoContratacao: (['CLT', 'PJ', 'Estágio', 'Terceirizado', 'Contratado'].includes(
      r.tipo_contrato ?? '',
    )
      ? r.tipo_contrato
      : 'CLT') as FolhaColaboradorEntrada['tipoContratacao'],
    salarioBase: Number(r.salario_base ?? 0),
    aprovacoes: [], // preenchido por listarAprovacoesColaborador na tela
    beneficios: (r.beneficios ?? []).map((b) => ({
      nome: String(b.nome ?? ''),
      valor: Number(b.valor ?? 0),
      desconto_percentual: Number(b.desconto_percentual ?? 0),
      ativo: b.ativo !== false,
    })),
  }))
}

/** Aprovações de um colaborador na competência (fonte do cálculo). */
export async function listarAprovacoesColaborador(
  colaboradorId: string,
  ano: number,
  mes: number,
): Promise<FolhaAprovacaoResumo[]> {
  const res = await pb.collection('folha_aprovacoes').getFullList<FolhaAprovacaoResumo>({
    filter: `colaborador = "${colaboradorId}" && ano = ${ano} && mes = ${mes}`,
    sort: '-created',
  })
  return res
}

/** Pendências do mês: colaboradores com folha_aprovacoes e/ou folha_calculo. */
export async function listarPendenciasMes(ano: number, mes: number): Promise<PendenciaFolha[]> {
  const filtroCompetencia = `ano = ${ano} && mes = ${mes}`
  const [aprovacoes, calculos, colaboradores] = await Promise.all([
    pb
      .collection('folha_aprovacoes')
      .getFullList<{ colaborador: string }>({ filter: filtroCompetencia }),
    pb
      .collection('folha_calculo')
      .getFullList<{ colaborador: string }>({ filter: filtroCompetencia }),
    carregarColaboradores(),
  ])

  const porId = new Map(colaboradores.map((c) => [c.id, c]))
  const map = new Map<string, PendenciaFolha>()
  for (const ap of aprovacoes) {
    const emp = porId.get(ap.colaborador)
    if (!map.has(ap.colaborador)) {
      map.set(ap.colaborador, {
        colaboradorId: ap.colaborador,
        nome: emp?.nome ?? '(colaborador removido)',
        tipoContratacao: emp?.tipoContratacao ?? 'CLT',
        salarioBase: emp?.salarioBase ?? 0,
        temAprovacoes: false,
        calculada: false,
      })
    }
    map.get(ap.colaborador)!.temAprovacoes = true
  }
  for (const c of calculos) {
    if (!map.has(c.colaborador)) {
      const emp = porId.get(c.colaborador)
      map.set(c.colaborador, {
        colaboradorId: c.colaborador,
        nome: emp?.nome ?? '(colaborador removido)',
        tipoContratacao: emp?.tipoContratacao ?? 'CLT',
        salarioBase: emp?.salarioBase ?? 0,
        temAprovacoes: false,
        calculada: false,
      })
    }
    map.get(c.colaborador)!.calculada = true
  }
  return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome))
}

// ------------------------------------------------------- persistência

const toRecord = (
  colaboradorId: string,
  nome: string,
  ano: number,
  mes: number,
  c: FolhaComposicao,
  calculadoPor: string,
) => ({
  colaborador: colaboradorId,
  nome_colaborador: nome,
  ano,
  mes,
  tipo_contratacao: c.tipoContratacao,
  salario_base: c.salarioBase,
  minutos_extras_pagar: c.minutosExtrasPagar,
  minutos_extras_banco: c.minutosExtrasBanco,
  valor_horas_extras: c.valorHorasExtras,
  minutos_faltas: c.minutosFaltas,
  desconto_faltas: c.descontoFaltas,
  total_beneficios: c.totalBeneficios,
  total_descontos_beneficios: c.descontoBeneficios,
  base_inss: c.baseInss,
  inss: c.inss,
  base_irrf: c.baseIrrf,
  irrf: c.irrf,
  fgts: c.fgts,
  total_bruto: c.totalBruto,
  total_descontos: c.totalDescontos,
  valor_liquido: c.valorLiquido,
  status: 'calculada',
  tabelas_vigentes_json: JSON.stringify(c.tabelasVigentes),
  composicao_json: JSON.stringify({
    aliquotaInss: c.aliquotaInss,
    valorHora: c.valorHora,
    descontoFaltas: c.descontoFaltas,
    totalBeneficios: c.totalBeneficios,
    descontoBeneficios: c.descontoBeneficios,
  }),
  calculado_por: calculadoPor,
  data_calculo: new Date().toISOString(),
})

/** Persiste (idempotente por colaborador+ano+mes) e relê o registro gravado. */
export async function persistirFolhaCalculo(
  entrada: { id: string; nome: string; ano: number; mes: number },
  composicao: FolhaComposicao,
  calculadoPor = 'tela-folha',
): Promise<FolhaCalculoRegistro> {
  const payload = toRecord(
    entrada.id,
    entrada.nome,
    entrada.ano,
    entrada.mes,
    composicao,
    calculadoPor,
  )
  const existentes = await pb.collection('folha_calculo').getFullList<{ id: string }>({
    filter: `colaborador = '${entrada.id}' && ano = ${entrada.ano} && mes = ${entrada.mes}`,
  })
  let id: string
  if (existentes.length > 0) {
    id = existentes[0].id
    await pb.collection('folha_calculo').update(id, payload)
  } else {
    const criado = await pb.collection('folha_calculo').create<{ id: string }>(payload)
    id = criado.id
  }
  const relido = await pb.collection('folha_calculo').getOne<
    {
      id: string
      colaborador: string
      nome_colaborador: string
      ano: number
      mes: number
      status: string
      calculado_por: string
      data_calculo: string
    } & Record<string, unknown>
  >(id)
  return {
    ...composicao,
    id: relido.id,
    colaborador: relido.colaborador,
    nomeColaborador: relido.nome_colaborador,
    ano: relido.ano,
    mes: relido.mes,
    status: relido.status === 'calculada' ? 'calculada' : 'rascunho',
    calculadoPor: relido.calculado_por,
    dataCalculo: relido.data_calculo,
  }
}

/** Lista as folhas calculadas de uma competência. */
export async function listarFolhasCalculadas(
  ano: number,
  mes: number,
): Promise<FolhaCalculoRegistro[]> {
  const recs = await pb.collection('folha_calculo').getFullList<Record<string, unknown>>({
    filter: `ano = ${ano} && mes = ${mes}`,
    sort: 'nome_colaborador',
  })
  return recs.map((r) => {
    const c = (
      r.composicao_json ? (JSON.parse(String(r.composicao_json)) as Record<string, unknown>) : {}
    ) as {
      aliquotaInss?: number
      valorHora?: number
      descontoFaltas?: number
      totalBeneficios?: number
      descontoBeneficios?: number
    }
    return {
      id: String(r.id),
      colaborador: String(r.colaborador),
      nomeColaborador: String(r.nome_colaborador ?? ''),
      ano: Number(r.ano),
      mes: Number(r.mes),
      tipoContratacao: (String(r.tipo_contratacao) || 'CLT') as FolhaComposicao['tipoContratacao'],
      salarioBase: Number(r.salario_base ?? 0),
      valorHora: Number(c.valorHora ?? 0),
      minutosExtrasPagar: Number(r.minutos_extras_pagar ?? 0),
      minutosExtrasBanco: Number(r.minutos_extras_banco ?? 0),
      valorHorasExtras: Number(r.valor_horas_extras ?? 0),
      minutosFaltas: Number(r.minutos_faltas ?? 0),
      descontoFaltas: Number(c.descontoFaltas ?? 0),
      totalBeneficios: Number(c.totalBeneficios ?? 0),
      descontoBeneficios: Number(c.descontoBeneficios ?? 0),
      baseInss: Number(r.base_inss ?? 0),
      aliquotaInss: Number(c.aliquotaInss ?? 0),
      inss: Number(r.inss ?? 0),
      baseIrrf: Number(r.base_irrf ?? 0),
      irrf: Number(r.irrf ?? 0),
      fgts: Number(r.fgts ?? 0),
      totalBruto: Number(r.total_bruto ?? 0),
      totalDescontos: Number(r.total_descontos ?? 0),
      valorLiquido: Number(r.valor_liquido ?? 0),
      tabelasVigentes: (() => {
        try {
          const t = r.tabelas_vigentes_json
            ? (JSON.parse(String(r.tabelas_vigentes_json)) as {
                inss?: string
                irrf?: string
                fgts?: string
              })
            : {}
          return { inss: t.inss ?? '', irrf: t.irrf ?? '', fgts: t.fgts ?? '' }
        } catch {
          return { inss: '', irrf: '', fgts: '' }
        }
      })(),
      status: (String(r.status) === 'calculada' ? 'calculada' : 'rascunho') as
        | 'rascunho'
        | 'calculada',
      calculadoPor: String(r.calculado_por ?? ''),
      dataCalculo: String(r.data_calculo ?? ''),
    }
  })
}
