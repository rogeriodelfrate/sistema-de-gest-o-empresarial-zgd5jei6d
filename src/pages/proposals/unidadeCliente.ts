import type { ClientAddressModel } from '@/types/erp'

/**
 * Identificação da UNIDADE do cliente nas listas do módulo Propostas & Contratos
 * (pedido textual do usuário, v0.0.819): "Além do nome fantasia, preciso que tenha
 * também a unidade, para que fique mais fácil identificar o cliente sem precisar
 * abrir o documento". Somente leitura/exibição — nenhum dado é gravado.
 */
export function unidadeDoEndereco(
  endereco: Pick<ClientAddressModel, 'nome_unidade'> | undefined | null,
): string | null {
  const nome = endereco?.nome_unidade?.trim()
  return nome || null
}

/**
 * Unidade a exibir para um vínculo (contrato/proposta) sem unidade própria:
 * a unidade principal do cliente. A lista vem ordenada com a principal primeiro
 * (`-e_principal,-created`, mesma ordenação de listClientAddresses), então o
 * primeiro registro do cliente é o escolhido. Nunca retorna string vazia.
 */
export function unidadePrincipalDaLista(
  enderecos: ClientAddressModel[],
  clienteId: string,
): string | null {
  if (!clienteId) return null
  const doCliente = enderecos.filter((a) => a.cliente === clienteId)
  return unidadeDoEndereco(doCliente[0])
}
