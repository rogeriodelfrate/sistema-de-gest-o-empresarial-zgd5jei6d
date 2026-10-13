import pb from '@/lib/pocketbase/client'
import { ClientAddressModel, CustomerModel } from '@/types/erp'

export interface ClientAddressInput {
  id?: string
  cliente: string
  nome_unidade: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  codigo_municipio_ibge?: string
  latitude?: number
  longitude?: number
  e_principal?: boolean
  observacoes?: string
  contato_nome?: string
  contato_telefone?: string
}

/**
 * Lista todos os endereços/unidades de um cliente ordenados (principal primeiro)
 */
export async function listClientAddresses(clienteId: string): Promise<ClientAddressModel[]> {
  if (!clienteId) return []
  try {
    const records = await pb.collection('client_addresses').getFullList<ClientAddressModel>({
      filter: `cliente = "${clienteId}"`,
      sort: '-e_principal,-created',
      $autoCancel: false,
      requestKey: null,
    })
    return records
  } catch (err) {
    console.error(`Erro ao listar endereços do cliente ${clienteId}:`, err)
    return []
  }
}

/**
 * Obtém o endereço principal de um cliente
 */
export async function getClientPrincipalAddress(
  clienteId: string,
): Promise<ClientAddressModel | null> {
  if (!clienteId) return null
  try {
    const list = await pb.collection('client_addresses').getList<ClientAddressModel>(1, 1, {
      filter: `cliente = "${clienteId}" && e_principal = true`,
      sort: '-created',
      $autoCancel: false,
      requestKey: null,
    })
    if (list.items.length > 0) return list.items[0]

    // Fallback: qualquer primeiro endereço do cliente
    const fallbackList = await pb.collection('client_addresses').getList<ClientAddressModel>(1, 1, {
      filter: `cliente = "${clienteId}"`,
      sort: '-created',
      $autoCancel: false,
      requestKey: null,
    })
    return fallbackList.items[0] || null
  } catch (err) {
    console.error(`Erro ao buscar endereço principal do cliente ${clienteId}:`, err)
    return null
  }
}

/**
 * Salva ou atualiza um endereço de unidade
 */
export async function saveClientAddress(data: ClientAddressInput): Promise<ClientAddressModel> {
  const validLat = typeof data.latitude === 'number' && !isNaN(data.latitude) ? data.latitude : 0
  const validLon = typeof data.longitude === 'number' && !isNaN(data.longitude) ? data.longitude : 0

  const payload: Record<string, any> = {
    cliente: (data.cliente || '').trim(),
    nome_unidade: (data.nome_unidade || '').trim() || 'Matriz / Principal',
    cep: (data.cep || '').trim(),
    logradouro: (data.logradouro || '').trim(),
    numero: (data.numero || '').trim(),
    complemento: (data.complemento || '').trim(),
    bairro: (data.bairro || '').trim(),
    cidade: (data.cidade || '').trim(),
    uf: (data.uf || '').trim(),
    codigo_municipio_ibge: (data.codigo_municipio_ibge || '').trim(),
    latitude: validLat,
    longitude: validLon,
    e_principal: !!data.e_principal,
    observacoes: (data.observacoes || '').trim(),
    contato_nome: (data.contato_nome || '').trim(),
    contato_telefone: (data.contato_telefone || '').trim(),
  }

  // Se marcar como principal, desmarcar outros do mesmo cliente
  if (payload.e_principal && data.cliente) {
    try {
      const existingOthers = await pb
        .collection('client_addresses')
        .getFullList<ClientAddressModel>({
          filter: `cliente = "${data.cliente}" && e_principal = true`,
          $autoCancel: false,
          requestKey: null,
        })
      for (const other of existingOthers) {
        if (!data.id || other.id !== data.id) {
          await pb.collection('client_addresses').update(other.id, { e_principal: false })
        }
      }
    } catch (e) {
      console.warn('Erro ao normalizar principal de outros endereços:', e)
    }
  }

  if (data.id) {
    return await pb.collection('client_addresses').update<ClientAddressModel>(data.id, payload)
  }
  return await pb.collection('client_addresses').create<ClientAddressModel>(payload)
}

/**
 * Deleta um endereço de unidade
 */
export async function deleteClientAddress(addressId: string): Promise<boolean> {
  try {
    await pb.collection('client_addresses').delete(addressId)
    return true
  } catch (err) {
    console.error(`Erro ao deletar endereço ${addressId}:`, err)
    throw err
  }
}

/**
 * Sincroniza a lista completa de endereços de um cliente vinda do formulário
 */
export async function syncClientAddresses(
  clienteId: string,
  addresses: ClientAddressInput[],
  primaryAddressData?: {
    cep?: string
    logradouro?: string
    numero?: string
    complemento?: string
    bairro?: string
    cidade?: string
    uf?: string
    codigo_municipio_ibge?: string
    latitude?: number
    longitude?: number
  },
): Promise<ClientAddressModel[]> {
  if (!clienteId) return []

  // 1. Obter endereços já salvos no banco para este cliente
  const existing = await listClientAddresses(clienteId)
  const existingIds = new Set(existing.map((e) => e.id))

  // Se a lista estiver vazia mas tiver dados primários, garantir o registro matriz/principal
  const workingList = [...addresses]
  if (workingList.length === 0 && primaryAddressData) {
    workingList.push({
      cliente: clienteId,
      nome_unidade: 'Matriz / Principal',
      cep: primaryAddressData.cep,
      logradouro: primaryAddressData.logradouro,
      numero: primaryAddressData.numero,
      complemento: primaryAddressData.complemento,
      bairro: primaryAddressData.bairro,
      cidade: primaryAddressData.cidade,
      uf: primaryAddressData.uf,
      codigo_municipio_ibge: primaryAddressData.codigo_municipio_ibge,
      latitude: primaryAddressData.latitude,
      longitude: primaryAddressData.longitude,
      e_principal: true,
    })
  }

  // Garantir que pelo menos um seja principal se houver algum endereço
  const hasPrincipal = workingList.some((a) => a.e_principal)
  if (!hasPrincipal && workingList.length > 0) {
    workingList[0].e_principal = true
  }

  const keptIds = new Set<string>()
  const savedResults: ClientAddressModel[] = []

  for (const item of workingList) {
    const saved = await saveClientAddress({
      ...item,
      cliente: clienteId,
    })
    keptIds.add(saved.id)
    savedResults.push(saved)
  }

  // Deletar os que foram removidos pelo usuário
  for (const exId of existingIds) {
    if (!keptIds.has(exId)) {
      try {
        await pb.collection('client_addresses').delete(exId)
      } catch (err) {
        console.warn(`Erro ao excluir endereço obsoleto ${exId}:`, err)
      }
    }
  }

  return savedResults
}

/**
 * Retorna o endereço formatado em uma única linha para exibição amigável
 */
export function formatAddressDisplay(addr: Partial<ClientAddressModel> | null | undefined): string {
  if (!addr) return ''
  const parts: string[] = []
  if (addr.logradouro) {
    parts.push(addr.numero ? `${addr.logradouro}, ${addr.numero}` : addr.logradouro)
  }
  if (addr.complemento) parts.push(addr.complemento)
  if (addr.bairro) parts.push(addr.bairro)
  if (addr.cidade) parts.push(addr.uf ? `${addr.cidade} - ${addr.uf}` : addr.cidade)
  if (addr.cep) parts.push(`CEP: ${addr.cep}`)
  return parts.join(', ')
}
