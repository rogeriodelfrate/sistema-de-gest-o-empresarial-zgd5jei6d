import pb from '@/lib/pocketbase/client'

/**
 * Incrementa versão no padrão semântico: 1.0 -> 1.1 -> 1.2 ...
 * Se vier string inválida, garante fallback para "1.1".
 */
export function incrementVersion(currentVersion?: string | null): string {
  if (!currentVersion || typeof currentVersion !== 'string') {
    return '1.1'
  }
  const clean = currentVersion.trim().replace(/^v(er)?\.?\s*/i, '')
  const parts = clean.split('.')
  if (parts.length >= 2) {
    const major = parseInt(parts[0], 10) || 1
    const minor = parseInt(parts[1], 10) || 0
    return `${major}.${minor + 1}`
  }
  const num = parseInt(clean, 10)
  if (!Number.isNaN(num)) {
    return `1.${num + 1}`
  }
  return '1.1'
}

/**
 * Formata número com versão amigável para exibição e documentos
 * Ex: PRO-124 · ver 1.1
 */
export function formatProposalCode(numero?: string | null, versao?: string | null): string {
  const num = (numero || 'PRP-000').trim()
  const ver = (versao || '').trim().replace(/^v(er)?\.?\s*/i, '')
  if (!ver || ver === '1.0' || ver === '1') {
    return num
  }
  return `${num} · ver ${ver}`
}

/**
 * Extrai o maior número inteiro de propostas cadastradas (incluindo edições manuais)
 * Suporta formatos: "PRP-001", "PRO-124", "130", "PROP-050", etc.
 */
export function extractProposalNumber(numStr?: string | null): number {
  if (!numStr) return 0
  const match = numStr.match(/\d+/)
  return match ? parseInt(match[0], 10) : 0
}

/**
 * Gera o próximo número de proposta sequencial com base no MAIOR número já usado
 * no banco de dados (inclusive números manuais editados pelo usuário).
 * Respeita o requisito:
 * "A numeração dos documentos deve ser sequencial, mas com possibilidade de edição,
 * sem prejuízo da sequência, que deve prosseguir da última posição automática."
 */
export async function getNextProposalNumber(preferredPrefix = 'PRP'): Promise<string> {
  try {
    // Buscar todas as propostas para analisar todos os números já usados
    const list = await pb.collection('proposals').getFullList<{ numero: string }>({
      fields: 'numero',
    })

    let maxNum = 0
    let detectedDigits = 3
    let prefix = preferredPrefix

    for (const item of list) {
      if (!item.numero) continue
      const raw = item.numero.trim()
      // Tentar detectar se usa traço
      if (raw.includes('-')) {
        const parts = raw.split('-')
        const candidatePrefix = parts[0]
        const digits = parts.slice(1).join('-')
        const parsed = parseInt(digits, 10)
        if (!Number.isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed
          prefix = candidatePrefix
          detectedDigits = Math.max(detectedDigits, digits.length)
        }
      } else {
        const parsed = parseInt(raw, 10)
        if (!Number.isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed
        }
      }
    }

    const nextNumber = maxNum + 1
    return `${prefix}-${String(nextNumber).padStart(detectedDigits, '0')}`
  } catch (err) {
    console.error('Erro ao calcular próximo número de proposta:', err)
    return `${preferredPrefix}-001`
  }
}

/**
 * Verifica se já existe outra proposta com o mesmo número (evitar conflitos acidentais)
 */
export async function checkProposalNumberConflict(
  numero: string,
  excludeProposalId?: string,
): Promise<boolean> {
  if (!numero || !numero.trim()) return false
  try {
    const cleanNum = numero.trim()
    const filter = excludeProposalId
      ? `numero = "${cleanNum}" && id != "${excludeProposalId}"`
      : `numero = "${cleanNum}"`
    const existing = await pb.collection('proposals').getList(1, 1, { filter })
    return existing.totalItems > 0
  } catch (_) {
    return false
  }
}
