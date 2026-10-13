import { ProductModel } from '@/types/erp'

/**
 * Normaliza uma string para comparação de busca flexível:
 * - Converte para minúsculas
 * - Remove acentos (diacríticos)
 * - Remove pontuações gerais substituindo por espaço
 */
export function normalizeSearchText(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,./\\_()\-+;:*?#!$[\]{}%&|@^~`'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normaliza o texto removendo COMPLETAMENTE as pontuações (sem virar espaço),
 * útil para comparar dimensões e códigos compactos (ex: "3x2,50mm" -> "3x250mm").
 */
export function stripPunctuation(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Extrai palavras canônicas e suas variantes normalizadas de um texto de produto.
 *
 * Regras essenciais para preservação de medidas e dimensões:
 * 1. O 'x' ou 'X' entre dígitos (ex: "3x2,50" ou "3x250") faz parte da dimensão e não separa palavras.
 * 2. Pontos e vírgulas decimais entre números (ex: "2,50" ou "2.50" ou "0,75") são mantidos
 *    na dimensão ("2,50", "3x2,50mm"), e também geram a forma sem pontuação ("250", "3x250mm").
 * 3. Outros caracteres não alfanuméricos separam palavras.
 */
export function extractProductWords(text: string | null | undefined): string[] {
  if (!text) return []

  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  // Protege 'x' entre números e separadores decimais (vírgula/ponto) entre números
  // Marcamos com tokens temporários para não quebrar em palavras
  const protectedText = normalized
    // Ex: "3x2" ou "3X2" -> preserva "x"
    .replace(/(\d)[xX](\d)/g, '$1__dimx__$2')
    // Ex: "2,50" ou "2.50" -> preserva separador decimal
    .replace(/(\d)[,.](\d)/g, '$1__dec__$2')
    // Ex: "3x2,50" onde não havia espaço antes da vírgula decimal
    .replace(/__dimx__(\d+)[,.](\d+)/g, '__dimx__$1__dec__$2')

  // Agora divide por qualquer caractere não alfanumérico e não sublinhado (dos marcadores)
  const rawParts = protectedText.split(/[^a-z0-9_]+/).filter(Boolean)

  const words = new Set<string>()

  for (const part of rawParts) {
    if (!part) continue

    // Restaura versão com pontuação original normalizada
    const withDot = part.replace(/__dimx__/g, 'x').replace(/__dec__/g, '.')
    const withComma = part.replace(/__dimx__/g, 'x').replace(/__dec__/g, ',')
    // Versão compactada sem pontuação decimal (ex: "3x2,50mm" -> "3x250mm", "2,50" -> "250")
    const stripped = part.replace(/__dimx__/g, 'x').replace(/__dec__/g, '')

    words.add(withDot)
    words.add(withComma)
    words.add(stripped)

    // Se tiver dimensão combinada como "3x2,50mm", também adiciona a medida interna como sub-palavra
    // Ex: de "3x2,50mm", a medida "2,50mm" / "2,50" / "250mm" / "250" também deve começar uma palavra
    // para que a busca por "2,50" ou "0,75" encontre o cabo
    const dimMatch = part.match(/__dimx__(.+)$/)
    if (dimMatch && dimMatch[1]) {
      const subPart = dimMatch[1]
      const subWithDot = subPart.replace(/__dec__/g, '.')
      const subWithComma = subPart.replace(/__dec__/g, ',')
      const subStripped = subPart.replace(/__dec__/g, '')
      words.add(subWithDot)
      words.add(subWithComma)
      words.add(subStripped)
    }
  }

  return Array.from(words).filter(Boolean)
}

/**
 * Normaliza um token digitado pelo usuário na busca, retornando variantes equivalentes.
 * Por exemplo:
 * - "pp" -> ["pp"]
 * - "2,50" -> ["2,50", "2.50", "250"]
 * - "3x2,50mm" -> ["3x2,50mm", "3x2.50mm", "3x250mm"]
 */
export function normalizeQueryTokenVariants(rawToken: string): string[] {
  const norm = rawToken
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  if (!norm) return []

  const variants = new Set<string>()
  variants.add(norm)

  // Se tiver vírgula ou ponto, gera versões alternadas e versão sem pontuação
  if (norm.includes(',') || norm.includes('.')) {
    variants.add(norm.replace(/,/g, '.'))
    variants.add(norm.replace(/\./g, ','))
    variants.add(norm.replace(/[,.]/g, ''))
  }

  return Array.from(variants).filter(Boolean)
}

/**
 * Extrai tokens inteligentes de um termo de busca digitado pelo usuário.
 */
export function extractSearchTokens(rawQuery: string): string[] {
  if (!rawQuery) return []
  const trimmed = rawQuery.trim().toLowerCase()
  if (!trimmed) return []

  return trimmed
    .split(/\s+/)
    .map((w) =>
      w
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim(),
    )
    .filter(Boolean)
}

/**
 * Verifica se um produto casa com a busca multi-palavra digitada pelo usuário.
 *
 * Regras:
 * 1. O texto do produto é decomposto em palavras (separadas por caracteres não alfanuméricos,
 *    exceto 'x' de dimensão e vírgula/ponto decimal entre números).
 * 2. Cada token da busca DEVE casar no INÍCIO de alguma palavra do produto (prefix match).
 *    Isso evita que "pp" case dentro de "utp" (U-T-P não começa com "pp").
 * 3. Todas as palavras da busca devem ser satisfeitas (AND lógico), em qualquer ordem.
 * 4. Medidas e dimensões ("3x2,50", "2,50", "0,75", "3x250mm") continuam encontrando
 *    "Cabo PP 3x2,50 mm" através da normalização decimal e prefixo.
 * 5. Casos de busca por código, fabricante, tipo e subgrupo continuam cobertos por prefixo.
 */
export function matchProductSearch(product: ProductModel, query: string): boolean {
  if (!query || !query.trim()) return true

  const rawTokens = extractSearchTokens(query)
  if (rawTokens.length === 0) return true

  // Campos pesquisáveis
  const fields = [
    product.codigo,
    product.nome,
    product.fabricante,
    product.descricao,
    product.tipo,
    product.subgrupo,
  ]

  // Extrai todas as palavras de todos os campos do produto
  const productWords: string[] = []
  for (const field of fields) {
    if (!field) continue
    const words = extractProductWords(field)
    for (const w of words) {
      productWords.push(w)
    }
  }

  if (productWords.length === 0) return false

  // Cada token digitado pelo usuário deve casar como prefixo de ao menos uma palavra do produto,
  // OU como trecho parcial (substring) tolerante dentro de qualquer palavra do produto.
  // Casamento por prefixo tem precedência natural, mas se o usuário digitar trecho interno ("concre" para "Concretagem",
  // "piso" para "Piso Intertravado", "eletrica" para "Elétrica"), o match é tolerante.
  for (const token of rawTokens) {
    const tokenVariants = normalizeQueryTokenVariants(token)
    if (tokenVariants.length === 0) continue

    // 1. Tenta correspondência por prefixo de alguma palavra (ex: "pp" prefixo de "pp", "dvr" prefixo de "dvr")
    let hasMatch = tokenVariants.some((variant) =>
      productWords.some((word) => word.startsWith(variant)),
    )

    // 2. Se não casou por prefixo direto de palavra, tenta correspondência parcial tolerante (substring)
    // dentro de qualquer palavra do produto OU nos campos normalizados completos (nome, descrição, etc.)
    if (!hasMatch) {
      hasMatch = tokenVariants.some((variant) => {
        // Substring em alguma palavra
        if (productWords.some((word) => word.includes(variant))) {
          return true
        }
        // Substring no texto normalizado corrido dos campos
        for (const field of fields) {
          if (!field) continue
          const normField = normalizeSearchText(field)
          if (normField.includes(variant)) {
            return true
          }
        }
        return false
      })
    }

    if (!hasMatch) {
      return false
    }
  }

  return true
}

/**
 * Função de busca tolerante genérica para qualquer texto ou entidade (ex.: Clientes, Serviços, etc.)
 * - Case-insensitive
 * - Acento-insensível (remove diacríticos)
 * - Aceita múltiplos trechos em qualquer ordem (AND lógico)
 * - Aceita correspondência de prefixo ou substring parcial
 */
export function matchTolerantSearch(
  targetTexts: Array<string | null | undefined> | string | null | undefined,
  query: string,
): boolean {
  if (!query || !query.trim()) return true

  const rawTokens = extractSearchTokens(query)
  if (rawTokens.length === 0) return true

  const texts = Array.isArray(targetTexts) ? targetTexts : [targetTexts]
  const normalizedTexts = texts.map((t) => normalizeSearchText(t)).filter(Boolean)
  if (normalizedTexts.length === 0) return false

  for (const token of rawTokens) {
    const variants = normalizeQueryTokenVariants(token)
    const matchesToken = variants.some((variant) =>
      normalizedTexts.some((norm) => norm.includes(variant)),
    )
    if (!matchesToken) {
      return false
    }
  }

  return true
}
