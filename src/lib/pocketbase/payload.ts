/**
 * Utilitários de sanitização de payload para chamadas de criação e atualização no PocketBase.
 *
 * Evita o erro HTTP 400 "Failed to create/update record" decorrente de:
 * - Campos relation recebendo "" ou 'none' em vez de null
 * - Campos date recebendo "" ou string parcial em vez de null ou formato UTC completo
 * - Campos texto opcionais vazios recebendo "" em vez de null
 */

/**
 * Sanitiza valores para campos relacionais (Foreign Keys / Relations do PocketBase).
 * Se o valor for nulo, indefinido, vazio, apenas espaços ou 'none', retorna null.
 * Caso contrário, retorna o id trimmed.
 */
export function sanitizeRelation(val: unknown): string | null {
  if (val === null || val === undefined) return null
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  if (
    !trimmed ||
    trimmed.toLowerCase() === 'none' ||
    trimmed === 'undefined' ||
    trimmed === 'null'
  ) {
    return null
  }
  return trimmed
}

/**
 * Sanitiza valores para campos do tipo Date do PocketBase.
 * Aceita:
 * - "" / null / undefined -> null
 * - "YYYY-MM-DD" -> completa para "YYYY-MM-DD 00:00:00.000Z" (ou formato ISO aceito)
 * - ISO string com data e hora -> normaliza para formato aceito pelo PocketBase
 * Se for inválido, retorna null.
 */
export function sanitizeDate(val: unknown): string | null {
  if (val === null || val === undefined) return null
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  if (!trimmed) return null

  // Apenas a data YYYY-MM-DD (10 chars)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed} 00:00:00.000Z`
  }

  // YYYY-MM-DDTHH:mm ou YYYY-MM-DDTHH:mm:ss...
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(trimmed)) {
    try {
      const parsed = new Date(trimmed)
      if (!isNaN(parsed.getTime())) {
        const ymd = trimmed.slice(0, 10)
        // Se veio só a data ou com tempo, retornar formato compatível com PocketBase
        return `${ymd} 00:00:00.000Z`
      }
    } catch {
      return null
    }
  }

  return null
}

/**
 * Sanitiza valores de texto opcionais:
 * - Vazio ou apenas whitespace -> null
 * - String com conteúdo -> trimmed
 */
export function sanitizeText(val: unknown): string | null {
  if (val === null || val === undefined) return null
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}
