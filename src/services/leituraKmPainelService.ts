// ————————————————————————————————————————————————————————————————
// Frota — leitura do km do painel do veículo por foto.
// Mesmo motor de leitura por foto do sistema (agente nativo
// 'leitor-comprovantes', rota irmã /backend/v1/despesas/comprovante/ler).
// Extensão por nova rota (route_km_painel_ler.js) — motor não é duplicado,
// hooks validados não são alterados. DTOs rígidos, sem any.
// ————————————————————————————————————————————————————————————————

import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'

export interface LeituraKmPainel {
  /** km lido do odômetro total — null quando ilegível (não é erro HTTP). */
  km: number | null
  confianca: string | null
  observacoes: string | null
  campos_nao_lidos: string[] | null
}

interface KmPainelLerResponse {
  km: number | null
  confianca: string | null
  observacoes: string | null
  campos_nao_lidos: string[] | null
  error?: string
}

/** Lê o km do odômetro pela foto do painel (data URL da foto capturada).
 * Nunca bloqueia o fluxo: em qualquer falha a função lança erro com
 * mensagem clara e a digitação manual do km continua possível. */
export async function lerKmDoPainel(dataUrl: string): Promise<LeituraKmPainel> {
  if (!dataUrl) throw new Error('Foto do painel não informada para a leitura do km')
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  let res: Response
  try {
    res = await fetch(`${baseUrl}/backend/v1/frota/km/ler-painel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({ image_url: dataUrl }),
    })
  } catch {
    throw new Error(
      'Falha de conexão ao ler o km pelo painel — digite o km manualmente e siga com o abastecimento',
    )
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(
      `Leitura do km indisponível (${res.status}) — digite o km manualmente e siga com o abastecimento`,
    )
  }
  const dados = (await res.json()) as KmPainelLerResponse
  const num = (v: unknown): number | null =>
    typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
  return {
    km: num(dados['km']),
    confianca: str(dados['confianca']),
    observacoes: str(dados['observacoes']),
    campos_nao_lidos: Array.isArray(dados['campos_nao_lidos'])
      ? (dados['campos_nao_lidos'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : null,
  }
}
