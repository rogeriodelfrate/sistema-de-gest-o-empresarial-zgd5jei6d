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

function translatePocketBaseMessage(msg: string): string {
  if (!msg) return 'Ocorreu um erro inesperado.'
  if (
    msg.toLowerCase().includes('failed to find all relation records with the provided ids') ||
    msg.toLowerCase().includes('failed to find all relation records')
  ) {
    return 'Um ou mais vínculos selecionados (unidade de endereço ou responsável) não foram encontrados. Verifique a unidade e o técnico responsável selecionados.'
  }
  if (msg.toLowerCase().includes('something went wrong while processing your request')) {
    return 'Ocorreu um erro ao processar sua solicitação no servidor.'
  }
  return msg
}

export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ClientResponseError)) {
    const raw = error instanceof Error ? error.message : 'Ocorreu um erro inesperado.'
    return translatePocketBaseMessage(raw)
  }
  const fieldErrors = extractFieldErrors(error)
  const msgs = Object.values(fieldErrors).map(translatePocketBaseMessage)
  if (msgs.length > 0) {
    return msgs.join(' ')
  }
  return translatePocketBaseMessage(error.message || 'Ocorreu um erro inesperado.')
}
