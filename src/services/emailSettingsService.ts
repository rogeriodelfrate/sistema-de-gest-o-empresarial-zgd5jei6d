import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import type {
  SmtpStatusResponse,
  SmtpSavePayload,
  SmtpTestPayload,
  SmtpTestResponse,
} from '@/types/erp'

/**
 * Busca as configurações públicas atuais do SMTP (sem expor a senha de app)
 */
export async function getSmtpSettings(): Promise<SmtpStatusResponse> {
  // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
  const res = await pb.send<SmtpStatusResponse>('/backend/v1/settings/smtp', {
    method: 'GET',
    headers: { Authorization: getAuthBearerToken() },
  })
  return res
}

/**
 * Salva as configurações de SMTP no PocketBase
 */
export async function saveSmtpSettings(
  payload: SmtpSavePayload,
): Promise<{ ok: boolean; message: string; data?: Partial<SmtpStatusResponse> }> {
  const res = await pb.send<{ ok: boolean; message: string; data?: Partial<SmtpStatusResponse> }>(
    '/backend/v1/settings/smtp',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      headers: { Authorization: getAuthBearerToken() },
    },
  )
  return res
}

/**
 * Dispara envio de e-mail de teste para o endereço de e-mail especificado
 */
export async function testSmtpSettings(payload: SmtpTestPayload): Promise<SmtpTestResponse> {
  try {
    const res = await pb.send<SmtpTestResponse>('/backend/v1/settings/smtp/test', {
      method: 'POST',
      body: JSON.stringify(payload),
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      headers: { Authorization: getAuthBearerToken() },
    })
    return res
  } catch (err: any) {
    // Se o backend retornou 400 ou 500 com JSON, tenta extrair os dados amigáveis
    if (err?.response && typeof err.response === 'object') {
      return {
        ok: false,
        error: err.response.error || 'Erro ao testar envio de e-mail',
        raw_error: err.response.raw_error || err.message,
        target_email: payload.target_email,
      }
    }
    return {
      ok: false,
      error: err?.message || 'Falha de comunicação com o servidor ao testar SMTP.',
      target_email: payload.target_email,
    }
  }
}
