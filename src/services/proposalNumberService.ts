import pb from '@/lib/pocketbase/client'

/**
 * Incrementa versão no padrão semântico: 1.0 -> 1.1 -> 1.2 ...
 * Se vier string inválida, garante fallback para "1.1".
 */
export function incrementVersion(currentVersion?: string | null): string {
  if (!currentVersion || typeof currentVersion !== 'string') {
    return '1.1'
  }
  const clean = currentVersion.trim().replace(/^v(er)?\.?\s*/i, '')
  const parts = clean.split('.')
  if (parts.length >= 2) {
    const major = parseInt(parts[0], 10) || 1
    const minor = parseInt(parts[1], 10) || 0
    return `${major}.${minor + 1}`
  }
  const num = parseInt(clean, 10)
  if (!Number.isNaN(num)) {
    return `1.${num + 1}`
  }
  return '1.1'
}

/**
 * Retorna os 2 últimos dígitos do ano corrente (ex: 2026 -> "26", 2027 -> "27").
 */
export function getCurrentYearSuffix(referenceDate: Date = new Date()): string {
  const fullYear = referenceDate.getFullYear()
  return String(fullYear).slice(-2)
}

/**
 * Garante que o número seja exibido com o sufixo /AA na interface e documentos.
 * Se o número já tiver /AA (ex: "001/26", "PRP-258/26"), mantém ou formata de forma limpa.
 * Se for antigo e não tiver /AA (ex: "PRP-000000260" ou "392"), anexa o sufixo do ano corrente.
 */
export function formatProposalNumberDisplay(
  numStr?: string | null,
  fallbackYearSuffix: string = getCurrentYearSuffix(),
): string {
  if (!numStr || !numStr.trim()) return `001/${fallbackYearSuffix}`

  const trimmed = numStr.trim()
  if (trimmed.includes('/')) {
    return trimmed
  }

  // Se não tem barra, anexa o /AA do ano corrente
  return `${trimmed}/${fallbackYearSuffix}`
}

/**
 * Formata o número da proposta com a versão para exibição amigável e documentos.
 * Ex: 001/26 · ver 1.1
 * Se versao for 1.0 ou vazia, exibe apenas o número com o sufixo do ano.
 */
export function formatProposalCode(numero?: string | null, versao?: string | null): string {
  const num = formatProposalNumberDisplay(numero)
  const ver = (versao || '').trim().replace(/^v(er)?\.?\s*/i, '')
  if (!ver || ver === '1.0' || ver === '1') {
    return num
  }
  return `${num} · ver ${ver}`
}

export interface ParsedProposalNumber {
  raw: string
  prefix: string
  seq: number
  year: number
  yearSuffix: string
  hasYearSuffix: boolean
}

/**
 * Analisa uma string de número de proposta e extrai prefixo, sequencial e ano.
 * Formatos suportados:
 * - "001/26", "258/26", "000259/26", "PRP-258/26", "PRP-000259/26", "PRO-124/26"
 * - "PRP-392", "392", "PRP-001" (sem sufixo de ano -> herda defaultYear)
 * Retorna null se a string for vazia.
 */
