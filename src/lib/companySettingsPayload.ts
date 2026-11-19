import type { RecordService } from 'pocketbase'

/**
 * Sanitização do payload de company_settings antes do update/create no PocketBase.
 *
 * Campos NUMBER do schema (latitude, longitude, custo_deslocamento_km) não aceitam
 * "" nem undefined — o PocketBase recusa o update INTEIRO com 400 genérico
 * ("Failed to update record"), o que impedia o save das assinaturas.
 */

/** Campos numéricos do schema de company_settings (type: number). */
const NUMERIC_FIELDS = ['latitude', 'longitude', 'custo_deslocamento_km'] as const

export type CompanyNumericField = (typeof NUMERIC_FIELDS)[number]

export type CompanySettingsSavePayload = Record<string, unknown>

/**
 * Normaliza campos numéricos do form para o formato que o PocketBase aceita:
 * "" / undefined / null → 0 (número válido); string numérica → parse.
 * Remove chaves undefined do payload (PocketBase recusa undefined).
 */
export function sanitizeCompanySettingsPayload<T extends Record<string, unknown>>(
  form: T,
): CompanySettingsSavePayload {
  const out: CompanySettingsSavePayload = {}
  for (const [key, value] of Object.entries(form)) {
    if (value === undefined) continue
    if ((NUMERIC_FIELDS as readonly string[]).includes(key)) {
      const n =
        typeof value === 'number' ? value : value === null || value === '' ? 0 : Number(value)
      out[key] = Number.isFinite(n) ? n : 0
      continue
    }
    out[key] = value
  }
  return out
}

/** Formata os erros por campo vindos de err.response.data para exibição no toast. */
export function formatCompanyFieldErrors(fieldErrors: Record<string, string>): string {
  return Object.entries(fieldErrors)
    .map(([field, msg]) => `${field}: ${msg}`)
    .join(' · ')
}

/**
 * Atualiza (ou cria, se não existir) o registro singleton de company_settings.
 * Mantido aqui para isolar a chamada ao SDK e reusar a sanitização em qualquer
 * ponto do app que grave company_settings.
 */
export async function saveCompanySettings(
  recordId: string | null | undefined,
  form: Record<string, unknown>,
  pb: RecordService,
): Promise<unknown> {
  const payload = sanitizeCompanySettingsPayload(form)
  if (recordId) {
    return pb.update(recordId, payload)
  }
  return pb.create({ singleton_key: 'only', ...payload })
}
