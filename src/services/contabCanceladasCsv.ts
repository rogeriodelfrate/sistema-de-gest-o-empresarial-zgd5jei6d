/**
 * Exportação CSV pt-BR do Resumo de Contabilidade (mês selecionado).
 *
 * Formato pedido pelo usuário (padrão Excel pt-BR):
 *   - separador ";" e decimais com vírgula (4116,00), abre direto no Excel;
 *   - linha 1: título com a competência;
 *   - linha 2: totais do período (autorizadas somam; canceladas NÃO somam);
 *   - coluna "Situação" ENTRE Tipo (D) e Valor (E): autorizada / manual /
 *     cancelada (v0.0.1017) — mesma posição no .xlsx;
 *   - seção "NOTAS AUTORIZADAS (somam ao faturamento)" com cabeçalho próprio;
 *   - seção "NOTAS MANUAIS (somam ao faturamento)" — lançamentos emitidos fora
 *     do sistema, na MESMA ordem numérica única do Card 2 e do Excel;
 *   - seção "NOTAS CANCELADAS (não somam)" com coluna extra de motivo;
 *   - coluna Tipo sempre por extenso: Serviço / Produto / Serviço + Produto.
 */

export interface ContabCsvLinha {
  numero: string
  data: string // YYYY-MM-DD ou ''
  cliente: string
  /** 'produto' | 'servico' — código interno; o CSV mostra por extenso */
  tipo?: 'produto' | 'servico'
  /** true quando a nota é bipartida (produto + serviço) */
  bipartida?: boolean
  valor: number
  situacao: string
  motivo: string
}

export interface ContabCsvMes {
  competencia: string // "2026-11"
  label: string // "Novembro/2026"
  autorizadas: ContabCsvLinha[]
  canceladas: ContabCsvLinha[]
  /**
   * 'Operação Não Realizada' (MEDCOF 24694/24696/24699) — seção própria,
   * FORA de todos os totais (v0.0.1010).
   */
  operacaoNaoRealizada?: ContabCsvLinha[]
  /** Lançamentos manuais (emitidas fora do sistema) — SOMAM ao faturamento uma única vez */
  manuais?: ContabCsvLinha[]
}

const escapeCell = (v: string): string => {
  const s = (v ?? '').toString().replace(/\r?\n/g, ' ').trim()
  if (s.includes(';') || s.includes('"')) return `"${s.replace(/"/g, '""')}"`
  return s
}

