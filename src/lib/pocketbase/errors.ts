import { ClientResponseError } from 'pocketbase'

export type FieldErrors = Record<string, string>

export function extractFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ClientResponseError)) return {}
  const data = error.response?.data
  if (!data || typeof data !== 'object') return {}
  const errors: FieldErrors = {}
  for (const [field, detail] of Object.entries(data)) {
    if (
      detail &&
      typeof detail === 'object' &&
      'message' in detail &&
      typeof (detail as { message: unknown }).message === 'string'
    ) {
      errors[field] = (detail as { message: string }).message
    }
  }
  return errors
}

export function getErrorMessage(error: unknown): string {
  if (!error) return 'Ocorreu um erro inesperado.'

  // Se tiver response.data ou response.message do PocketBase mesmo sem instanceof estrito
  const pbErr = error as any
  const fieldErrors = extractFieldErrors(error)
  const fieldEntries = Object.entries(fieldErrors)

  if (fieldEntries.length > 0) {
    const details = fieldEntries.map(([field, msg]) => `${field}: ${msg}`).join(' | ')
    return `Falha de validação: ${details}`
  }

  // Tentar extrair do pbErr.response?.data genérico
  if (pbErr?.response?.data && typeof pbErr.response.data === 'object') {
    const fallbackEntries = Object.entries(pbErr.response.data)
      .map(([k, v]: [string, any]) => {
        if (typeof v === 'string') return `${k}: ${v}`
        if (v && typeof v === 'object' && v.message) return `${k}: ${v.message}`
        return `${k}: ${JSON.stringify(v)}`
      })
      .filter(Boolean)
    if (fallbackEntries.length > 0) {
      return `Validação rejeitada: ${fallbackEntries.join(' | ')}`
    }
  }

  if (pbErr?.response?.message && typeof pbErr.response.message === 'string') {
    return pbErr.response.message
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  if (typeof pbErr?.message === 'string' && pbErr.message) {
    return pbErr.message
  }

  return 'Ocorreu um erro inesperado ao salvar no servidor.'
}
