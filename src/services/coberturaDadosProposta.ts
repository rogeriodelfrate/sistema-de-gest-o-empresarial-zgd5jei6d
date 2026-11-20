import type { CoberturaDadosEntrada, CoberturaItemEntrada } from '@/services/coberturaDocxGenerator'
import type { ProposalModel, QuoteItemModel } from '@/types/erp'
import pb from '@/lib/pocketbase/client'

/**
 * Proposta de Cobertura — monta os dados a partir da proposta REAL (v0.0.689).
 *
 * Regras (usuário):
 *  - Itens NÃO vêm de proposal.items: vêm de quote_items via proposal.orcamento_origem
 *    (campos reais: nome_item, quantidade, preco_unitario, subtotal).
 *  - Copia da proposta original: cliente, endereço, contato (A/C), ref (descricao),
 *    nº da proposta e data de emissão (editável no modal).
 *  - Fator = 1 + percentual/100 aplicado a valores unitários e subtotais,
 *    arredondados POR ITEM (round2 item a item — critério do usuário: a soma dos
 *    itens arredondados é o total da cobertura, com |Δ| ≤ 0,01).
 *  - SEM cenários de locação e SEM injeção de condições: o modelo Word do parceiro
 *    já traz o texto fixo; o gerador fill-in-place só troca cliente, nº, data
 *    (dd/mm/aaaa) e valores dos itens.
 *  - A proposta original NUNCA é alterada aqui.
 */

/** Soma total da proposta: prefere campo `valor`, senão soma os itens. */
export function totalProposta(proposal: ProposalModel): number {
  if (typeof proposal.valor === 'number' && proposal.valor > 0) return proposal.valor
  return 0
}

export function fatorDoPercentual(percentual: number): number {
  return 1 + percentual / 100
}

/** Converte um quote_item em item de cobertura com valores × fator (round2 por item). */
export function itemCoberturaFromQuoteItem(i: QuoteItemModel, fator: number): CoberturaItemEntrada {
  const qtd = Number(i.quantidade) || 0
  const preco = Number(i.preco_unitario) || 0
  return {
    descricao: String(i.nome_item || 'Item'),
    unidade: (i as { unidade_item?: string }).unidade_item || 'un',
    quantidade: qtd,
    preco_unitario: round2(preco * fator),
    subtotal: round2((Number(i.subtotal) || qtd * preco) * fator),
  }
}

/**
 * Itens da proposta: busca quote_items via proposal.orcamento_origem,
 * aplica o fator e devolve.
 */
export async function fetchItensCobertura(
  orcamentoOrigemId: string,
  percentual: number,
): Promise<CoberturaItemEntrada[]> {
  if (!orcamentoOrigemId) return []
  const records = await pb.collection('quote_items').getFullList({
    filter: `orcamento = "${orcamentoOrigemId}"`,
    sort: 'created',
  })
  const items = records as unknown as QuoteItemModel[]
  const fator = fatorDoPercentual(percentual)
  return items.map((i) => itemCoberturaFromQuoteItem(i, fator))
}

/** Arredonda para centavos (evita 1295,009999...). */
function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** Monta os dados de cliente/endereço/contato a partir do expand.cliente (CustomerModel). */
function dadosCliente(proposal: ProposalModel): {
  nome: string
  endereco: string
  contato: string
} {
  type ClienteExp = {
    nome_razao?: string
    nome_fantasia?: string
    logradouro?: string
    numero?: string
    bairro?: string
    cidade?: string
    uf?: string
    contato_nome?: string
  }
  const exp = (proposal.expand as { cliente?: ClienteExp } | undefined)?.cliente
  const nome = exp?.nome_razao || exp?.nome_fantasia || '—'
  const endereco =
    [
      exp?.logradouro && `${exp.logradouro}, ${exp.numero || 's/n'}`,
      exp?.bairro,
      exp?.cidade && `${exp.cidade} - ${exp.uf || ''}`,
    ]
      .filter(Boolean)
      .join(', ') || '—'
  const contato = exp?.contato_nome || '—'
  return { nome, endereco, contato }
}

/** Monta os dados completos da cobertura a partir da proposta. */
export function buildCoberturaDadosFromProposal(
  proposal: ProposalModel,
  percentual: number,
  dataEmissao: string,
  extras?: {
    itens?: CoberturaItemEntrada[]
    condicoesPagamento?: string
    condicoesForma?: string
    condicoesValidade?: string
  },
): CoberturaDadosEntrada {
  const fator = fatorDoPercentual(percentual)
  const cliente = dadosCliente(proposal)

  const itens = extras?.itens && extras.itens.length > 0 ? extras.itens : []

  const valorBase = totalProposta(proposal)
  const totalItens = itens.reduce((acc, i) => acc + i.subtotal, 0)
  const totalGeral = round2(totalItens > 0 ? totalItens : valorBase * fator)

  // Pagamento (v0.0.723): "Pagamento:" usa forma_pagamento_tipo/detalhe; "Forma
  // de Pagamento:" usa meios_pagamento (checkboxes do formulário — ex. Pix,
  // Cartão de Crédito), que é onde a forma REAL da proposta fica gravada.
  const condicoesPagamento =
    extras?.condicoesPagamento ||
    [proposal.forma_pagamento_tipo, proposal.forma_pagamento_detalhe].filter(Boolean).join(' — ') ||
    '—'
  const condicoesForma =
    extras?.condicoesForma ||
    (Array.isArray(proposal.meios_pagamento) && proposal.meios_pagamento.length > 0
      ? proposal.meios_pagamento.join(', ')
      : proposal.forma_pagamento_detalhe || '')

  return {
    clienteNome: cliente.nome,
    clienteEndereco: cliente.endereco,
    clienteContato: cliente.contato,
    propostaRef: proposal.descricao || '',
    numeroProposta: proposal.numero || '',
    dataEmissao,
    itens,
    totalGeral,
    condicoesPagamento,
    condicoesForma,
    // Validade (v0.0.723): SEMPRE texto fixo "30 dias" — a data gravada nunca
    // mais sai no documento (usuário: "não pode ser uma data").
    condicoesValidade: '30 dias',
  }
}
