// Filtro de DEFESA em tempo de renderização: garante que resíduos de rotinas de
// TESTE (provas antigas que persistiam o próprio resultado como JSON no campo
// company_settings.texto_padrao_observacoes) NUNCA apareçam em documento impresso
// ou em qualquer saída que use esse campo — a tela de impressão não pode depender
// de o banco estar limpo (limpeza na fonte: migration 1787100000039).
//
// Padrão dos resíduos conhecidos: chaves iniciadas com "prova" (prova_cron_lc116_locacao,
// prova_avista_7dias, prova_modulo_fiscal_reg, prova_email_nfse_template_838, ...)
// e chaves de metadados das provas (residuos_finais, falhas, provas).

const PADRAO_CHAVE_PROVA = /^(prova|residuos?_?finais?|residuos?|falhas|provas)$/

export function ehChaveProva(chave: string): boolean {
  const k = String(chave || '')
    .trim()
    .toLowerCase()
  if (!k) return false
  if (PADRAO_CHAVE_PROVA.test(k)) return true
  // prova, prova_x, provaX, prova-... — sempre iniciando com "prova"
  return k.startsWith('prova')
}

/**
 * Remove da string qualquer resíduo de prova:
 *  - se o texto INTEIRO é um JSON de prova (objeto cujas chaves são de prova),
 *    retorna '' (nada legítimo a preservar);
 *  - se é um JSON válido, remove as chaves de prova e preserva o restante
 *    serializado como estava;
 *  - se é texto livre, remove apenas os blocos {"prova_...": ...} embutidos,
 *    preservando todo o texto legítimo do usuário.
 */
export function filtrarResiduosProva(texto?: string | null): string {
  const bruto = String(texto || '')
  if (bruto.trim() === '') return bruto

  // Caso 1: campo inteiro é JSON
  let comoJson: Record<string, unknown> | null = null
  try {
    const parsed = JSON.parse(bruto)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      comoJson = parsed as Record<string, unknown>
    }
  } catch {
    /* texto livre — cai no caso 3 */
  }

  if (comoJson) {
    const legitimas = Object.keys(comoJson).filter((k) => !ehChaveProva(k))
    if (legitimas.length === 0) return ''
    const preservado: Record<string, unknown> = {}
    legitimas.forEach((k) => {
      preservado[k] = comoJson![k]
    })
    return JSON.stringify(preservado)
  }

  // Caso 3: texto livre com blocos {"prova_...":{...}} embutidos
  return bruto.replace(
    /\{\s*"(?:prova|residuos?_?finais?|residuos?|falhas|provas)[^"]*"\s*:[\s\S]*?\}(?=\s*\{|$)/g,
    '',
  )
}
