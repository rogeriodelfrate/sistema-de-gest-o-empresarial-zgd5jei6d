import type { CustomerModel } from '@/types/erp'

/**
 * Identificação principal do cliente nas listas do módulo Propostas & Contratos:
 * nome fantasia quando existir, com fallback para a razão social (nunca vazio quando
 * a razão social está preenchida).
 * Regra permanente do usuário (v0.0.818): "tirar a razão social e colocar o nome
 * fantasia, pois é mais fácil pra identificar o cliente".
 */
export function nomeFantasiaCliente(
  cliente: Pick<CustomerModel, 'nome_razao' | 'nome_fantasia'> | undefined | null,
): string {
  const fantasia = cliente?.nome_fantasia?.trim()
  if (fantasia) return fantasia
  const razao = cliente?.nome_razao?.trim()
  if (razao) return razao
  return 'Cliente não informado'
}
