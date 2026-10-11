import { ClientResponseError } from 'pocketbase'

export type FieldErrors = Record<string, string>

export function extractFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ClientResponseError)) return {}
  const data = error.response?.data
  if (!data || typeof data !== 'object') return {}
  const errors: FieldErrors = {}

  // Suporte a data no formato { [campo]: { message: string, code?: string } }
  // ou { [campo]: string } ou { [campo]: Array<{ message: string }> }
  for (const [field, detail] of Object.entries(data)) {
    if (!detail) continue
    if (typeof detail === 'string') {
      errors[field] = detail
    } else if (
      typeof detail === 'object' &&
      'message' in detail &&
      typeof (detail as { message: unknown }).message === 'string'
    ) {
      errors[field] = (detail as { message: string }).message
    } else if (Array.isArray(detail)) {
      const msgs = detail
        .map((d) =>
          typeof d === 'string'
            ? d
            : d && typeof d === 'object' && 'message' in d
              ? String(d.message)
              : '',
        )
        .filter(Boolean)
      if (msgs.length > 0) {
        errors[field] = msgs.join('; ')
      }
    }
  }
  return errors
}

export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ClientResponseError)) {
    return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.'
  }

  const fieldErrors = extractFieldErrors(error)
  const entries = Object.entries(fieldErrors)

  if (entries.length > 0) {
    return entries.map(([field, msg]) => `${field}: ${msg}`).join(' | ')
  }

  // Se o servidor respondeu apenas a mensagem genérica "Failed to create record." ou similar,
  // registrar no console os detalhes para auditoria e diagnóstico exato
  console.error('[PocketBase Error Diagnostic]', {
    url: error.url,
    status: error.status,
    message: error.message,
    responseData: error.response?.data,
    responseRaw: error.response,
  })

  return error.message || 'Ocorreu um erro ao processar no servidor.'
}
