import pb from '@/lib/pocketbase/client'
import type { FolhaFechamentoModel } from './folhaFechamentoService'
import { labelCompetencia } from './folhaFechamentoService'

/**
 * Fase 4 do DP — folha fechada vira despesa no Financeiro.
 * Extensão modular: NÃO altera folhaFechamentoService (Fase 3) nem o motor
 * (Fase 2). Consome o resultado do fechamento (folha_fechamento) e gera UMA
 * despesa por competência, idempotente.
 *
 * Regra (Combinados, slug folha-fase4-folha-despesa):
 * - Despesa categoria "Salários", status Pendente, data = 1º dia da
 *   competência, descrição "Folha de pagamento — Mês/Ano".
 * - Valor = total líquido do fechamento (CLT + repasses PJ + Estágio).
 * - Vínculo por token "folha_fechamento:<id>" no campo observacoes
 *   (expenses não tem relation para folha_fechamento — e não criamos campo
 *   novo para não mexer em estrutura validada).
 * - IDEMPOTENTE: a geração procura a despesa pelo token antes de criar;
 *   reabrir/recalcular/reprocessar a competência não duplica.
 */

export const TOKEN_PREFIX = 'folha_fechamento:'

export interface DespesaGeradaResultado {
  despesaId: string
  criada: boolean
}

/** Busca a despesa vinculada a um fechamento (pelo token no observacoes). */
export async function buscarDespesaFechamento(
  fechamentoId: string,
): Promise<{ id: string; descricao: string; valor: number } | null> {
  try {
    const rec = await pb
      .collection('expenses')
      .getFirstListItem<{ id: string; descricao: string; valor: number }>(
        `observacoes ~ "${TOKEN_PREFIX}${fechamentoId}"`,
        { requestKey: null },
      )
    return { id: rec.id, descricao: rec.descricao, valor: Number(rec.valor || 0) }
  } catch {
    return null
  }
}

/**
 * Gera a despesa da competência fechada (idempotente). Chamada pelo
 * FechamentoFolhaTab logo após fechar a competência.
 */
export async function gerarDespesaFechamento(
  fechamento: FolhaFechamentoModel,
): Promise<DespesaGeradaResultado> {
  const existente = await buscarDespesaFechamento(fechamento.id)
  if (existente) return { despesaId: existente.id, criada: false }

  const competencia = labelCompetencia(fechamento.ano, fechamento.mes)
  const dataCompetencia = `${fechamento.ano}-${String(fechamento.mes).padStart(2, '0')}-01`
  const totalLiquido = Number(Number(fechamento.total_liquido || 0).toFixed(2))

  const rec = await pb.collection('expenses').create<{
    id: string
    descricao: string
    valor: number
  }>({
    descricao: `Folha de pagamento — ${competencia}`,
    categoria: 'Salários',
    valor: totalLiquido,
    data: dataCompetencia,
    status: 'Pendente',
    observacoes:
      `Folha de pagamento competência ${competencia} — total líquido gerado pelo fechamento ` +
      `da folha (ref ${TOKEN_PREFIX}${fechamento.id}).`,
  })
  return { despesaId: rec.id, criada: true }
}
