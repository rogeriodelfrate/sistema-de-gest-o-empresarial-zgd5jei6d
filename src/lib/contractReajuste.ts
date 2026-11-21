// src/lib/contractReajuste.ts
// MÓDULO DE REAJUSTE DE CONTRATOS (Auditoria 2026-11, Item 2 — severidade ALTA).
// Fonte canônica da regra: painel Combinados, slug aviso-reajuste-contratos-ultimo-mes-vigencia
// (migration 1786695118000, categoria Contratos, ordem 45).
//
// COMPETÊNCIA (palavra do usuário, verbatim):
//   "o pagamento dos contratos refere-se sempre ao mês anterior. Então, em dezembro, os
//    clientes pagaram Novembro, de Janeiro, eles irão pagar Dezembro (ainda dentro da
//    vigência) e o reajuste será cobrado em Fevereiro, que é competência Janeiro."
//   ⇒ O reajuste entra com competência do PRIMEIRO mês do novo ciclo e é COBRADO no mês+1.
//
// AVISO (envio automático — pronto, NÃO ativo; sem e-mail real):
//   No último mês de emissão da vigência, o aviso é gerado com o TEXTO EXATO do usuário;
//   a alíquota/percentual é buscada automaticamente no último dia do mês final da vigência.
//
// Vale para TODOS os contratos (nada amarrado a contrato específico).
// Rigidez de DTO: sem `any`. Não altera funções validadas — módulo novo e isolado.

// ── Tipos (DTOs rígidos) ────────────────────────────────────────────────────────────
export interface ContratoReajusteInput {
  id?: string
  numero: string
  indice_reajuste: string
  periodo_reajuste: string
  data_inicio?: string
  data_fim?: string
  valor_mensal: number
  status?: string
}

export interface IndiceValor {
  indice: string
  percentual: number | null // percentual acumulado no período (%, ex.: 5.43 = 5,43%)
}

export interface OpcoesReajuste {
  /** Data-base do cálculo (competência do ciclo em andamento). Padrão: hoje. */
  hoje?: Date
  /** Percentual do índice (buscado automaticamente no último dia do mês final da vigência). */
  indice_valor: IndiceValor
}

export interface ReajusteCalculado {
  valido: boolean
  erros: string[]
  numero: string
  indice: string
  periodo: string
  percentual: number
  valor_atual: number
  valor_reajustado: number
  diferenca_mensal: number
  /** Competência do primeiro mês reajustado (ex.: '2027-01'). */
  competencia_primeiro_mes: string
  /** Mês em que o reajuste é cobrado (competência + 1; ex.: '2027-02'). */
  mes_cobranca: string
  mes_cobranca_label: string
  ultimo_mes_vigencia: string
  ultimo_mes_vigencia_label: string
  ciclos_completos: number
  /** Aviso do último mês de vigência (gerado quando a data-base cai nele; null fora dele). */
  aviso: AvisoReajuste | null
  /** Texto EXATO do usuário com índice e alíquota preenchidos (independente do mês). */
  texto_completo: string
}

export interface AvisoReajuste {
  numero: string
  indice: string
  percentual: number
  /** Texto EXATO do usuário, com o índice e a alíquota já substituídos. */
  texto: string
}

export interface ElegiveisReajuste {
  /** Contratos cujo próximo ciclo completa a data-base: reajuste com cobrança no mês+1. */
  para_reajustar_agora: ContratoReajusteInput[]
  /** Contratos no ÚLTIMO mês de emissão da vigência: gerar o aviso. */
  para_aviso_agora: ContratoReajusteInput[]
  /** Contratos elegíveis mas sem percentual do índice disponível. */
  sem_dados_indice: ContratoReajusteInput[]
  ciclos: Array<{
    numero: string
    meses_vigencia: number
    proximo_reajuste: string
  }>
}

// ── Internos puros (unit-testáveis) ─────────────────────────────────────────────────
export const MESES_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const

export const PLACEHOLDER_INDICE = '(colocar o índice do contrato)'

/**
 * TEXTO EXATO ditado pelo usuário (21/11):
 *  "Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo
 *   mês faremos o reajuste, pelo índice (colocar o índice do contrato)"
 *  + alíquota do reajuste buscada automaticamente no último dia do mês final da vigência.
 */
export function textoAvisoExato(indice: string, percentual: number): string {
  const pct = formatarPercentualBr(percentual)
  return `Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice ${indice}, no percentual de ${pct}%.`
}

