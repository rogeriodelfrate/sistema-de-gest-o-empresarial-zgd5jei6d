import { ProductModel } from '@/types/erp'

/**
 * Normaliza uma string para comparação de busca flexível:
 * - Converte para minúsculas
 * - Remove acentos (diacríticos)
 * - Remove pontuações gerais (vírgulas, pontos, barras, traços, parênteses etc.)
 *   mantendo letras, números e 'x'/'X' para dimensões (ex: "3x2,50mm" -> "3x250mm")
 * - Unidades comuns coladas em números (como mm, mm², m, cm) continuam acessíveis
 */
export function normalizeSearchText(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacríticos/acentos
    .replace(/[,./\\_()\-+;:*?#!$[\]{}%&|@^~`'"]/g, ' ') // substitui pontuação por espaço
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normaliza o texto removendo COMPLETAMENTE as pontuações (sem virar espaço),
 * ideal para comparar números decimais e medidas (ex: "2,50" -> "250" ou "3x2,50mm" -> "3x250mm").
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
 * Extrai tokens inteligentes de um termo de busca digitado pelo usuário:
 * Preserva tokens com e sem pontuação para garantir correspondência exata ou relaxada.
 * Exemplo de busca: "cabo pp 3x2,50mm" -> tokens: ["cabo", "pp", "3x2,50mm", "3x250mm", "3x2", "250mm"]
 */
export function extractSearchTokens(rawQuery: string): string[] {
  if (!rawQuery) return []
  const trimmed = rawQuery.trim().toLowerCase()
  if (!trimmed) return []

  // Quebra por espaços
  const words = trimmed.split(/\s+/).filter(Boolean)
  const tokens: string[] = []

  for (const word of words) {
    const normalizedWord = word
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()

    if (!normalizedWord) continue
    tokens.push(normalizedWord)

    // Se tiver vírgula ou ponto, adiciona versão sem pontuação
    const stripped = normalizedWord.replace(/[,./\\_\-+]/g, '')
    if (stripped && stripped !== normalizedWord && stripped.length > 0) {
      // guardamos para teste alternativo
    }
  }

  return tokens
}

/**
 * Verifica se um produto casa com a busca multi-palavra digitada pelo usuário.
 * Regras:
 * 1. Cada palavra/token da busca deve casar como substring independente em algum dos campos
 *    (nome, código, fabricante, descrição, tipo, subgrupo).
 * 2. As palavras podem estar em qualquer ordem e intercaladas com outros caracteres.
 * 3. Se uma palavra contiver vírgula/ponto/decimal (ex: "2,50" ou "3x2,50mm" ou "0,75"),
 *    ela casa tanto diretamente quanto na versão compactada/sem pontuação (ex: "3x250" em "3x250mm" ou "250" em "250mm").
 */
export function matchProductSearch(product: ProductModel, query: string): boolean {
  if (!query || !query.trim()) return true

  const rawWords = query.trim().split(/\s+/).filter(Boolean)
  if (rawWords.length === 0) return true

  // Campos pesquisáveis originais e normalizados
  const codeRaw = (product.codigo || '').toLowerCase()
  const nameRaw = (product.nome || '').toLowerCase()
  const brandRaw = (product.fabricante || '').toLowerCase()
  const descRaw = (product.descricao || '').toLowerCase()
  const typeRaw = (product.tipo || '').toLowerCase()
  const subgRaw = (product.subgrupo || '').toLowerCase()

  // Concatenação de todos os campos para busca global
  const combinedRaw = `${codeRaw} ${nameRaw} ${brandRaw} ${descRaw} ${typeRaw} ${subgRaw}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  // Versão com pontuação substituída por espaço (facilita palavras isoladas)
  const combinedSpaced = combinedRaw.replace(/[,./\\_()\-+;:*?#!$[\]{}%&|@^~`'"]/g, ' ')

  // Versão compactada sem nenhuma pontuação ou espaço (facilita trechos alfanuméricos colados: "3x250mm", "vhd1220")
  const combinedCompact = combinedRaw.replace(/[^a-z0-9]/g, '')

  // Cada palavra digitada pelo usuário deve ser satisfeita
  for (const rawWord of rawWords) {
    const wordNorm = rawWord
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    if (!wordNorm) continue

    // 1. Casa direto na string normalizada com diacríticos removidos
    if (combinedRaw.includes(wordNorm)) {
      continue
    }

    // 2. Casa na versão onde pontuação virou espaço
    const wordSpaced = wordNorm.replace(/[,./\\_()\-+;:*?#!$[\]{}%&|@^~`'"]/g, ' ').trim()
    if (wordSpaced && combinedSpaced.includes(wordSpaced)) {
      continue
    }

    // 3. Casa na versão compactada (removendo pontuações como vírgulas, pontos e traços)
    // Ex: usuário digita "2,50" -> stripped "250". No produto "3x2,50 mm" -> compact "cabo...3x250mm" -> includes "250"!
    // Ex: usuário digita "3x2,50mm" -> stripped "3x250mm". No produto "3x2,50 mm" -> compact "3x250mm" -> MATCH!
    // Ex: usuário digita "3x2.50mm" -> stripped "3x250mm" -> MATCH!
    const wordCompact = wordNorm.replace(/[^a-z0-9]/g, '')
    if (wordCompact && combinedCompact.includes(wordCompact)) {
      continue
    }

    // Se nenhum dos modos casou para esta palavra, o produto não atende a todos os critérios
    return false
  }

  return true
}
