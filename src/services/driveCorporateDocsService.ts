import pb from '@/lib/pocketbase/client'

export interface DriveCorporateDoc {
  id: string
  drive_file_id: string
  categoria: 'crea' | 'empresa' | 'seguranca_trabalho' | 'certidoes'
  pasta_nome: string
  titulo: string
  tipo: 'pasta' | 'pdf' | 'documento' | 'planilha' | 'apresentacao' | 'imagem' | 'arquivo'
  mime_type: string
  tamanho_bytes: number
  data_modificacao: string
  link_visualizacao: string
  subtipo: string
}

export interface DriveCorporateDocsResponse {
  ok: boolean
  drive_connected: boolean
  drive_error?: string
  erros: Array<{ categoria: string; motivo: string }>
  total: number
  documentos: DriveCorporateDoc[]
}

/**
 * Lista os documentos AO VIVO da pasta do Drive correspondente à aba.
 * Cada aba mostra SOMENTE a sua pasta (sem atalhos cruzados).
 */
export async function listDriveCorporateDocs(
  categoria: DriveCorporateDoc['categoria'],
): Promise<DriveCorporateDoc[]> {
  try {
    const res = await pb.send<DriveCorporateDocsResponse>(
      `/backend/v1/corporate/drive-docs?categoria=${encodeURIComponent(categoria)}`,
      { method: 'GET' },
    )
    return res.documentos || []
  } catch (err: unknown) {
    throw new Error(
      (err as Error)?.message || 'Não foi possível listar os documentos da pasta no Google Drive.',
    )
  }
}
