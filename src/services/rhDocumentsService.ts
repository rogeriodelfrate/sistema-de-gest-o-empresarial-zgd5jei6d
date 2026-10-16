import pb from '@/lib/pocketbase/client'
import type { EmployeeModel } from '@/types/erp'

export interface RhDocumentModel {
  id: string
  titulo: string
  tipo: 'contrato' | 'manual' | 'termo' | 'outro'
  versao: string
  conteudo?: string
  arquivo?: string
  ativo: boolean
  documento_hash?: string
  created?: string
  updated?: string
}

export interface RhDocumentAssignmentModel {
  id: string
  documento: string
  funcionario: string
  enviado_em: string
  aceito_em?: string
  assinatura_url?: string
  assinatura_arquivo?: string
  progresso_leitura: number
  status: 'pendente' | 'aceito' | 'fisico_digitalizado'
  versao_aceita?: string
  documento_hash_aceito?: string
  ip_aceite?: string
  observacoes_dp?: string
  created?: string
  updated?: string
  expand?: {
    documento?: RhDocumentModel
    funcionario?: EmployeeModel
  }
}

export async function listRhDocuments(): Promise<RhDocumentModel[]> {
  try {
    return await pb.collection('rh_documents').getFullList<RhDocumentModel>({
      sort: '-created',
    })
  } catch (err) {
    console.warn('Erro ao listar rh_documents:', err)
    return []
  }
}

export async function createRhDocument(data: {
  titulo: string
  tipo: 'contrato' | 'manual' | 'termo' | 'outro'
  versao: string
  conteudo?: string
  arquivo?: File | null
  ativo?: boolean
}): Promise<RhDocumentModel> {
  const fd = new FormData()
  fd.append('titulo', data.titulo.trim())
  fd.append('tipo', data.tipo)
  fd.append('versao', data.versao.trim() || '1.0')
  if (data.conteudo) fd.append('conteudo', data.conteudo.trim())
  fd.append('ativo', data.ativo !== false ? 'true' : 'false')
  if (data.arquivo) {
    fd.append('arquivo', data.arquivo)
  }

  // Gera hash simples para integridade
  const hashSource = `${data.titulo}_${data.versao}_${Date.now()}`
  fd.append('documento_hash', btoa(hashSource).slice(0, 32))

  return await pb.collection('rh_documents').create<RhDocumentModel>(fd)
}

export async function updateRhDocument(
  id: string,
  data: {
    titulo?: string
    tipo?: 'contrato' | 'manual' | 'termo' | 'outro'
    versao?: string
    conteudo?: string
    arquivo?: File | null
    ativo?: boolean
  },
): Promise<RhDocumentModel> {
  const fd = new FormData()
  if (data.titulo !== undefined) fd.append('titulo', data.titulo.trim())
  if (data.tipo !== undefined) fd.append('tipo', data.tipo)
  if (data.versao !== undefined) fd.append('versao', data.versao.trim())
  if (data.conteudo !== undefined) fd.append('conteudo', data.conteudo.trim())
  if (data.ativo !== undefined) fd.append('ativo', data.ativo ? 'true' : 'false')
  if (data.arquivo) fd.append('arquivo', data.arquivo)

  return await pb.collection('rh_documents').update<RhDocumentModel>(id, fd)
}

export async function assignDocumentToEmployees(
  documentoId: string,
  funcionarioIds: string[],
  observacoes?: string,
): Promise<number> {
  let createdCount = 0
  const nowIso = new Date().toISOString()

  for (const fId of funcionarioIds) {
    try {
      await pb.collection('rh_document_assignments').create({
        documento: documentoId,
        funcionario: fId,
        enviado_em: nowIso,
        progresso_leitura: 0,
        status: 'pendente',
        observacoes_dp: observacoes || '',
      })
      createdCount++
    } catch (err) {
      console.warn(`Erro ao vincular documento ${documentoId} ao func ${fId}:`, err)
    }
  }

  return createdCount
}

export async function listAssignmentsByEmployee(
  funcionarioId: string,
): Promise<RhDocumentAssignmentModel[]> {
  try {
    return await pb.collection('rh_document_assignments').getFullList<RhDocumentAssignmentModel>({
      filter: `funcionario = "${funcionarioId}"`,
      sort: '-created',
      expand: 'documento',
    })
  } catch (err) {
    console.warn('Erro ao listar atribuições do colaborador:', err)
    return []
  }
}

export async function listAllAssignments(): Promise<RhDocumentAssignmentModel[]> {
  try {
    return await pb.collection('rh_document_assignments').getFullList<RhDocumentAssignmentModel>({
      sort: '-created',
      expand: 'documento,funcionario',
    })
  } catch (err) {
    console.warn('Erro ao listar todas as atribuições de documentos:', err)
    return []
  }
}

export async function acceptDocumentAssignment(
  assignmentId: string,
  data: {
    assinaturaDataUrl: string
    versao: string
    documentoHash?: string
  },
): Promise<RhDocumentAssignmentModel> {
  const payload: Record<string, any> = {
    status: 'aceito',
    aceito_em: new Date().toISOString(),
    progresso_leitura: 100,
    assinatura_url: data.assinaturaDataUrl,
    versao_aceita: data.versao,
    documento_hash_aceito: data.documentoHash || '',
  }

  return await pb
    .collection('rh_document_assignments')
    .update<RhDocumentAssignmentModel>(assignmentId, payload)
}

// Aliases para máxima facilidade de uso
export const listPendingAssignmentsForEmployee = listAssignmentsByEmployee

export async function acknowledgeAssignmentWithSignature(
  assignmentId: string,
  assinaturaDataUrl: string,
  versao: string,
  documentoHash?: string,
): Promise<RhDocumentAssignmentModel> {
  return acceptDocumentAssignment(assignmentId, {
    assinaturaDataUrl,
    versao,
    documentoHash,
  })
}

export async function uploadPhysicalSignedAssignment(
  assignmentId: string,
  arquivo: File,
  observacoes?: string,
): Promise<RhDocumentAssignmentModel> {
  const fd = new FormData()
  fd.append('assinatura_arquivo', arquivo)
  fd.append('status', 'fisico_digitalizado')
  fd.append('aceito_em', new Date().toISOString())
  fd.append('progresso_leitura', '100')
  if (observacoes) {
    fd.append('observacoes_dp', observacoes)
  }

  return await pb
    .collection('rh_document_assignments')
    .update<RhDocumentAssignmentModel>(assignmentId, fd)
}

export function getRhDocumentFileUrl(doc: RhDocumentModel): string | null {
  if (!doc.arquivo) return null
  return pb.files.getUrl(doc, doc.arquivo)
}

export function getAssignmentFileUrl(
  assignment: RhDocumentAssignmentModel,
  fileName?: string,
): string | null {
  const f = fileName || assignment.assinatura_arquivo
  if (!f) return null
  return pb.files.getUrl(assignment, f)
}