const fmtData = (iso: string): string => {
  if (!iso) return ''
  const only = iso.split(' ')[0].split('T')[0]
  const parts = only.split('-')
  if (parts.length !== 3) return only
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

/** 4116 -> "4.116,00" (separador de milhar + vírgula decimal) */
export const fmtValorPtBr = (v: number): string => {
  const n = Number.isFinite(v) ? v : 0
  const [inteira, decimal] = Math.abs(n).toFixed(2).split('.')
  const milhar = inteira.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${n < 0 ? '-' : ''}${milhar},${decimal}`
}

/** Tipo por extenso — nunca código interno ("servico") */
export const tipoLegivel = (linha: Pick<ContabCsvLinha, 'tipo' | 'bipartida'>): string => {
  if (linha.bipartida) return 'Serviço + Produto'
  if (linha.tipo === 'produto') return 'Produto'
  if (linha.tipo === 'servico') return 'Serviço'
  return 'Não informado'
}

/**
 * Situação NORMALIZADA da linha para a coluna "Situação" (v0.0.1017): sempre
 * um dos três valores — autorizada / manual / cancelada — independente do
 * texto livre que o chamador gravou em `situacao` ("Lançamento manual",
 * "Operação Não Realizada" etc.). ONR entra como cancelada (não soma).
 */
export const situacaoLegivel = (
  linha: Pick<ContabCsvLinha, 'situacao'>,
  cancelada: boolean,
): string => {
  const s = (linha.situacao || '').toLowerCase()
  if (s.includes('manual')) return 'manual'
  if (cancelada || s.includes('cancel') || s.includes('não realizada')) return 'cancelada'
  return 'autorizada'
}

const HEAD_AUTORIZADAS = 'Número;Data emissão;Cliente;Tipo;Situação;Valor (R$);Status'
const HEAD_CANCELADAS =
  'Número;Data emissão;Cliente;Tipo;Situação;Valor (R$);Status;Motivo do cancelamento'

const linhaAutorizada = (l: ContabCsvLinha): string =>
  [
    escapeCell(l.numero || '(sem número)'),
    fmtData(l.data),
    escapeCell(l.cliente),
    tipoLegivel(l),
    situacaoLegivel(l, false),
    fmtValorPtBr(l.valor),
    escapeCell(l.situacao || 'Autorizada'),
  ].join(';')

const linhaCancelada = (l: ContabCsvLinha): string =>
  [
    escapeCell(l.numero || '(sem número)'),
    fmtData(l.data),
    escapeCell(l.cliente),
    tipoLegivel(l),
    situacaoLegivel(l, true),
    fmtValorPtBr(l.valor),
    escapeCell(l.situacao || 'Cancelada'),
    escapeCell(l.motivo || '(sem motivo registrado)'),
  ].join(';')

const somar = (linhas: ContabCsvLinha[]): number =>
  linhas.reduce((acc, l) => acc + (Number.isFinite(l.valor) ? l.valor : 0), 0)

export const buildContabCsv = (mes: ContabCsvMes): string => {
  const lines: string[] = []

  // Linha 1 — título com a competência do seletor
  lines.push(`Contabilidade — Competência ${mes.label}`)

  // Linha 2 — totais do período (canceladas NÃO somam)
  const totalAut = somar(mes.autorizadas)
  lines.push(
    `Total autorizadas: R$ ${fmtValorPtBr(totalAut)} | Qtde autorizadas: ${mes.autorizadas.length}` +
      ` | Total canceladas: R$ ${fmtValorPtBr(somar(mes.canceladas))} | Qtde canceladas: ${mes.canceladas.length}`,
  )
  lines.push('')

  // Seção 1 — autorizadas (somam)
  lines.push('=== NOTAS AUTORIZADAS (somam ao faturamento) ===')
  lines.push(HEAD_AUTORIZADAS)
  if (mes.autorizadas.length === 0) {
    lines.push('(nenhuma nota no período)')
  } else {
    for (const l of mes.autorizadas) lines.push(linhaAutorizada(l))
    lines.push(`TOTAL AUTORIZADAS; ; ; ; ;${fmtValorPtBr(totalAut)}; `)
  }
  lines.push('')

  // Seção 1b — manuais (somam ao faturamento UMA única vez, na MESMA ordem
  // numérica única em que chegam — v0.0.1014)
  const manuais = mes.manuais ?? []
  if (manuais.length > 0) {
    lines.push('=== NOTAS MANUAIS (somam ao faturamento) ===')
    lines.push(HEAD_AUTORIZADAS)
    for (const l of manuais) lines.push(linhaAutorizada(l))
    lines.push(`TOTAL NOTAS MANUAIS; ; ; ; ;${fmtValorPtBr(somar(manuais))}; `)
    lines.push('')
  }

  // Seção 2 — Operação Não Realizada (não somam)
  if ((mes.operacaoNaoRealizada?.length ?? 0) > 0) {
    lines.push('=== OPERAÇÃO NÃO REALIZADA (não somam) ===')
    lines.push(HEAD_CANCELADAS)
    for (const l of mes.operacaoNaoRealizada ?? []) lines.push(linhaCancelada(l))
    lines.push(
      `TOTAL OPERAÇÃO NÃO REALIZADA (não somam); ; ; ; ;${fmtValorPtBr(somar(mes.operacaoNaoRealizada ?? []))}; ; `,
    )
    lines.push('')
  }

  // Seção 2 — canceladas (não somam)
  lines.push('=== NOTAS CANCELADAS (não somam) ===')
  lines.push(HEAD_CANCELADAS)
  if (mes.canceladas.length === 0) {
    lines.push('(nenhuma nota no período)')
  } else {
    for (const l of mes.canceladas) lines.push(linhaCancelada(l))
    lines.push(`TOTAL CANCELADAS (não somam); ; ; ; ;${fmtValorPtBr(somar(mes.canceladas))}; ; `)
  }

  return lines.join('\r\n')
}

export const downloadCsvPtBr = (filename: string, content: string): void => {
  // BOM para o Excel reconhecer acentuação em pt-BR
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
