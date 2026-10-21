import pb from '@/lib/pocketbase/client'

export type FleetAvariaAnexoCategoria =
  | 'boletim_ocorrencia'
  | 'orcamento'
  | 'vistoria'
  | 'laudo_pericia'
  | 'comprovante_pagamento'
  | 'outro'

export type FleetAvariaAnexoVinculo =
  | 'avaria_geral'
  | 'sinistro_geral'
  | 'sinistro_checklist'
  | 'sinistro_reparo'
  | 'sinistro_indenizacao'

export interface FleetAvariaAnexo {
  id: string
  veiculo?: string
  usage_log?: string
  sinistro_procedure?: string
  vinculo_tipo?: FleetAvariaAnexoVinculo
  vinculo_item_id?: string
  categoria: FleetAvariaAnexoCategoria
  titulo: string
  arquivo: string
  nome_original?: string
  tamanho_bytes?: number
  usuario?: string
  usuario_nome?: string
  observacoes?: string
  created: string
  updated: string
}

export interface CreateFleetAvariaAnexoInput {
  veiculo?: string
  usage_log?: string
  sinistro_procedure?: string
  vinculo_tipo?: FleetAvariaAnexoVinculo
  vinculo_item_id?: string
  categoria?: FleetAvariaAnexoCategoria
  titulo: string
  file: File
  usuario?: string
  usuario_nome?: string
  observacoes?: string
}

export const CATEGORIA_LABELS: Record<FleetAvariaAnexoCategoria, string> = {
  boletim_ocorrencia: 'Boletim de Ocorrência (BO)',
  orcamento: 'Orçamento de Reparo/Peças',
  vistoria: 'Relatório de Vistoria/Perícia',
  laudo_pericia: 'Laudo Pericial/Seguradora',
  comprovante_pagamento: 'Comprovante Pagamento/Indenização',
  outro: 'Outro Documento',
}

export function resolveAvariaAnexoUrl(anexo: FleetAvariaAnexo): string {
  if (!anexo.arquivo) return ''
  return pb.files.getURL({ id: anexo.id, collectionName: 'fleet_avaria_anexos' }, anexo.arquivo)
}

export async function uploadFleetAvariaAnexo(
  input: CreateFleetAvariaAnexoInput,
): Promise<FleetAvariaAnexo> {
  const formData = new FormData()
  if (input.veiculo) formData.append('veiculo', input.veiculo)
  if (input.usage_log) formData.append('usage_log', input.usage_log)
  if (input.sinistro_procedure) formData.append('sinistro_procedure', input.sinistro_procedure)
  if (input.vinculo_tipo) formData.append('vinculo_tipo', input.vinculo_tipo)
  if (input.vinculo_item_id) formData.append('vinculo_item_id', input.vinculo_item_id)
  formData.append('categoria', input.categoria || 'outro')
  formData.append('titulo', input.titulo || input.file.name)
  formData.append('arquivo', input.file)
  formData.append('nome_original', input.file.name)
  formData.append('tamanho_bytes', String(input.file.size))
  if (input.usuario) formData.append('usuario', input.usuario)
  if (input.usuario_nome) formData.append('usuario_nome', input.usuario_nome)
  if (input.observacoes) formData.append('observacoes', input.observacoes)

  const record = await pb.collection('fleet_avaria_anexos').create(formData)
  return record as unknown as FleetAvariaAnexo
}

export async function uploadMultipleFleetAvariaAnexos(
  items: Array<{ file: File; titulo?: string; categoria?: FleetAvariaAnexoCategoria }>,
  commonContext: {
    veiculo?: string
    usage_log?: string
    sinistro_procedure?: string
    vinculo_tipo?: FleetAvariaAnexoVinculo
    vinculo_item_id?: string
    usuario?: string
    usuario_nome?: string
    observacoes?: string
  },
): Promise<FleetAvariaAnexo[]> {
  const results: FleetAvariaAnexo[] = []
  for (const item of items) {
    const res = await uploadFleetAvariaAnexo({
      ...commonContext,
      file: item.file,
      titulo: item.titulo?.trim() || item.file.name,
      categoria: item.categoria || 'outro',
    })
    results.push(res)
  }
  return results
}

export async function listAvariaAnexosByUsageLog(usageLogId: string): Promise<FleetAvariaAnexo[]> {
  if (!usageLogId) return []
  try {
    const list = await pb.collection('fleet_avaria_anexos').getFullList({
      filter: `usage_log = "${usageLogId}"`,
      sort: '-created',
    })
    return list as unknown as FleetAvariaAnexo[]
  } catch (err) {
    console.warn('Erro ao listar anexos do log de uso:', err)
    return []
  }
}

export async function listAvariaAnexosBySinistroProcedure(
  procedureId: string,
  usageLogId?: string,
): Promise<FleetAvariaAnexo[]> {
  const filters: string[] = []
  if (procedureId) filters.push(`sinistro_procedure = "${procedureId}"`)
  if (usageLogId) filters.push(`usage_log = "${usageLogId}"`)
  if (filters.length === 0) return []

  try {
    const list = await pb.collection('fleet_avaria_anexos').getFullList({
      filter: filters.join(' || '),
      sort: '-created',
    })
    return list as unknown as FleetAvariaAnexo[]
  } catch (err) {
    console.warn('Erro ao listar anexos da ocorrência/sinistro:', err)
    return []
  }
}

export async function listAvariaAnexosCountByUsageLogs(
  usageLogIds: string[],
): Promise<Record<string, number>> {
  if (!usageLogIds || usageLogIds.length === 0) return {}
  const uniqueIds = Array.from(new Set(usageLogIds.filter(Boolean)))
  if (uniqueIds.length === 0) return {}

  const counts: Record<string, number> = {}
  uniqueIds.forEach((id) => {
    counts[id] = 0
  })

  // Busca em blocos de até 20 ids
  const chunkSize = 20
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize)
    const filter = chunk.map((id) => `usage_log = "${id}"`).join(' || ')
    try {
      const records = await pb.collection('fleet_avaria_anexos').getFullList({
        filter,
        fields: 'id,usage_log',
      })
      records.forEach((r: any) => {
        if (r.usage_log && counts[r.usage_log] !== undefined) {
          counts[r.usage_log] += 1
        }
      })
    } catch (err) {
      console.warn('Erro ao contar anexos:', err)
    }
  }

  return counts
}

export async function deleteFleetAvariaAnexo(anexoId: string): Promise<boolean> {
  try {
    await pb.collection('fleet_avaria_anexos').delete(anexoId)
    return true
  } catch (err) {
    console.error('Erro ao deletar anexo de avaria:', err)
    return false
  }
}
