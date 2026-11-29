import pb from '@/lib/pocketbase/client'

export type RefuelingPaymentType = 'cartao' | 'direto' | 'particular'

export const REFUELING_PAYMENT_OPTIONS: { value: RefuelingPaymentType; label: string }[] = [
  { value: 'cartao', label: 'Cartão de abastecimento' },
  { value: 'direto', label: 'Pagamento direto' },
  { value: 'particular', label: 'Pagamento particular' },
]

export interface DespesaOperacionalInput {
  usuarioId: string
  valor: number
  dataHoraISO: string
  veiculoPlaca: string
  postoCombustivel?: string
  observacoes?: string
  reembolsavel: boolean
  litros: number
  km: number
  tipoCombustivel: string
}

/**
 * Cria a DESPESA OPERACIONAL (expense_entries) do pagamento direto.
 * Status 'lancada' = pendente de aprovação do gestor (fluxo existente);
 * 'reembolso' (campo já existente na collection) indica se é reembolsável.
 * createRule exige usuario = auth.id — criação com o usuário autenticado.
 * NÃO usa FormData: expense_entries não recebe arquivo aqui — a foto do
 * recibo permanece exclusiva do vehicle_refuelings (v0.0.859 intacto).
 * Payload usa SOMENTE campos existentes na collection.
 */
export async function criarDespesaOperacionalAbastecimento(
  input: DespesaOperacionalInput,
): Promise<string> {
  const dataDespesa = input.dataHoraISO.split('T')[0]
  const dataBR = dataDespesa.split('-').reverse().join('/')
  const descricao =
    `Abastecimento — pagamento direto — ${input.veiculoPlaca} — ${dataBR}` +
    (input.postoCombustivel ? ` — ${input.postoCombustivel}` : '')

  // Payload literal + condicionais (convenção JSVM/tipagem: sem spread dinâmico)
  let payload: Record<string, unknown> = {
    usuario: input.usuarioId,
    categoria: 'Outros',
    descricao: descricao,
    valor: input.valor,
    data_despesa: dataDespesa,
    vinculo_tipo: 'operacional',
    status: 'lancada',
    reembolso: input.reembolsavel,
  }
  if (input.observacoes) {
    payload.vinculo_outro_texto =
      `abastecimento ${input.litros}L ${input.tipoCombustivel} @ ${input.km} km` +
      (input.postoCombustivel ? ` — ${input.postoCombustivel}` : '') +
      (input.observacoes ? ` — obs: ${input.observacoes}` : '')
  }
  const created = await pb.collection('expense_entries').create<{ id: string }>(payload)
  return created.id
}
