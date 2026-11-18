import type { CoberturaDadosEntrada, CoberturaItemEntrada } from '@/services/coberturaDocxGenerator'
import type { ProposalModel, QuoteItemModel } from '@/types/erp'
import pb from '@/lib/pocketbase/client'

/**
 * Proposta de Cobertura — monta os dados a partir da proposta REAL (v0.0.676).
 *
 * Regras (usuário):
 *  - Copia da proposta original: cliente/nome, endereço, contato (A/C), ref/objetivo,
 *    nº da proposta e data de emissão (editável no modal).
 *  - Itens: nome, quantidade, valor unitário × fator, subtotal × fator. Fator = 1 + %/100.
 *  - Cenários de locação 24m/36m × fator (PL=(PV×índice)/(Prazo/2) — reajustar o PL
 *    pelo fator equivale a reajustar o PV, pois o índice é constante).
 *  - Condições (pagamento/forma/validade) espelhadas da proposta original.
 *  - A proposta original NUNCA é alterada aqui.
 */

/** Soma total da proposta: prefere campo `valor`, senão soma os itens. */
export function totalProposta(proposal: ProposalModel): number {
  if (typeof proposal.valor === 'number' && proposal.valor > 0) return proposal.valor
  return (proposal.items || []).reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0)
}

export function fatorDoPercentual(percentual: number): number {
  return 1 + percentual / 100
}

/** Itens prontos para a cobertura, com valores × fator, a partir da proposal em memória. */
export function itensCoberturaFromProposal(
  proposal: ProposalModel,
  percentual: number,
): CoberturaItemEntrada[] {
  const fator = fatorDoPercentual(percentual)
  return (proposal.items || []).map((i) => {
    const qtd = Number(i.quantidade) || 0
    const preco = Number(i.preco_unitario) || 0
    return {
      descricao: String(i.descricao || i.nome || 'Item'),
      unidade: i.unidade || undefined,
      quantidade: qtd,
      preco_unitario: preco * fator,
      subtotal: (Number(i.subtotal) || qtd * preco) * fator,
    }
  })
}

/**
 * Itens da proposta quando ela está em modo "lista" (sem items em memória):
 * busca quote_items via orcamento_origem, aplica o fator e devolve.
 */
export async function fetchItensCobertura(
  propostaId: string,
  percentual: number,
): Promise<CoberturaItemEntrada[]> {
  if (!propostaId) return []
  const records = await pb.collection('quote_items').getFullList({
    filter: `orcamento = "${propostaId}"`,
    sort: 'created',
  })
  const items = records as unknown as QuoteItemModel[]
  const fator = fatorDoPercentual(percentual)
  return items.map((i) => {
    const qtd = Number(i.quantidade) || 0
    const preco = Number(i.preco_unitario) || 0
    return {
      descricao: String(i.descricao || 'Item'),
      unidade: i.unidade || undefined,
      quantidade: qtd,
      preco_unitario: preco * fator,
      subtotal: (Number(i.subtotal) || qtd * preco) * fator,
    }
  })
}

/** Arredonda para centavos (evita 1295,009999...). */
function round2(v: number): number {
  return Math.round(v * 100) / 100
}

export interface CenariosCoberturaEntrada {
  valor24: number
  valor36: number
  percentual: number
}

/**
 * Cenários de locação reajustados pelo percentual.
 * Base PL = (PV × índice) / (Prazo/2); reajustar PL × fator ≡ reajustar PV × fator.
 * Para reajustar sem recalcular a partir do PV, basta aplicar o fator ao PL já calculado.
 */
export function cenariosCobertura(c: CenariosCoberturaEntrada): {
  cenario24?: string
  cenario36?: string
} {
  const fator = fatorDoPercentual(c.percentual)
  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(round2(v))
  return {
    cenario24: c.valor24 > 0 ? `Locação 24 meses: ${fmt(c.valor24 * fator)} / mês` : undefined,
    cenario36: c.valor36 > 0 ? `Locação 36 meses: ${fmt(c.valor36 * fator)} / mês` : undefined,
  }
}

export interface CenariosCoberturaInversaEntrada {
  /** PL já exibido na proposta (24m, com índice 1,35 aplicado) */
  pl24: number
  /** PL já exibido na proposta (36m, com índice 1,65 aplicado) */
  pl36: number
  percentual: number
}

/**
 * Quando a proposta já traz o PL calculado, volta ao PV base e recalcula
 * PL_novo = ((PL_atual / índice) × fator × índice) / 1 = PL_atual × fator,
 * pois o índice é constante. Função existe para deixar explícito o passo.
 */
export function cenariosCoberturaInversa(c: CenariosCoberturaInversaEntrada): {
  cenario24?: string
  cenario36?: string
} {
  return cenariosCobertura({ valor24: c.pl24, valor36: c.pl36, percentual: c.percentual })
}

/** Dados de contato/endereço do cliente (expand ou campos de texto da proposta). */
function dadosCliente(
  proposal: ProposalModel,
  cliente?: { name?: string; razao_social?: string } | null,
): {
  nome: string
  endereco: string
  contato: string
} {
  const exp =
    cliente ||
    (proposal.expand as { cliente?: { name?: string; razao_social?: string } } | undefined)?.cliente
  const nome =
    exp?.razao_social ||
    exp?.name ||
    (proposal.expand as { cliente?: { name?: string } } | undefined)?.cliente?.name ||
    '—'
  const endereco =
    [
      (exp as { endereco?: string } | undefined)?.endereco,
      (exp as { cidade?: string } | undefined)?.cidade,
      (exp as { uf?: string } | undefined)?.uf,
    ]
      .filter(Boolean)
      .join(', ') || '—'
  const contato = (exp as { contato?: string } | undefined)?.contato || '—'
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
  },
): CoberturaDadosEntrada {
  const fator = fatorDoPercentual(percentual)
  const cliente = dadosCliente(proposal)

  const itens =
    extras?.itens && extras.itens.length > 0
      ? extras.itens
      : itensCoberturaFromProposal(proposal, percentual)

  const totalItens = itens.reduce((acc, i) => acc + i.subtotal, 0)
  const totalGeral = round2(totalItens > 0 ? totalItens : totalProposta(proposal) * fator)

  return {
    clienteNome: cliente.nome,
    clienteEndereco: cliente.endereco,
    clienteContato: cliente.contato,
    propostaRef: proposal.ref || proposal.objetivo || '',
    numeroProposta: proposal.numero || '',
    dataEmissao,
    itens,
    cenario24: extras?.cenario24,
    cenario36: extras?.cenario36,
    totalGeral,
    condicoesPagamento: extras?.condicoesPagamento || proposal.forma_pagamento || '—',
    condicoesForma: extras?.condicoesForma || '',
    condicoesValidade: extras?.condicoesValidade || proposal.validade || '—',
  }
}
