import pb from '@/lib/pocketbase/client'
import { ProposalModel } from '@/types/erp'
import { incrementVersion } from './proposalNumberService'
import { listSiblingProposalVersions, saveProposalVersionSnapshot } from './proposalVersionService'
import { calculateProposalTotals } from '@/lib/proposalDiscounts'

export interface PriceUpdateItemDiff {
  itemId: string
  ambiente: string
  sistema_nome: string
  nome_item: string
  produtoId: string | null
  manual: boolean
  tipo: 'produto' | 'servico'
  quantidade: number
  descontoPercentual: number
  precoAntigo: number
  precoNovo: number
  subtotalAntigo: number
  subtotalNovo: number
}

export interface PriceUpdateDiff {
  items: PriceUpdateItemDiff[]
  changedCount: number
  manualCount: number
  totalAntigo: number
  totalNovo: number
}

interface FlatQuoteItem {
  id: string
  ambiente: string
  grupo_nome: string
  sistema_id: string | null
  sistema_nome: string
  produto: string | null
  nome_item: string
  quantidade: number
  preco_unitario: number
  desconto_percentual: number
  subtotal: number
  tipo_item: string
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Subtotal de item: quantidade × preço unitário − desconto percentual (padrão do formulário). */
function calcSubtotal(qtd: number, pu: number, descPct: number): number {
  const bruto = qtd * pu
  return round2(bruto - (bruto * (descPct || 0)) / 100)
}

/**
 * Busca os itens atuais da proposta (quote_items do orcamento_origem), compara o preço
 * unitário gravado de cada item vinculado a produto com o preço de venda ATUAL do produto
 * no banco e recalcula o total em cadeia (descontos de serviços/materiais + frete),
 * pelo mesmo pipeline do formulário (calculateProposalTotals).
 * Itens manuais (sem produto) entram marcados e mantêm o preço.
 */
export async function computeProposalPriceDiff(proposal: ProposalModel): Promise<PriceUpdateDiff> {
  const quoteId = proposal.orcamento_origem || proposal.id
  if (!quoteId) {
    throw new Error('Proposta sem orçamento de origem vinculado.')
  }

  // Recarrega a proposta para garantir descontos/frete/valores frescos
  const fresh = (await pb.collection('proposals').getOne(proposal.id)) as any

  const items = (await pb.collection('quote_items').getFullList<FlatQuoteItem>({
    filter: `orcamento = "${quoteId}"`,
    sort: 'created',
  })) as any[]

  // Preço de venda ATUAL de cada produto envolvido
  const produtoIds = Array.from(
    new Set(items.map((it) => it.produto).filter((pid): pid is string => Boolean(pid))),
  )
  const priceByProduct = new Map<string, number>()
  for (const pid of produtoIds) {
    try {
      const prod = await pb.collection('products').getOne(pid)
      priceByProduct.set(pid, round2(prod?.preco_venda || 0))
    } catch (err) {
      console.warn(`Produto ${pid} não encontrado; item tratado como manual:`, err)
    }
  }

  const diffItems: PriceUpdateItemDiff[] = []
  let totalServicosBruto = 0
  let totalMateriaisBruto = 0
  let changedCount = 0
  let manualCount = 0

  for (const it of items) {
    const qtd = Number(it.quantidade) || 1
    const descPct = Number(it.desconto_percentual) || 0
    const puAtual = round2(Number(it.preco_unitario) || 0)
    const manual = !it.produto || !priceByProduct.has(it.produto)

    let puNovo = puAtual
    if (!manual && it.produto) {
      puNovo = priceByProduct.get(it.produto) || 0
    } else {
      manualCount += 1
    }

    const subAntigo =
      Number(it.subtotal) > 0 ? round2(Number(it.subtotal)) : calcSubtotal(qtd, puAtual, descPct)
    const subNovo = calcSubtotal(qtd, puNovo, descPct)

    if (round2(puNovo) !== puAtual) changedCount += 1

    const tipo: 'produto' | 'servico' = it.tipo_item === 'servico' ? 'servico' : 'produto'
    if (tipo === 'servico') {
      totalServicosBruto += subAntigo
    } else {
      totalMateriaisBruto += subAntigo
    }

    diffItems.push({
      itemId: it.id,
      ambiente: it.ambiente || 'Geral',
      sistema_nome: it.sistema_nome || it.grupo_nome || '',
      nome_item: it.nome_item || '',
      produtoId: it.produto || null,
      manual,
      tipo,
      quantidade: qtd,
      descontoPercentual: descPct,
      precoAntigo: puAtual,
      precoNovo: puNovo,
      subtotalAntigo: subAntigo,
      subtotalNovo: subNovo,
    })
  }

  const descontos = {
    desconto_servicos_valor: Number(fresh.desconto_servicos_valor) || 0,
    desconto_servicos_tipo: (fresh.desconto_servicos_tipo || 'percentual') as
      | 'percentual'
      | 'valor',
    desconto_materiais_valor: Number(fresh.desconto_materiais_valor) || 0,
    desconto_materiais_tipo: (fresh.desconto_materiais_tipo || 'percentual') as
      | 'percentual'
      | 'valor',
  }
  const frete = Number(fresh.frete) || 0

  // Total antigo reconstruído pelo mesmo pipeline do formulário
  const calcAntigo = calculateProposalTotals(totalServicosBruto, totalMateriaisBruto, descontos)
  const totalAntigo = round2(calcAntigo.totalGeral + frete)

  // Total novo: mesmos descontos de bloco/frete, subtotais recalculados
  const servicosNovo = diffItems
    .filter((d) => d.tipo === 'servico')
    .reduce((acc, d) => acc + d.subtotalNovo, 0)
  const materiaisNovo = diffItems
    .filter((d) => d.tipo === 'produto')
    .reduce((acc, d) => acc + d.subtotalNovo, 0)
  const calcNovo = calculateProposalTotals(servicosNovo, materiaisNovo, descontos)
  const totalNovo = round2(calcNovo.totalGeral + frete)

  return {
    items: diffItems,
    changedCount,
    manualCount,
    totalAntigo,
    totalNovo,
  }
}

/**
 * Aplica a atualização confirmada:
 * 1. Grava o snapshot da versão anterior em proposal_versions (ANTES de qualquer gravação).
 * 2. Atualiza preco_unitario/subtotal dos quote_items que mudaram.
 * 3. Recalcula o total da proposta em cadeia (calculateProposalTotals + frete).
 * 4. Sobe a versão (maior versão entre as irmãs + 1), grava historico_versoes e o
 *    snapshot da nova versão em proposal_versions.
 * Somente chamada após confirmação do usuário — nenhum dado é tocado antes disso.
 */
export async function applyProposalPriceUpdate(params: {
  proposal: ProposalModel
  diff: PriceUpdateDiff
  userId?: string
  userName?: string
}): Promise<{ newVersion: string; newTotal: number; updatedItems: number }> {
  const { proposal, diff, userId, userName } = params
  const quoteId = proposal.orcamento_origem || proposal.id
  if (!quoteId) {
    throw new Error('Proposta sem orçamento de origem vinculado.')
  }

  const fresh = (await pb.collection('proposals').getOne(proposal.id)) as any
  const oldVersion = fresh.versao || proposal.versao || '1.0'
  const frete = Number(fresh.frete) || 0
  const descontos = {
    desconto_servicos_valor: Number(fresh.desconto_servicos_valor) || 0,
    desconto_servicos_tipo: (fresh.desconto_servicos_tipo || 'percentual') as
      | 'percentual'
      | 'valor',
    desconto_materiais_valor: Number(fresh.desconto_materiais_valor) || 0,
    desconto_materiais_tipo: (fresh.desconto_materiais_tipo || 'percentual') as
      | 'percentual'
      | 'valor',
  }

  const servicosNovo = diff.items
    .filter((d) => d.tipo === 'servico')
    .reduce((acc, d) => acc + d.subtotalNovo, 0)
  const materiaisNovo = diff.items
    .filter((d) => d.tipo === 'produto')
    .reduce((acc, d) => acc + d.subtotalNovo, 0)
  const calc = calculateProposalTotals(servicosNovo, materiaisNovo, descontos)
  const valorFinal = round2(calc.totalGeral + frete)

  const toSnapshotItem = (d: PriceUpdateItemDiff) => ({
    orcamento: quoteId,
    ambiente: d.ambiente,
    grupo_nome: d.sistema_nome || 'Geral',
    sistema_id: null,
    sistema_nome: d.sistema_nome,
    produto: d.produtoId,
    nome_item: d.nome_item,
    quantidade: d.quantidade,
    preco_unitario: d.manual ? d.precoAntigo : d.precoNovo,
    desconto_percentual: d.descontoPercentual,
    subtotal: d.manual ? d.subtotalAntigo : d.subtotalNovo,
    tipo_item: d.tipo,
  })

  // 1. Snapshot imutável da versão anterior (antes de tocar em qualquer dado)
  await saveProposalVersionSnapshot({
    proposalId: proposal.id,
    version: oldVersion,
    proposalNumber: proposal.numero,
    proposalData: { ...fresh, valor: proposal.valor || diff.totalAntigo },
    items: diff.items.map(toSnapshotItem),
    totalValue: Number(proposal.valor) || diff.totalAntigo,
    userId,
    observation: 'Versão arquivada automaticamente antes da atualização de preços dos itens',
  })

  // 2. Gravar os preços novos nos quote_items que mudaram
  let updatedItems = 0
  for (const d of diff.items) {
    if (d.manual) continue
    if (round2(d.precoNovo) === round2(d.precoAntigo)) continue
    await pb.collection('quote_items').update(d.itemId, {
      preco_unitario: d.precoNovo,
      subtotal: d.subtotalNovo,
    })
    updatedItems += 1
  }

  // 3. Nova versão: maior versão entre as irmãs + 1 (mesma regra do formulário)
  let highestVersion = oldVersion
  try {
    const siblings = await listSiblingProposalVersions(proposal.numero, true)
    for (const sib of siblings) {
      const vSib = sib.versao || '1.0'
      const partsSib = String(vSib).split('.')
      const partsHigh = String(highestVersion).split('.')
      const majorSib = parseInt(partsSib[0], 10) || 1
      const minorSib = parseInt(partsSib[1], 10) || 0
      const majorHigh = parseInt(partsHigh[0], 10) || 1
      const minorHigh = parseInt(partsHigh[1], 10) || 0
      if (majorSib > majorHigh || (majorSib === majorHigh && minorSib > minorHigh)) {
        highestVersion = String(vSib)
      }
    }
  } catch (_) {
    // fallback: incrementa a partir da própria
  }
  const newVersion = incrementVersion(highestVersion)

  // 4. historico_versoes: entrada da nova versão por cima
  const existingHistory = Array.isArray(fresh.historico_versoes) ? [...fresh.historico_versoes] : []
  const hasOldInHist = existingHistory.some((h: any) => h?.versao === oldVersion)
  if (!hasOldInHist) {
    existingHistory.unshift({
      versao: oldVersion,
      data_alteracao: fresh.updated || new Date().toISOString(),
      descricao_resumo: `Versão ${oldVersion} (antes da atualização de preços)`,
      valor: Number(proposal.valor) || 0,
      numero: proposal.numero,
    })
  }
  existingHistory.unshift({
    versao: newVersion,
    data_alteracao: new Date().toISOString(),
    usuario: userId,
    usuario_nome: userName,
    descricao_resumo: `Atualização de preços dos itens aplicada sobre a ver ${oldVersion} (${updatedItems} item(ns) alterado(s))`,
    valor: valorFinal,
    numero: proposal.numero,
  })

  // 5. Snapshot da nova versão em proposal_versions
  await saveProposalVersionSnapshot({
    proposalId: proposal.id,
    version: newVersion,
    proposalNumber: proposal.numero,
    proposalData: { ...fresh, valor: valorFinal, versao: newVersion },
    items: diff.items.map(toSnapshotItem),
    totalValue: valorFinal,
    userId,
    observation: `Atualização de preços dos itens aplicada sobre a ver ${oldVersion}`,
  })

  // 6. Gravar proposta: valor recalculado + versão nova + histórico
  await pb.collection('proposals').update(proposal.id, {
    valor: valorFinal,
    versao: newVersion,
    historico_versoes: existingHistory,
  })

  return { newVersion, newTotal: valorFinal, updatedItems }
}
