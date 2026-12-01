import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'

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
      {
        method: 'GET',
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        headers: { Authorization: getAuthBearerToken() },
      },
    )
    return res.documentos || []
  } catch (err: unknown) {
    throw new Error(
      (err as Error)?.message || 'Não foi possível listar os documentos da pasta no Google Drive.',
    )
  }
}

/** DTO rígido do corpo da rota de envio por e-mail (POST share-email). */
export interface ShareDocEmailPayload {
  titulo: string
  link: string
  destinatario: string
  assunto?: string
  mensagem?: string
}

export interface ShareDocEmailResponse {
  ok: boolean
  sent?: boolean
  destinatario?: string
  error?: string | null
  message?: string
}

/**
 * Envia por E-MAIL (SMTP corporativo, via backend) o link de visualização
 * do documento do Drive. Retorna a resposta da rota; erro de SMTP vem em
 * `error` com sent=false (exibido em modal pela tela).
 */
export async function shareCorporateDocByEmail(
  payload: ShareDocEmailPayload,
): Promise<ShareDocEmailResponse> {
  try {
    return await pb.send<ShareDocEmailResponse>('/backend/v1/corporate/share-email', {
      method: 'POST',
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      headers: { Authorization: getAuthBearerToken() },
      body: {
        titulo: payload.titulo,
        link: payload.link,
        destinatario: payload.destinatario,
        assunto: payload.assunto,
        mensagem: payload.mensagem,
      },
    })
  } catch (err: unknown) {
    return {
      ok: false,
      sent: false,
      error:
        (err as Error)?.message ||
        'Falha de comunicação com o servidor ao enviar o e-mail do documento.',
    }
  }
}