export function parseProposalNumber(
  numStr?: string | null,
  defaultYear?: number | string,
): ParsedProposalNumber | null {
  if (!numStr || typeof numStr !== 'string') {
    return null
  }

  const raw = numStr.trim()
  if (!raw) {
    return null
  }

  const currentYearNum = parseInt(getCurrentYearSuffix(), 10)
  const fallbackYearNum =
    defaultYear !== undefined
      ? typeof defaultYear === 'number'
        ? defaultYear
        : parseInt(String(defaultYear).slice(-2), 10)
      : currentYearNum

  // Caso 1: tem barra com ano no final (ex: "001/26", "PRP-258/26", "PRO-124/2026")
  const slashMatch = raw.match(/^(.*?)\/(\d{2,4})$/)
  if (slashMatch) {
    const beforeSlash = slashMatch[1].trim()
    const rawYear = slashMatch[2]
    const year2Digits = parseInt(rawYear.slice(-2), 10)
    const yearSuffix = String(year2Digits).padStart(2, '0')

    // Extrai prefixo e número antes da barra
    const prefixMatch = beforeSlash.match(/^([A-Za-z]+)[-_]?(.*)$/)
    const prefix = prefixMatch ? prefixMatch[1].toUpperCase() : ''
    const numberPart = prefixMatch ? prefixMatch[2] : beforeSlash
    const digitsMatch = numberPart.match(/\d+/)
    const seq = digitsMatch ? parseInt(digitsMatch[0], 10) : 0

    return {
      raw,
      prefix,
      seq,
      year: year2Digits,
      yearSuffix,
      hasYearSuffix: true,
    }
  }

  // Caso 2: sem barra com ano (formato legado: "PRP-001", "392", "PRO-124")
  const prefixMatch = raw.match(/^([A-Za-z]+)[-_]?(.*)$/)
  const prefix = prefixMatch ? prefixMatch[1].toUpperCase() : ''
  const numberPart = prefixMatch ? prefixMatch[2] : raw
  const digitsMatch = numberPart.match(/\d+/)
  const seq = digitsMatch ? parseInt(digitsMatch[0], 10) : 0
  const yearSuffix = String(fallbackYearNum).padStart(2, '0')

  return {
    raw,
    prefix,
    seq,
    year: fallbackYearNum,
    yearSuffix,
    hasYearSuffix: false,
  }
}

/**
 * Extrai o sequencial numérico de uma proposta para retrocompatibilidade
 */
export function extractProposalNumber(numStr?: string | null): number {
  const parsed = parseProposalNumber(numStr)
  return parsed ? parsed.seq : 0
}

/**
 * Formata um número sequencial e ano no padrão "NNN/AA" (ex: 1, "26" -> "001/26" ou com prefixo)
 */
export function formatProposalNumber(
  seq: number,
  yearSuffix: string = getCurrentYearSuffix(),
  prefix: string = '',
): string {
  const padDigits = Math.max(3, String(seq).length)
  const padded = String(seq).padStart(padDigits, '0')
  const base = `${padded}/${yearSuffix}`
  return prefix ? `${prefix}-${base}` : base
}

/**
 * Calcula o próximo número de proposta dado um conjunto de números existentes.
 * Lógica pura e testável isolada do banco:
 * 1. Filtra propostas que pertencem ao ano alvo (targetYearSuffix).
 *    - Propostas com /AA cujo ano == targetYear
 *    - Propostas SEM /AA contam como do ano corrente para achar o maior
 * 2. Encontra o maior sequencial desse ano.
 * 3. Próximo = maior sequencial + 1.
 *    - Primeira proposta de um ano novo sem propostas anteriores = 001/AA (ex: 001/27).
 *    - Preserva o prefixo se especificado (ex: "PRP-001/27" ou "001/27").
 */
export function calculateNextProposalNumber(
  existingNumbers: string[],
  options?: {
    referenceDate?: Date
    prefix?: string
    targetYear?: number | string
  },
): string {
  const refDate = options?.referenceDate || new Date()
  const targetYearStr =
    options?.targetYear !== undefined
      ? String(options.targetYear).padStart(2, '0').slice(-2)
      : getCurrentYearSuffix(refDate)
  const targetYearNum = parseInt(targetYearStr, 10)
  const prefix = options?.prefix !== undefined ? options.prefix : ''

  let maxSeq = 0
  let maxDigits = 3

  for (const num of existingNumbers) {
    if (!num) continue
    const parsed = parseProposalNumber(num, targetYearNum)
    if (!parsed) continue

    // Pertence ao ano alvo se:
    // - parsed.year === targetYearNum
    // - OU se não tem sufixo de ano e o targetYear é o ano corrente
    const isTargetYear = parsed.year === targetYearNum

    if (isTargetYear) {
      if (parsed.seq > maxSeq) {
        maxSeq = parsed.seq
        const digitsStr = String(parsed.seq)
        if (digitsStr.length > maxDigits) {
          maxDigits = digitsStr.length
        }
      }
    }
  }

  const nextSeq = maxSeq + 1
  const padded = String(nextSeq).padStart(maxDigits, '0')
  const base = `${padded}/${targetYearStr}`
  return prefix ? `${prefix}-${base}` : base
}

