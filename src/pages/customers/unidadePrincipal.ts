import type { ClientAddressModel } from '@/types/erp'

// PEÇA 2d — Dedupe de unidade duplicada no listar locais conhecidos.
// Quando a mesma unidade existe em duplicidade (uma geocodificada
// automaticamente e outra com coordenada ajustada manualmente pelo usuário),
// o registro com coordenada AJUSTADA vence: ele é a fonte correta do pin.
// É estrutural: vale para todos os clientes, não só o FM Anhanguera.

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export const temCoordenada = (a: Pick<ClientAddressModel, 'latitude' | 'longitude'>): boolean =>
  num(a.latitude) !== null && num(a.longitude) !== null

const mesmaUnidade = (a: ClientAddressModel, b: ClientAddressModel): boolean => {
  if (a.id && b.id && a.id === b.id) return true
  const nomeA = (a.nome_unidade || '').trim().toLowerCase()
  const nomeB = (b.nome_unidade || '').trim().toLowerCase()
  const mesmoNome = !!nomeA && nomeA === nomeB
  const mesmoEndereco =
    (a.cep || '').replace(/\D/g, '') === (b.cep || '').replace(/\D/g, '') &&
    (a.numero || '').trim() === (b.numero || '').trim()
  return mesmoNome && mesmoEndereco
}

// Escolhe a unidade principal: 1º a flag e_principal; entre duplicatas da
// mesma unidade, vence a que TEM coordenada (ajustada) sobre a sem.
export const escolherUnidadePrincipal = (
  addresses: ClientAddressModel[],
): ClientAddressModel | null => {
  if (!addresses || addresses.length === 0) return null
  const flagged = addresses.filter((a) => a.e_principal)
  const pool = flagged.length > 0 ? flagged : addresses
  const comCoord = pool.find(temCoordenada)
  return comCoord || pool[0] || null
}

// Entre registros duplicados da mesma unidade, mantém UMA linha: a com
// coordenada ajustada (ou, se nenhuma tem, a principal/primeira).
export const dedupeUnidades = (addresses: ClientAddressModel[]): ClientAddressModel[] => {
  const out: ClientAddressModel[] = []
  for (const a of addresses) {
    const dupIndex = out.findIndex((b) => mesmaUnidade(a, b))
    if (dupIndex < 0) {
      out.push(a)
      continue
    }
    // Duplicata: preferir coordenada ajustada (registro com coordenada)
    // e preservar a flag e_principal de qualquer um dos dois.
    const dup = out[dupIndex]
    const vencedor = temCoordenada(a) && !temCoordenada(dup) ? a : dup
    out[dupIndex] = { ...vencedor, e_principal: a.e_principal || dup.e_principal }
  }
  return out
}
