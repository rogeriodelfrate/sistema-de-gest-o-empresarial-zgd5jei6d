// Helper único para chamadas do frontend a rotas custom do backend (/backend/v1/*)
// protegidas por $apis.requireAuth.
//
// POR QUÊ: o SDK do PocketBase (pb.send) injeta o token PURO no header Authorization
// (sem prefixo), e o middleware $apis.requireAuth do PocketBase exige o formato
// "Bearer <token>" — rotas com esse gate rejeitam a chamada com 401
// "requires valid record authorization token". O padrão correto (comprovado em produção
// pela rota /backend/v1/despesas/comprovante/ler, ComprovanteBaixaSection.tsx e
// despesasCampoService.ts) é fetch manual com `Authorization: Bearer ${pb.authStore.token}`.
//
// USO:
//   const res = await authedSend<TipoResposta>('/backend/v1/fiscal/nfse/substitutiva', {
//     method: 'POST',
//     body: { ... },
//   })
//Erros HTTP (4xx/5xx) lançam Error com message amigável; resposta ok é retornada como JSON.

import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'

export function getAuthBearerToken(): string {
  return pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
}

export interface AuthedSendOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

export async function authedSend<T = any>(
  path: string,
  options: AuthedSendOptions = {},
): Promise<T> {
  const baseUrl = await resolveBackendBaseUrl()
  let res: Response
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: getAuthBearerToken(),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch {
    throw new Error(`Falha de conexão ao chamar ${path} no backend`)
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    const msgServer = txt.slice(0, 200)
    const err = new Error(`Erro ${res.status} em ${path}: ${msgServer}`) as Error & {
      status?: number
    }
    err.status = res.status
    throw err
  }
  return (await res.json().catch(() => null)) as T
}
