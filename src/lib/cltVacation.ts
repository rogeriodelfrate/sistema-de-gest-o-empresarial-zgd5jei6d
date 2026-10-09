export interface CltVacationCalc {
  admissao: Date
  // Período aquisitivo atual
  periodoAquisitivoInicio: string // YYYY-MM-DD
  periodoAquisitivoFim: string // YYYY-MM-DD
  // Prazo limite para o gozo (12 meses após o fim do período aquisitivo)
  prazoLimiteGozo: string // YYYY-MM-DD
  diasRestantesParaLimite: number
  isVencido: boolean
  isAlertaProximo: boolean // dentro de 60 dias do vencimento
  periodosCompletados: number
}

function pad(n: number): string {
  return n.toString().padStart(2, '0')
}

export function formatDateToYMD(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseYMDToDate(str: string): Date | null {
  if (!str) return null
  const parts = str.split('T')[0].split('-')
  if (parts.length < 3) return null
  const y = parseInt(parts[0], 10)
  const m = parseInt(parts[1], 10) - 1
  const d = parseInt(parts[2], 10)
  return new Date(y, m, d, 12, 0, 0)
}

/**
 * Calcula o controle de férias conforme CLT:
 * - A cada 12 meses de trabalho (período aquisitivo), o empregado adquire direito a férias.
 * - O gozo deve ocorrer nos 12 meses subsequentes (período concessivo).
 * - Portanto, o prazo-limite de gozo do 1º período é de 24 meses a partir da admissão
 *   (12 meses de aquisição + 12 meses para gozo).
 * Esta função projeta o período concessivo atual pendente com base na data de hoje.
 */
export function calculateCltVacation(
  admissaoStr?: string,
  referenceDate: Date = new Date(),
): CltVacationCalc | null {
  if (!admissaoStr) return null
  const adm = parseYMDToDate(admissaoStr)
  if (!adm || isNaN(adm.getTime())) return null

  // Quantos anos completos desde a admissão
  let completedCycles = referenceDate.getFullYear() - adm.getFullYear()
  const mDiff = referenceDate.getMonth() - adm.getMonth()
  const dDiff = referenceDate.getDate() - adm.getDate()

  if (mDiff < 0 || (mDiff === 0 && dDiff < 0)) {
    completedCycles--
  }
  if (completedCycles < 0) completedCycles = 0

  // Período aquisitivo atual relevante:
  // Se completedCycles === 0, o 1º período aquisitivo está em andamento ou acabou de iniciar.
  // Início do ciclo: admissao + completedCycles anos
  // Fim do período aquisitivo: admissao + (completedCycles + 1) anos
  // Prazo limite de gozo: fim do aquisitivo + 1 ano
  const inicioAquisitivo = new Date(adm)
  inicioAquisitivo.setFullYear(adm.getFullYear() + completedCycles)

  const fimAquisitivo = new Date(adm)
  fimAquisitivo.setFullYear(adm.getFullYear() + completedCycles + 1)
  // Subtrai 1 dia para o fim exato do período (ex: 01/01 a 31/12)
  fimAquisitivo.setDate(fimAquisitivo.getDate() - 1)

  // Prazo limite de gozo (concessivo): 1 ano a contar do fim do período aquisitivo
  const limiteGozo = new Date(fimAquisitivo)
  limiteGozo.setFullYear(limiteGozo.getFullYear() + 1)

  const diffMs = limiteGozo.getTime() - referenceDate.getTime()
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

  return {
    admissao: adm,
    periodoAquisitivoInicio: formatDateToYMD(inicioAquisitivo),
    periodoAquisitivoFim: formatDateToYMD(fimAquisitivo),
    prazoLimiteGozo: formatDateToYMD(limiteGozo),
    diasRestantesParaLimite: diffDays,
    isVencido: diffDays < 0,
    isAlertaProximo: diffDays >= 0 && diffDays <= 60,
    periodosCompletados: completedCycles,
  }
}
