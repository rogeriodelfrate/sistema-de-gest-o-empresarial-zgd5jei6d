import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'

export interface ContractValidationItem {
  id: string
  numero: string
  nome: string
  cliente_id: string
  cliente_nome: string
  valido: boolean
  pendencias: string[]
  itens_total: number
  baseUsada?: number
  valorMensal?: number
  periodoRateio?: string
  dataEncerramento?: string
  retencao_iss?: {
    deveReter: boolean
    tipoRetencao: number
    tipoRetencaoLabel: string
    aliquotaEfetivaIss: number
    aliquotaSimplesTotal: number
    motivo: string
    itensMistosConflitantes: boolean
  } | null
  status: string
  recorrente: boolean
  automatico: boolean
  dia_referencia: number
  valor_mensal: number
}

export interface ContractValidationResponse {
  ok: boolean
  total: number
  aptos: number
  com_pendencias: number
  relatorio: ContractValidationItem[]
  error?: string
}

export interface ContractRoutineExecutionResult {
  contrato_id: string
  numero: string
  nome: string
  status: 'SUCESSO_EMITIDO' | 'FATURAS_GERADAS' | 'JA_EMITIDA' | 'PENDENCIA' | 'PULADO'
  motivo?: string
  pendencias?: string[]
  faturas?: Array<{
    numero: string
    tipo: 'servico' | 'produto'
    tipoDoc: 'NFS-e' | 'NF-e'
    valor: number
  }>
  emissoes?: Array<{
    fatura: string
    sucesso: boolean
    referencia?: string
    status?: string
    mensagem?: string
    erro?: string
  }>
}

export interface ContractRoutineResponse {
  ok: boolean
  total_contratos_avaliados: number
  faturas_criadas: number
  faturas_emitidas: number
  resultados: ContractRoutineExecutionResult[]
  error?: string
}

export interface ContractCleanupResponse {
  ok: boolean
  mensagem: string
  total_contratos_limpos: number
  total_linhas_removidas: number
  contratos_limpos: Array<{
    id: string
    numero: string
    nome: string
    linhas_removidas: number
    linhas_restantes: number
  }>
  error?: string
}

export const contractRoutineService = {
  /**
   * Valida um ou todos os contratos quanto aos requisitos fiscais e cadastrais
   * (NCM/CFOP, LC 116/Cód Municipal, E-mail do Tomador, CPF/CNPJ, etc.)
   */
  async validate(contratoId?: string): Promise<ContractValidationResponse> {
    try {
      const res = await pb.send<ContractValidationResponse>(
        '/backend/v1/contracts/validate-routine',
        {
          method: 'POST',
          body: {
            contrato_id: contratoId || '',
          },
          // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
          // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
          headers: { Authorization: getAuthBearerToken() },
        },
      )
      return res
    } catch (err: any) {
      console.error('[contractRoutineService] Erro ao validar:', err)
      return {
        ok: false,
        total: 0,
        aptos: 0,
        com_pendencias: 0,
        relatorio: [],
        error: err?.message || 'Falha na validação de contratos',
      }
    }
  },

  /**
   * Executa a rotina de faturamento e emissão de contratos.
   * Pode ser para um contrato específico ou para todos vencidos no período.
   * Se force = true, ignora dia_referencia e processa de imediato.
   */
  async runRoutine(options?: {
    contratoId?: string
    force?: boolean
  }): Promise<ContractRoutineResponse> {
    try {
      const res = await pb.send<ContractRoutineResponse>('/backend/v1/contracts/run-routine', {
        method: 'POST',
        body: {
          contrato_id: options?.contratoId || '',
          force: Boolean(options?.force),
        },
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: { Authorization: getAuthBearerToken() },
      })
      return res
    } catch (err: any) {
      console.error('[contractRoutineService] Erro ao rodar rotina:', err)
      return {
        ok: false,
        total_contratos_avaliados: 0,
        faturas_criadas: 0,
        faturas_emitidas: 0,
        resultados: [],
        error: err?.message || 'Erro ao executar rotina de contratos',
      }
    }
  },

  /**
   * Varre todos os contratos e remove apenas linhas completamente vazias de itens_json.
   * Não altera itens com conteúdo nem faturamento/itens de OS.
   */
  async cleanupEmptyItems(): Promise<ContractCleanupResponse> {
    try {
      const res = await pb.send<ContractCleanupResponse>(
        '/backend/v1/contracts/cleanup-empty-items',
        {
          method: 'POST',
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: { Authorization: getAuthBearerToken() },
        },
      )
      return res
    } catch (err: any) {
      console.error('[contractRoutineService] Erro ao limpar linhas vazias:', err)
      return {
        ok: false,
        mensagem: 'Falha ao executar limpeza de linhas vazias',
        total_contratos_limpos: 0,
        total_linhas_removidas: 0,
        contratos_limpos: [],
        error: err?.message || 'Erro ao limpar linhas vazias',
      }
    }
  },
}
