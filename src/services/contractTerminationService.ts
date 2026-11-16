import pb from '@/lib/pocketbase/client'

// ============================================================
// Encerramento de Contrato com Rateio Proporcional (v0.0.651)
// Extensão por novos módulos — NENHUMA função validada alterada.
// ============================================================

export interface ContractTerminateRequest {
  contrato_id: string
  data_final: string // YYYY-MM-DD — data real de término
}

export interface ContractTerminateFaturaInfo {
  fatura_id: string
  fatura_numero: string
  valor_rateio: number
  data_final: string
  observacao: string
  emitida_agora: boolean
  emissor: string
}

export interface ContractTerminateResponse {
  ok: boolean
  contrato_id: string
  contrato_numero: string
  status: string
  data_final: string
  valor_mensal: number
  dias_no_mes: number
  dias_considerados: number
  valor_rateio: number
  fatura_rateio: ContractTerminateFaturaInfo | null
  faturas_futuras_pendentes: number
  cron_ignorara: boolean
  error?: string
}

export interface ContractTerminateSimulateResponse {
  ok: boolean
  error?: string
  contrato?: {
    id: string
    numero: string
    nome: string
    cliente_nome: string
    status: string
    recorrente: boolean
    valor_mensal: number
  }
  data_final?: string
  valor_mensal?: number
  dias_no_mes?: number
  dias_considerados?: number
  dia_final?: number
  valor_rateio?: number
  observacao_fatura?: string
  faturas_futuras_pendentes?: number
  faturas_futuras_numeros?: string[]
  ja_tem_rateio?: boolean
  avisos?: string[]
}

export const contractTerminationService = {
  /**
   * Simula (dry-run) o rateio do encerramento: valor mensal, dias do mês,
   * dias considerados (dia 1 até a data final) e valor proporcional.
   * Nada é gravado nem transmitido — leitura apenas.
   */
  async simulate(
    contratoId: string,
    dataFinal: string,
  ): Promise<ContractTerminateSimulateResponse> {
    try {
      const qs = `contrato_id=${encodeURIComponent(contratoId)}&data_final=${encodeURIComponent(dataFinal)}`
      return await pb.send<ContractTerminateSimulateResponse>(
        `/backend/v1/contracts/terminate-simulate?${qs}`,
        { method: 'GET' },
      )
    } catch (err: any) {
      console.error('[contractTerminationService] Erro ao simular encerramento:', err)
      return { ok: false, error: err?.message || 'Falha ao simular encerramento' }
    }
  },

  /**
   * Confirma o encerramento: grava data/status "Encerrado", cria a fatura de
   * rateio com a observação canônica e agendar a emissão da última nota para
   * a data final via rotina existente (mesmo caminho validado).
   */
  async terminate(request: ContractTerminateRequest): Promise<ContractTerminateResponse> {
    try {
      return await pb.send<ContractTerminateResponse>('/backend/v1/contracts/terminate', {
        method: 'POST',
        body: request,
      })
    } catch (err: any) {
      console.error('[contractTerminationService] Erro ao encerrar contrato:', err)
      return {
        ok: false,
        contrato_id: request.contrato_id,
        contrato_numero: '',
        status: '',
        data_final: request.data_final,
        valor_mensal: 0,
        dias_no_mes: 0,
        dias_considerados: 0,
        valor_rateio: 0,
        fatura_rateio: null,
        faturas_futuras_pendentes: 0,
        cron_ignorara: false,
        error: err?.message || 'Falha ao encerrar contrato',
      }
    }
  },
}