function formatarPercentualBr(p: number): string {
  return p.toFixed(2).replace('.', ',')
}

/** Arredondamento canônico do projeto: centavo, metade para cima. */
export function arredondarCentavos(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100
}

export function parsePercentualBr(raw: string): number | null {
  const limpo = raw.trim().replace('%', '').replace(/\s/g, '').replace(',', '.')
  if (!limpo || !/^-?\d+(\.\d+)?$/.test(limpo)) return null
  const n = Number(limpo)
  return isFinite(n) ? n : null
}

/** Competência (ano, mês 1-12) de uma data — sempre em UTC, sem deslocamento de fuso. */
export function competenciaDe(d: Date): { ano: number; mes: number } {
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }
}

export function competenciaKey(c: { ano: number; mes: number }): string {
  return `${c.ano}-${String(c.mes).padStart(2, '0')}`
}

export function addMeses(c: { ano: number; mes: number }, n: number): { ano: number; mes: number } {
  const total = c.ano * 12 + (c.mes - 1) + n
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 }
}

export function subMeses(c: { ano: number; mes: number }, n: number): { ano: number; mes: number } {
  return addMeses(c, -n)
}

export function formatarMesPtBr(key: string): string {
  const [a, m] = key.split('-').map(Number)
  if (!a || !m || m < 1 || m > 12) return key
  return `${MESES_PT[m - 1]} de ${a}`
}

export function parseDataSegura(s: string | undefined): Date | null {
  if (!s) return null
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d
}

/** Último dia do mês (competência) — instante em que a alíquota é buscada automaticamente. */
export function ultimoDiaDoMes(c: { ano: number; mes: number }): Date {
  return new Date(Date.UTC(c.ano, c.mes, 0, 23, 59, 59))
}

const MESES_CICLO: Record<string, number> = {
  Anual: 12,
  Semestral: 6,
  Bienal: 24,
  Nenhum: 0,
}

export function mesesCiclo(periodo: string): number {
  return MESES_CICLO[periodo] ?? 0
}

/** Valor mensal vigente do contrato (locação mensal supera valor_mensal quando maior). */
export function valorMensalContrato(c: ContratoReajusteInput): number {
  return c.valor_mensal || 0
}

/** Último mês de vigência = competência da própria data_fim (data_fim 31/12 ⇒ último mês dez). */
export function ultimoMesVigenciaDe(
  dataFim: string | undefined,
): { ano: number; mes: number } | null {
  const df = parseDataSegura(dataFim)
  if (!df) return null
  return competenciaDe(df)
}

export function qtdMesesEntre(
  a: { ano: number; mes: number },
  b: { ano: number; mes: number },
): number {
  return b.ano * 12 + b.mes - (a.ano * 12 + a.mes)
}

/**
 * Próximo ciclo de reajuste ancorado no FIM da vigência (palavra do usuário, 21/11):
 *   • último mês de vigência = competência da data_fim (dez/2026 p/ data_fim 31/12/2026);
 *   • no último mês de vigência o cliente ainda paga o valor VIGENTE, referente ao mês
 *     anterior (jan/2027 paga dez/2026);
 *   • o REAJUSTE entra como competência no MÊS SEGUINTE à vigência (jan/2027) e é
 *     COBRADO no mês seguinte à competência (fev/2027) — "reajuste será cobrado em
 *     Fevereiro, que é competência Janeiro".
 */
export function calcularCiclos(
  dataFim: string | undefined,
  hoje: { ano: number; mes: number },
  meses: number,
): { qtdCiclosCompletos: number; competenciaPrimeiroMes: { ano: number; mes: number } | null } {
  const ultimoMesVig = ultimoMesVigenciaDe(dataFim)
  if (!ultimoMesVig || meses <= 0) return { qtdCiclosCompletos: 0, competenciaPrimeiroMes: null }
  const competencia1 = addMeses(ultimoMesVig, 1)
  const competencia1Abs = competencia1.ano * 12 + competencia1.mes
  const hojeAbs = hoje.ano * 12 + hoje.mes
  // Quantos ciclos de `meses` já iniciaram (competência 1º mês do ciclo <= hoje).
  const qtd = Math.floor((hojeAbs - competencia1Abs) / meses) + 1
  const qtdIniciados = Math.max(0, qtd)
  return {
    qtdCiclosCompletos: qtdIniciados,
    // qtd = 0 → o 1º ciclo ainda vai começar: competência = mês seguinte à vigência.
    competenciaPrimeiroMes: addMeses(competencia1, Math.max(0, qtdIniciados - 1) * meses),
  }
}

