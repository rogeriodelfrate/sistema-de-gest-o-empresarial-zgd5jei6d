import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import type { AccountingInvoiceTipo } from '@/types/erp'

export type DriveScanItemStatus =
  | 'pronto'
  | 'pendente_revisao'
  | 'ja_registrado'
  | 'ignorado_devolucao'

export interface DriveScanItem {
  drive_file_id: string
  drive_file_name: string
  tamanho?: number
  data_arquivo?: string
  competencia: string // YYYY-MM
  data_emissao?: string
  numero_nota: string
  tipo: AccountingInvoiceTipo
  valor_total: number
  cliente?: string
  observacao?: string
  status: DriveScanItemStatus
  status_motivo?: string
  transcrito?: boolean
  origem_dados?: 'pdf_conteudo' | 'nome_arquivo'
}

export interface DriveScanMonthOption {
  competencia: string
  label: string
  pasta: string
  mesNum: string
}

export interface DriveScanResponse {
  ok: boolean
  drive_connected: boolean
  drive_error?: string
  total_encontrados: number
  meses: DriveScanMonthOption[]
  arquivos: DriveScanItem[]
}

export interface DriveStatusResponse {
  ok: boolean
  connected: boolean
  message: string
}

export interface DriveImportConfirmPayload {
  items: Array<{
    drive_file_id?: string
    drive_file_name?: string
    competencia: string
    data_emissao?: string
    tipo: AccountingInvoiceTipo
    numero_nota: string
    valor_total: number
    cliente?: string
    observacao?: string
  }>
}

export interface DriveImportConfirmResponse {
  ok: boolean
  total_recebidos: number
  total_criados: number
  total_ignorados: number
  total_erros: number
  criados: Array<{
    id: string
    numero_nota: string
    tipo: AccountingInvoiceTipo
    competencia: string
    valor_total: number
    cliente?: string
  }>
  ignorados: Array<{
    item: Record<string, unknown>
    motivo: string
  }>
  erros: Array<{
    item: Record<string, unknown>
    motivo: string
  }>
}

/**
 * Consulta status de prontidão do Google Drive no backend
 */
export async function checkDriveStatus(): Promise<DriveStatusResponse> {
  try {
    // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token puro
    // do SDK é rejeitado com 401 (padrão v0.0.871/872).
    const res = await pb.send<DriveStatusResponse>('/backend/v1/accounting/drive-status', {
      method: 'GET',
      headers: { Authorization: getAuthBearerToken() },
    })
    return res
  } catch (err: unknown) {
    return {
      ok: false,
      connected: false,
      message: (err as Error)?.message || 'Não foi possível verificar status do Google Drive.',
    }
  }
}

/**
 * Realiza a varredura dos arquivos no Drive para uma competência específica (ou todas de maio a nov/2026)
 */
export async function scanDriveAccountingFiles(competencia?: string): Promise<DriveScanResponse> {
  const query = competencia ? `?competencia=${encodeURIComponent(competencia)}` : ''
  const res = await pb.send<DriveScanResponse>(`/backend/v1/accounting/drive-scan${query}`, {
    method: 'GET',
    // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
    headers: { Authorization: getAuthBearerToken() },
  })
  return res
}

/**
 * Confirma e importa os itens selecionados para a coleção accounting_invoices
 */
export async function confirmDriveImport(
  payload: DriveImportConfirmPayload,
): Promise<DriveImportConfirmResponse> {
  const res = await pb.send<DriveImportConfirmResponse>(
    '/backend/v1/accounting/drive-import-confirm',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'Content-Type': 'application/json',
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        Authorization: getAuthBearerToken(),
      },
    },
  )
  return res
}
