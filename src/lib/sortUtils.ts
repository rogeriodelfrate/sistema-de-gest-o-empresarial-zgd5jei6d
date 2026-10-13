/**
 * Utilitários padronizados de ordenação alfabética para pt-BR
 *
 * Utiliza Intl.Collator com sensitivity 'base' e numeric: true
 * de forma que maiúsculas/minúsculas e acentuação sejam tratadas naturalmente
 * (ex.: "Águia" e "Aguia" ficam juntos; números ordenam naturalmente).
 */

const ptBrCollator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
  ignorePunctuation: true,
})

/**
 * Compara duas strings segundo as regras alfabéticas do português brasileiro.
 */
export function compareStringsPtBr(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const strA = (a ?? '').trim()
  const strB = (b ?? '').trim()
  if (!strA && !strB) return 0
  if (!strA) return 1 // vazios no final
  if (!strB) return -1
  return ptBrCollator.compare(strA, strB)
}

/**
 * Retorna uma cópia do array ordenada alfabeticamente pela chave extraída.
 *
 * Exemplo:
 * sortByNome(customers, (c) => c.nome_razao)
 * sortByNome(products, (p) => p.nome)
 * sortByNome(vehicles, (v) => `${v.modelo || ''} ${v.placa || ''}`)
 */
export function sortByNome<T>(
  items: readonly T[] | T[] | null | undefined,
  getName: (item: T) => string | null | undefined,
): T[] {
  if (!items || items.length === 0) return []
  return [...items].sort((a, b) => compareStringsPtBr(getName(a), getName(b)))
}