// ── Módulo principal ────────────────────────────────────────────────────────────────

/**
 * Calcula o reajuste de um contrato com a lógica de competência do usuário:
 *   • pagamentos referem-se sempre ao mês anterior;
 *   • no último mês de vigência o cliente ainda paga o valor VIGENTE;
 *   • o reajuste entra como competência no 1º mês do novo ciclo (mês seguinte à
 *     vigência) e é COBRADO no mês seguinte à competência.
 */
export function calcularReajuste(
  c: ContratoReajusteInput,
  opts: OpcoesReajuste,
): ReajusteCalculado {
  const erros: string[] = []
  const meses = mesesCiclo(c.periodo_reajuste)
  if (!meses) erros.push(`periodo_reajuste "${c.periodo_reajuste}" não gera reajuste`)
  const dataFim = parseDataSegura(c.data_fim)
  if (!dataFim)
    erros.push('contrato sem data_fim — não há último mês de vigência para ancorar o reajuste')
  const valorAtual = arredondarCentavos(valorMensalContrato(c))
  if (!(valorAtual > 0)) erros.push('valor mensal vigente ausente ou zerado')
  const pctBruto = opts.indice_valor.percentual
  if (pctBruto === null || pctBruto === undefined || !isFinite(pctBruto)) {
    erros.push(
      `sem percentual configurado para o índice ${opts.indice_valor.indice}` +
        (opts.indice_valor.indice === 'Fixo' ? ' ("Fixo" exige percentual)' : '') +
        ' — buscado automaticamente no último dia do mês final da vigência',
    )
  }
  if (erros.length) return baseInvalida(c, opts, erros)

  const hoje = competenciaDe(opts.hoje ?? new Date())
  const ultimoMesVig = ultimoMesVigenciaDe(c.data_fim)
  if (!ultimoMesVig) return baseInvalida(c, opts, ['contrato sem data_fim'])
  const { qtdCiclosCompletos, competenciaPrimeiroMes } = calcularCiclos(c.data_fim, hoje, meses)
  if (!competenciaPrimeiroMes) {
    return baseInvalida(c, opts, ['não foi possível determinar a competência do reajuste'])
  }

  // Cobrança no mês seguinte à competência (regra do usuário: "fevereiro, que é competência Janeiro").
  const mesCobranca = addMeses(competenciaPrimeiroMes, 1)

  const percentual = arredondarCentavos(pctBruto)
  const valorReajustado = arredondarCentavos(valorAtual * (1 + percentual / 100))
  const diferenca = arredondarCentavos(valorReajustado - valorAtual)

  const aviso =
    competenciaKey(hoje) === competenciaKey(ultimoMesVig)
      ? gerarAvisoReajuste(c, { indice_valor: opts.indice_valor })
      : null

  return {
    valido: true,
    erros: [],
    numero: c.numero,
    indice: opts.indice_valor.indice,
    periodo: c.periodo_reajuste,
    percentual,
    valor_atual: valorAtual,
    valor_reajustado: valorReajustado,
    diferenca_mensal: diferenca,
    competencia_primeiro_mes: competenciaKey(competenciaPrimeiroMes),
    mes_cobranca: competenciaKey(mesCobranca),
    mes_cobranca_label: formatarMesPtBr(competenciaKey(mesCobranca)),
    ultimo_mes_vigencia: competenciaKey(ultimoMesVig),
    ultimo_mes_vigencia_label: formatarMesPtBr(competenciaKey(ultimoMesVig)),
    ciclos_completos: qtdCiclosCompletos,
    aviso,
    texto_completo: montarTextoCompleto({
      numero: c.numero,
      indice: opts.indice_valor.indice,
      percentual,
      valorAtual,
      valorReajustado,
      competenciaPrimeiroMes,
      mesCobranca,
      ultimoMesVig,
    }),
  }
}

/** Gera o aviso do reajuste (texto EXATO do usuário + índice + alíquota). */
export function gerarAvisoReajuste(
  c: ContratoReajusteInput,
  opts: Pick<OpcoesReajuste, 'indice_valor'>,
): AvisoReajuste | null {
  const { indice, percentual } = opts.indice_valor
  if (!indice || percentual === null || percentual === undefined || !isFinite(percentual))
    return null
  return {
    numero: c.numero,
    indice,
    percentual: arredondarCentavos(percentual),
    texto: textoAvisoExato(indice, arredondarCentavos(percentual)),
  }
}