/**
 * Gera o próximo número de proposta sequencial com base no MAIOR número já usado
 * no banco de dados DO ANO CORRENTE + 1, no padrão NNN/AA (ex: 001/26, 001/27).
 * Suporta assinatura sobrecarregada para compatibilidade:
 * - getNextProposalNumber() -> "001/26"
 * - getNextProposalNumber(new Date('2027-01-01')) -> "001/27"
 * - getNextProposalNumber(prefix, year) -> ex: "PRP-001/27" ou "001/27"
 */
export async function getNextProposalNumber(
  arg1?: Date | string,
  arg2?: number | string,
): Promise<string> {
  let refDate = new Date()
  let prefix = ''
  let targetYear: number | string | undefined = undefined

  if (arg1 instanceof Date) {
    refDate = arg1
  } else if (typeof arg1 === 'string') {
    if (arg1.includes('-') && !Number.isNaN(Date.parse(arg1))) {
      refDate = new Date(arg1)
    } else {
      prefix = arg1
    }
  }

  if (arg2 !== undefined) {
    targetYear = arg2
  }

  const targetYearStr =
    targetYear !== undefined
      ? String(targetYear).padStart(2, '0').slice(-2)
      : getCurrentYearSuffix(refDate)

  try {
    const list = await pb.collection('proposals').getFullList<{ numero: string }>({
      filter: 'status != "Descartada"',
      fields: 'numero',
    })

    const numbers = list.map((item) => item.numero).filter(Boolean)
    return calculateNextProposalNumber(numbers, {
      referenceDate: refDate,
      prefix,
      targetYear: targetYearStr,
    })
  } catch (err) {
    console.error('Erro ao calcular próximo número de proposta:', err)
    const base = `001/${targetYearStr}`
    return prefix ? `${prefix}-${base}` : base
  }
}

/**
 * Normaliza um número de proposta para comparação sem case/espaços.
 */
function normalizeForComparison(num: string): string {
  return num.trim().toLowerCase()
}

/**
 * Verifica se já existe outra proposta com o mesmo número (evitar conflitos acidentais).
 * Suporta checagem flexível: compara número exato e também versões equivalentes
 * com/sem sufixo do ano corrente caso o usuário digite sem barra.
 */
export async function checkProposalNumberConflict(
  numero: string,
  excludeProposalId?: string,
  referenceDate: Date = new Date(),
): Promise<boolean> {
  if (!numero || !numero.trim()) return false
  try {
    const cleanNum = numero.trim()
    const targetYear = getCurrentYearSuffix(referenceDate)

    // Buscar propostas existentes (descartadas não contam como conflito)
    const baseFilter = `status != "Descartada"`
    const filter = excludeProposalId ? `${baseFilter} && id != "${excludeProposalId}"` : baseFilter
    const list = await pb.collection('proposals').getFullList<{ id: string; numero: string }>({
      filter,
      fields: 'id,numero',
    })

    const candidateNorm = normalizeForComparison(cleanNum)
    const candidateWithYear = cleanNum.includes('/')
      ? candidateNorm
      : normalizeForComparison(`${cleanNum}/${targetYear}`)

    for (const item of list) {
      if (!item.numero) continue
      const itemNorm = normalizeForComparison(item.numero)
      const itemWithYear = item.numero.includes('/')
        ? itemNorm
        : normalizeForComparison(`${item.numero}/${targetYear}`)

      if (
        itemNorm === candidateNorm ||
        itemWithYear === candidateWithYear ||
        itemNorm === candidateWithYear ||
        itemWithYear === candidateNorm
      ) {
        return true
      }
    }

    return false
  } catch (_) {
    return false
  }
}
