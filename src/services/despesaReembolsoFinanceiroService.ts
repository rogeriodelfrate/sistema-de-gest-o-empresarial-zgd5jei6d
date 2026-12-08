// ————————————————————————————————————————————————————————————————
// Rodada 4 do ciclo de reembolso — pagamento programado no FINANCEIRO.
// A despesa de reembolso é criada server-side pelo hook
// (expense_aprovacao.js) na aprovação do gestor administrativo; aqui só
// lemos os dados de EXIBIÇÃO pelo id gravado em
// reembolso_despesa_financeiro_id (vínculo de volta na despesa de campo).
// DTO rígido — sem any. Sem escrita (o "pago" do ciclo é a Rodada 5).
// ————————————————————————————————————————————————————————————————

import pb from '@/lib/pocketbase/client'

/** Despesa do Financeiro gerada pelo reembolso (campos que o app lê). */
export interface DespesaFinanceiroReembolso {
  id: string
  descricao: string
  categoria: string
  valor: number
  data: string
  status: string
  fornecedor: string
  observacoes: string
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Lê a despesa do Financeiro vinculada a uma despesa de campo (id em
 * reembolso_despesa_financeiro_id). Null quando não há vínculo ainda ou
 * a despesa não existir/encontrar (falha de rede incluída — leitura
 * passiva de exibição). */
export async function buscarDespesaFinanceiroReembolso(
  despesaFinanceiroId: string | null | undefined,
): Promise<DespesaFinanceiroReembolso | null> {
  if (!despesaFinanceiroId) return null
  try {
    const raw = (await pb.collection('expenses').getOne(despesaFinanceiroId, {
      requestKey: null,
    })) as unknown as Record<string, unknown>
    if (!isRecord(raw) || typeof raw['id'] !== 'string') return null
    return {
      id: raw['id'],
      descricao: typeof raw['descricao'] === 'string' ? raw['descricao'] : '',
      categoria: typeof raw['categoria'] === 'string' ? raw['categoria'] : '',
      valor: typeof raw['valor'] === 'number' && !isNaN(raw['valor']) ? raw['valor'] : 0,
      data: typeof raw['data'] === 'string' ? raw['data'] : '',
      status: typeof raw['status'] === 'string' ? raw['status'] : '',
      fornecedor: typeof raw['fornecedor'] === 'string' ? raw['fornecedor'] : '',
      observacoes: typeof raw['observacoes'] === 'string' ? raw['observacoes'] : '',
    }
  } catch {
    return null
  }
}
