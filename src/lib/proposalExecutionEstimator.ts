// Utilitários de cálculo e estimativa de tempo de execução e estrutura de equipe

export interface ServiceExecutionStructureSummary {
  totalHoras: number
  formatado: string // Ex: "12h 30min" ou "4h"
  totalEngenheirosPonderado: number
  totalTecnicosPonderado: number
  totalAuxiliaresPonderado: number
  estruturaDescritiva: string // Ex: "1 técnico + 1 auxiliar" ou "2 técnicos, 1 auxiliar"
  itensComTempoContabilizados: number
}

// Analisa a string de estrutura de execução de um serviço
export function parseEstruturaExecucao(estrutura?: string): {
  engenheiros: number
  tecnicos: number
  auxiliares: number
} {
  if (!estrutura) {
    return { engenheiros: 0, tecnicos: 1, auxiliares: 0 } // Padrão se omitido
  }
  const str = estrutura.toLowerCase()
  let engenheiros = 0
  let tecnicos = 0
  let auxiliares = 0

  if (str.includes('1 engenheiro + 2 técnicos + 2 auxiliares')) {
    return { engenheiros: 1, tecnicos: 2, auxiliares: 2 }
  }
  if (str.includes('1 engenheiro + 1 técnico')) {
    return { engenheiros: 1, tecnicos: 1, auxiliares: 0 }
  }
  if (str.includes('1 engenheiro')) {
    return { engenheiros: 1, tecnicos: 0, auxiliares: 0 }
  }
  if (str.includes('2 técnicos + 2 auxiliares')) {
    return { engenheiros: 0, tecnicos: 2, auxiliares: 2 }
  }
  if (str.includes('1 técnico + 2 auxiliares')) {
    return { engenheiros: 0, tecnicos: 1, auxiliares: 2 }
  }
  if (str.includes('2 técnicos')) {
    return { engenheiros: 0, tecnicos: 2, auxiliares: 0 }
  }
  if (str.includes('1 técnico + 1 auxiliar')) {
    return { engenheiros: 0, tecnicos: 1, auxiliares: 1 }
  }
  if (str.includes('1 técnico')) {
    return { engenheiros: 0, tecnicos: 1, auxiliares: 0 }
  }

  // Fallback com regex genérico
  const engMatch = str.match(/(\d+)\s*eng/i)
  if (engMatch) engenheiros = parseInt(engMatch[1], 10) || 0

  const tecMatch = str.match(/(\d+)\s*t[ée]c/i)
  if (tecMatch) tecnicos = parseInt(tecMatch[1], 10) || 0

  const auxMatch = str.match(/(\d+)\s*aux/i)
  if (auxMatch) auxiliares = parseInt(auxMatch[1], 10) || 0

  if (engenheiros === 0 && tecnicos === 0 && auxiliares === 0) {
    tecnicos = 1
  }

  return { engenheiros, tecnicos, auxiliares }
}

// Formata horas decimais (ex: 1.5 -> "1h 30min", 0.75 -> "45min", 8 -> "8h")
export function formatHorasMinutos(horasDecimais: number): string {
  if (!horasDecimais || isNaN(horasDecimais) || horasDecimais <= 0) return '0h'
  const totalMinutos = Math.round(horasDecimais * 60)
  const h = Math.floor(totalMinutos / 60)
  const m = totalMinutos % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}

export interface ServiceItemForExecutionCalc {
  tipo: string // 'servico' | 'produto'
  quantidade: number
  produtoId?: string
  expand?: {
    produto?: {
      tempo_execucao_horas?: number
      estrutura_execucao?: string
    }
  }
  tempo_execucao_horas?: number
  estrutura_execucao?: string
}

// Calcula estimativa somada do tempo total de execução e estrutura de equipe sugerida
export function calculateExecutionEstimate(
  items: ServiceItemForExecutionCalc[],
  catalogProducts: Array<{
    id: string
    tempo_execucao_horas?: number
    estrutura_execucao?: string
  }> = [],
): ServiceExecutionStructureSummary {
  let totalHoras = 0
  let engPonderado = 0
  let tecPonderado = 0
  let auxPonderado = 0
  let itensComTempo = 0

  const catalogMap = new Map<
    string,
    { tempo_execucao_horas?: number; estrutura_execucao?: string }
  >()
  catalogProducts.forEach((p) => catalogMap.set(p.id, p))

  for (const it of items) {
    if (it.tipo !== 'servico') continue
    const qtd = Number(it.quantidade) || 0
    if (qtd <= 0) continue

    const prodCatalog = it.produtoId ? catalogMap.get(it.produtoId) : undefined
    const tempoUnitario = Number(
      it.tempo_execucao_horas ??
        it.expand?.produto?.tempo_execucao_horas ??
        prodCatalog?.tempo_execucao_horas ??
        0,
    )

    const estrutura =
      it.estrutura_execucao ||
      it.expand?.produto?.estrutura_execucao ||
      prodCatalog?.estrutura_execucao ||
      '1 técnico'

    if (tempoUnitario > 0) {
      itensComTempo += 1
      const totalItemHoras = qtd * tempoUnitario
      totalHoras += totalItemHoras

      const team = parseEstruturaExecucao(estrutura)
      engPonderado += team.engenheiros * qtd
      tecPonderado += team.tecnicos * qtd
      auxPonderado += team.auxiliares * qtd
    }
  }

  // Montar texto da estrutura descritiva sugerida
  const teamParts: string[] = []
  if (engPonderado > 0) {
    teamParts.push(`${engPonderado} ${engPonderado === 1 ? 'engenheiro' : 'engenheiros'}`)
  }
  if (tecPonderado > 0) {
    teamParts.push(`${tecPonderado} ${tecPonderado === 1 ? 'técnico' : 'técnicos'}`)
  }
  if (auxPonderado > 0) {
    teamParts.push(`${auxPonderado} ${auxPonderado === 1 ? 'auxiliar' : 'auxiliares'}`)
  }

  let estruturaDescritiva = teamParts.join(' + ')
  if (!estruturaDescritiva) {
    estruturaDescritiva = '1 técnico'
  }

  return {
    totalHoras: Math.round(totalHoras * 100) / 100,
    formatado: formatHorasMinutos(totalHoras),
    totalEngenheirosPonderado: engPonderado,
    totalTecnicosPonderado: tecPonderado,
    totalAuxiliaresPonderado: auxPonderado,
    estruturaDescritiva,
    itensComTempoContabilizados: itensComTempo,
  }
}
