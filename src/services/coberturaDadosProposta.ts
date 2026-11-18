import type { CoberturaDadosEntrada, CoberturaItemEntrada } from '@/services/coberturaDocxGenerator'
import { calcularPrecoLocacao, LOCACAO_INDICES_PADRAO } from '@/types/erp'
import type { ProposalModel, QuoteItemModel } from '@/types/erp'
import pb from '@/lib/pocketbase/client'

/**
 * Proposta de Cobertura — monta os dados a partir da proposta REAL (v0.0.678).
 *
 * Regras (usuário):
 *  - Itens NÃO vêm de proposal.items: vêm de quote_items via proposal.orcamento_origem
 *    (campos reais: nome_item, quantidade, preco_unitario, subtotal).
 *  - Copia da proposta original: cliente, endereço, contato (A/C), ref (descricao),
 *    nº da proposta e data de emissão (editável no modal).
 *  - Fator = 1 + percentual/100 aplicado a valores unitários, subtotais, total e cenários.
 *  - Cenários de locação 24m/36m: PL = (PV × índice) / (Prazo/2) com índices das
 *    Configurações→Precificação (fallback LOCACAO_INDICES_PADRAO 24m=1,35 / 36m=1,65),
 *    base PV = total da proposta; PL_cobertura = PL_base × fator.
 *  - Condições (pagamento/forma/validade) espelhadas da proposta original.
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

/** Converte um quote_item em item de cobertura com valores × fator. */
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

/** Valores base (sem fator) dos cenários de locação a partir do PV da proposta. */
export function cenariosLocacaoBase(
  valorProposta: number,
  indices?: Record<number, number>,
): { valor24: number; valor36: number } {
  const pv = Math.max(0, Number(valorProposta) || 0)
  const idx = indices || LOCACAO_INDICES_PADRAO
  // calcularPrecoLocacao retorna number (PL), não objeto — v0.0.679
  const valor24 = round2(calcularPrecoLocacao(pv, 24, idx[24] ?? LOCACAO_INDICES_PADRAO[24]))
  const valor36 = round2(calcularPrecoLocacao(pv, 36, idx[36] ?? LOCACAO_INDICES_PADRAO[36]))
  return { valor24, valor36 }
}

/**
 * Cenários de locação reajustados pelo percentual.
 * PL_base = (PV × índice) / (Prazo/2); PL_cobertura = PL_base × fator
 * (equivale a reajustar o PV, pois o índice é constante).
 */
export function cenariosCobertura(c: {
  valorProposta: number
  percentual: number
  indices?: Record<number, number>
}): {
  cenario24?: string
  cenario36?: string
} {
  const fator = fatorDoPercentual(c.percentual)
  const base = cenariosLocacaoBase(c.valorProposta, c.indices)
  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(round2(v))
  return {
    cenario24:
      base.valor24 > 0 ? `Locação 24 meses: ${fmt(base.valor24 * fator)} / mês` : undefined,
    cenario36:
      base.valor36 > 0 ? `Locação 36 meses: ${fmt(base.valor36 * fator)} / mês` : undefined,
  }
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
    cenario24?: string
    cenario36?: string
    condicoesPagamento?: string
    condicoesForma?: string
    condicoesValidade?: string
    indicesLocacao?: Record<number, number>
  },
): CoberturaDadosEntrada {
  const fator = fatorDoPercentual(percentual)
  const cliente = dadosCliente(proposal)

  const itens = extras?.itens && extras.itens.length > 0 ? extras.itens : []

  const valorBase = totalProposta(proposal)
  const totalItens = itens.reduce((acc, i) => acc + i.subtotal, 0)
  const totalGeral = round2(totalItens > 0 ? totalItens : valorBase * fator)

  const cenarios =
    extras?.cenario24 || extras?.cenario36
      ? { cenario24: extras?.cenario24, cenario36: extras?.cenario36 }
      : cenariosCobertura({ valorProposta: valorBase, percentual, indices: extras?.indicesLocacao })

  const condicoesPagamento =
    extras?.condicoesPagamento ||
    [proposal.forma_pagamento_tipo, proposal.forma_pagamento_detalhe].filter(Boolean).join(' — ') ||
    '—'

  return {
    clienteNome: cliente.nome,
    clienteEndereco: cliente.endereco,
    clienteContato: cliente.contato,
    propostaRef: proposal.descricao || '',
    numeroProposta: proposal.numero || '',
    dataEmissao,
    itens,
    cenario24: cenarios.cenario24,
    cenario36: cenarios.cenario36,
    totalGeral,
    condicoesPagamento,
    condicoesForma: extras?.condicoesForma || proposal.forma_pagamento_detalhe || '',
    condicoesValidade: extras?.condicoesValidade || proposal.validade || '—',
  }
}
