// ————————————————————————————————————————————————————————————————
// Frota — validação de recibo de abastecimento (rota irmã de
// /frota/km/ler-painel, mesmo motor de leitura por foto).
// DTOs rígidos, sem any. Extensão modular — nenhum arquivo reescrito.
// ————————————————————————————————————————————————————————————————

import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'

export interface ValidacaoRecibo {
  /** true somente se a IA identificou a foto como comprovante de posto/abastecimento. */
  cupom_posto: boolean
  /** Explicação curta do que a IA viu (para exibir ao usuário). */
  motivo: string | null
}

interface ValidarReciboResponse {
  cupom_posto?: boolean
  motivo?: string | null
  error?: string
}

/** Valida se a foto anexada como comprovante é um recibo/cupom de posto.
 * Nunca bloqueia o fluxo: em falha de rede/IA a função LANÇA erro — o
 * chamador decide (aqui: avisa e permite seguir, sem aceitar cegamente). */
export async function validarReciboAbastecimento(dataUrl: string): Promise<ValidacaoRecibo> {
  if (!dataUrl) throw new Error('Foto do recibo não informada para a validação')
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  let res: Response
  try {
    res = await fetch(`${baseUrl}/backend/v1/frota/abastecimento/validar-recibo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({ image_url: dataUrl }),
    })
  } catch {
    throw new Error('Falha de conexão ao validar a foto do recibo')
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Validação do recibo indisponível (${res.status})`)
  }
  const dados = (await res.json()) as ValidarReciboResponse
  return {
    cupom_posto: dados['cupom_posto'] === true,
    motivo: typeof dados['motivo'] === 'string' && dados['motivo'] ? dados['motivo'] : null,
  }
}
