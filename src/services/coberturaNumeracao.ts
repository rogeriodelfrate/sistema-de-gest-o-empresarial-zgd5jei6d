import pb from '@/lib/pocketbase/client'

/**
 * Numeração automática da Proposta de Cobertura (v0.0.679).
 *
 * Regra do usuário: "o número da proposta pode ser automático, com um contador de +27
 * a cada geração, no formato xxx/xx (número/ano)" — ex.: 377/26.
 *
 * - O contador vive em fiscal_settings.proximo_numero_cobertura (semeado pela migration
 *   1784900000006 com o maior número já usado no banco + 27).
 * - O modal pré-preenche o campo com o valor do contador e o usuário pode editar antes
 *   de gerar (o número escolhido vai no registro e no .docx).
 * - Após gerar, o contador avança para max(contador, númeroUsado + 27) — nunca regride.
 */

export const COBERTURA_STEP_NUMERO = 27

/** Extrai a parte numérica de formatos "377/26", "PRP-258/26", "PRP-000000260/26". */
export function extrairNumeroProposta(valor: string | null | undefined): number {
  if (!valor) return 0
  const m = String(valor).match(/(\d+)\s*\/\s*(\d{1,4})\s*$/)
  return m ? parseInt(m[1], 10) : 0
}

/** Formata NNN/AA (2 dígitos do ano corrente). */
export function formatarNumeroCobertura(numero: number, ano = new Date().getFullYear()): string {
  return `${numero}/${String(ano).slice(-2)}`
}

export interface ProximoNumeroCobertura {
  numero: string
  contador: number
  settingsId: string
}

/**
 * Lê o contador persistido; se a settings ainda não o tiver (fallback), calcula pelo
 * maior número já usado em proposals + 27. Nunca lança — o modal sempre tem um número.
 */
export async function fetchProximoNumeroCobertura(): Promise<ProximoNumeroCobertura> {
  const anoAA = new Date().getFullYear()
  try {
    const cfg = await pb.collection('fiscal_settings').getList(1, 1, {
      filter: 'singleton_key = "only"',
    })
    const rec = cfg.items[0] as unknown as {
      id: string
      proximo_numero_cobertura?: number
    } | null
    if (rec) {
      const contador = Math.floor(rec.proximo_numero_cobertura || 0)
      if (contador > 0) {
        return { numero: formatarNumeroCobertura(contador, anoAA), contador, settingsId: rec.id }
      }
    }
  } catch (err) {
    console.warn('Cobertura: contador não lido de fiscal_settings, usando fallback:', err)
  }

  // Fallback: maior número já usado em proposals + 27
  let maior = 0
  try {
    const props = await pb.collection('proposals').getList(1, 200, {
      filter: 'numero != ""',
      sort: '-created',
    })
    for (const p of props.items) {
      const n = extrairNumeroProposta((p as unknown as { numero?: string }).numero)
      if (n > maior) maior = n
    }
  } catch (err) {
    console.warn('Cobertura: fallback de numeração falhou:', err)
  }
  const contador = maior + COBERTURA_STEP_NUMERO
  return { numero: formatarNumeroCobertura(contador, anoAA), contador, settingsId: '' }
}

/**
 * Comita o contador após uma geração: avança para max(atual, númeroUsado + 27).
 * Falha aqui NÃO derruba a geração (log + toast já feito pelo chamador).
 */
export async function comitarContadorCobertura(
  settingsId: string,
  numeroUsado: string,
  contadorAnterior: number,
): Promise<void> {
  const numeroNum = extrairNumeroProposta(numeroUsado)
  const alvo = Math.max(contadorAnterior, numeroNum + COBERTURA_STEP_NUMERO)
  if (!settingsId || alvo <= contadorAnterior) return
  try {
    await pb.collection('fiscal_settings').update(settingsId, {
      proximo_numero_cobertura: alvo,
    })
  } catch (err) {
    console.warn('Cobertura: falha ao comitar contador de numeração:', err)
  }
}