/** Varredura estrutural (vale para todos os contratos, nada amarrado a um específico). */
export function listarElegiveis(
  contratos: ContratoReajusteInput[],
  opts: { hoje?: Date; indice_valor: IndiceValor },
): ElegiveisReajuste {
  const hoje = competenciaDe(opts.hoje ?? new Date())
  const elegiveis = contratos.filter((c) => {
    if (c.status && c.status !== 'Ativo') return false
    if (!mesesCiclo(c.periodo_reajuste)) return false
    return Boolean(parseDataSegura(c.data_fim))
  })
  const idx = new Map<string, ContratoReajusteInput>()
  for (const c of elegiveis) idx.set(c.numero, c)

  const paraReajustar: ContratoReajusteInput[] = []
  const paraAviso: ContratoReajusteInput[] = []
  const ciclos: ElegiveisReajuste['ciclos'] = []

  for (const c of elegiveis) {
    const { qtdCiclosCompletos, competenciaPrimeiroMes } = calcularCiclos(
      c.data_fim,
      hoje,
      mesesCiclo(c.periodo_reajuste),
    )
    const ultimoMesVig = ultimoMesVigenciaDe(c.data_fim)
    if (ultimoMesVig && competenciaKey(ultimoMesVig) === competenciaKey(hoje)) paraAviso.push(c)
    if (qtdCiclosCompletos > 0 && competenciaPrimeiroMes) {
      paraReajustar.push(c)
      ciclos.push({
        numero: c.numero,
        meses_vigencia: mesesCiclo(c.periodo_reajuste),
        proximo_reajuste: competenciaKey(competenciaPrimeiroMes),
      })
    }
  }

  const semDados =
    opts.indice_valor.percentual === null || opts.indice_valor.percentual === undefined
      ? elegiveis
      : []
  return {
    para_reajustar_agora: paraReajustar,
    para_aviso_agora: paraAviso,
    sem_dados_indice: semDados,
    ciclos,
  }
}

// ── Auxiliares internos ─────────────────────────────────────────────────────────────
function baseInvalida(
  c: ContratoReajusteInput,
  opts: OpcoesReajuste,
  erros: string[],
): ReajusteCalculado {
  return {
    valido: false,
    erros,
    numero: c.numero,
    indice: opts.indice_valor.indice,
    periodo: c.periodo_reajuste,
    percentual: 0,
    valor_atual: 0,
    valor_reajustado: 0,
    diferenca_mensal: 0,
    competencia_primeiro_mes: '',
    mes_cobranca: '',
    mes_cobranca_label: '',
    ultimo_mes_vigencia: '',
    ultimo_mes_vigencia_label: '',
    ciclos_completos: 0,
    aviso: null,
    texto_completo: '',
  }
}

function montarTextoCompleto(args: {
  numero: string
  indice: string
  percentual: number
  valorAtual: number
  valorReajustado: number
  competenciaPrimeiroMes: { ano: number; mes: number }
  mesCobranca: { ano: number; mes: number }
  ultimoMesVig: { ano: number; mes: number }
}): string {
  const pct = formatarPercentualBr(args.percentual)
  const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
  return [
    textoAvisoExato(args.indice, args.percentual),
    `Alíquota aplicada: ${pct}% (buscada automaticamente em ${formatarMesPtBr(competenciaKey(args.ultimoMesVig))}, último dia do mês final da vigência).`,
    `Contrato: ${args.numero}`,
    `Valor atual: ${brl(args.valorAtual)} → Valor reajustado: ${brl(args.valorReajustado)}`,
    `Competência: ${formatarMesPtBr(competenciaKey(args.competenciaPrimeiroMes))} (pagamento refere-se sempre ao mês anterior)`,
    `Cobrança: ${formatarMesPtBr(competenciaKey(args.mesCobranca))}`,
  ].join('\n')
}

// Ganchos para testes unitários (não fazem parte da API pública do módulo).
export const __internals = {
  arredondarCentavos,
  parsePercentualBr,
  formatarMesPtBr,
  competenciaDe,
  ultimoDiaDoMes,
  ultimoMesVigenciaDe,
}
