import {
  getPricingSettings,
  getComponentsForType,
  calculateOfficialPrice,
  calculateResultingMarkup,
} from '@/services/pricingService'
import { DEFAULT_PRODUTOS_COMPONENTS, DEFAULT_SERVICOS_COMPONENTS } from '@/services/pricingService'
import pb from '@/lib/pocketbase/client'

/**
 * AUTOMAÇÃO DO CONTROLE DE OBRAS — Custo estimado de execução.
 *
 * Regra do usuário: o custo estimado é a soma dos totais dos itens de
 * SERVIÇOS e PRODUTOS da proposta vinculada, cada um DIVIDIDO pelo seu
 * markup da aba de precificação vigente no momento:
 *
 *   custo = Σ (total do item ÷ markup do item)
 *
 * O resultado é um SNAPSHOT: é gravado no projeto (orcamento_previsto e
 * desdobramentos) no momento da criação da obra ou do vínculo da proposta,
 * e não muda depois se preços/markups mudarem.
 *
 * Cadeia de fallback por item (ordem exigida pelo usuário):
 *   1) markup do próprio item/produto (products.markup);
 *   2) preço oficial pela precificação (calculateOfficialPrice sobre o custo
 *      unitário; razão PV/PC quando só há os dois preços);
 *   3) markup GERAL da cadeia do tipo do item em pricing_settings — serviços
 *      usam a cadeia de serviços (54,5% → divisor 0,4550 → 2,1978x) e
 *      produtos a de produtos (48% → divisor 0,52 → 1,9231x); lido da
 *      configuração vigente, nunca hardcodado;
 *   4) ÚLTIMO recurso: o próprio valor de venda, contabilizado em
 *      itensSemMarkup. O salvamento nunca é travado por falta de markup.
 */

export interface CustoEstimadoResult {
  custoTotal: number
  custoProdutos: number // vira orcamento_materiais_previsto
  custoServicos: number // vira orcamento_mo_previsto
  itensAvaliados: number
  itensSemMarkup: number
}

export interface ItemParaCustoEstimado {
  tipoItem: 'produto' | 'servico'
  total: number
  markup: number // <= 0 = markup desconhecido (sem divisão)
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Markup GERAL da cadeia do tipo do item na aba de precificação: soma dos
 * percentuais ativos → divisor (100 - %)/100 → markup 1/divisor. Lido da
 * pricing_settings vigente; se a leitura falhar, usa os componentes padrão
 * (serviços 54,5% → 2,1978x; produtos 48% → 1,9231x). Não é hardcode: são os
 * mesmos defaults oficiais da aba.
 */
export function resolverMarkupGeralDaCadeia(
  tipo: 'Produto' | 'Serviço',
  settings: any | null | undefined,
): number {
  const comps = getComponentsForType(settings, tipo)
  const calc = calculateOfficialPrice(100, comps)
  return !calc.isBlocked && calc.markupResultante > 0 ? calc.markupResultante : 0
}

/**
 * Núcleo puro do cálculo (testável sem banco).
 */
export function calcularCustoEstimadoPorItens(itens: ItemParaCustoEstimado[]): CustoEstimadoResult {
  let custoProdutos = 0
  let custoServicos = 0
  let itensSemMarkup = 0

  for (const item of itens) {
    const total = Math.max(0, Number(item.total) || 0)
    const markup = Number(item.markup) || 0

    if (markup > 0 && total > 0) {
      const custo = total / markup
      if (item.tipoItem === 'servico') custoServicos += custo
      else custoProdutos += custo
    } else {
      // Defensivo: markup ausente/zero — não divide por zero.
      if (total > 0) {
        if (item.tipoItem === 'servico') custoServicos += total
        else custoProdutos += total
        itensSemMarkup++
      }
    }
  }

  custoProdutos = round2(custoProdutos)
  custoServicos = round2(custoServicos)

  return {
    custoTotal: round2(custoProdutos + custoServicos),
    custoProdutos,
    custoServicos,
    itensAvaliados: itens.length,
    itensSemMarkup,
  }
}

/**
 * Resolve o markup vigente de um item a partir do cadastro do produto/serviço:
 * 1) products.markup (gravado pela aba de precificação);
 * 2) cadeia oficial de precificação (pricing_settings) aplicada ao custo unitário;
 * 3) razão preco_venda / custo_unitario;
 * 4) markup GERAL da cadeia do tipo do item (serviços 2,1978x / produtos 1,9231x
 *    com os percentuais vigentes em pricing_settings);
 * 0 se nada for determinável (chamador trata sem divisão — último recurso).
 */
export async function resolverMarkupVigente(
  produto: { markup?: number; custo_unitario?: number; preco_venda?: number; tipo?: string } | null,
): Promise<number> {
  if (!produto) return 0
  const mk = Number(produto.markup) || 0
  if (mk > 0) return mk

  const tipo = (produto.tipo === 'Serviço' ? 'Serviço' : 'Produto') as 'Produto' | 'Serviço'
  const custo = Number(produto.custo_unitario) || 0
  if (custo > 0) {
    try {
      const settings = await getPricingSettings()
      const calc = calculateOfficialPrice(custo, getComponentsForType(settings, tipo))
      if (!calc.isBlocked && calc.markupResultante > 0) return calc.markupResultante
    } catch {
      /* segue para a razão direta */
    }
    const pv = Number(produto.preco_venda) || 0
    if (pv > 0) return calculateResultingMarkup(pv, custo)
  }

  const settings = await getPricingSettings().catch(() => null)
  return resolverMarkupGeralDaCadeia(tipo, settings)
}

function fallbackComponentsFor(tipo: 'Produto' | 'Serviço') {
  return tipo === 'Serviço' ? DEFAULT_SERVICOS_COMPONENTS : DEFAULT_PRODUTOS_COMPONENTS
}

/**
 * Calcula o custo estimado de uma obra a partir da PROPOSTA vinculada
 * (contratos não têm vínculo direto com projects — chegam via proposta).
 * Retorna null quando não há proposta/orçamento com itens utilizáveis.
 */
export async function calcularCustoEstimadoDeProposta(
  propostaId: string,
): Promise<CustoEstimadoResult | null> {
  if (!propostaId) return null

  const proposta = await pb.collection('proposals').getOne<any>(propostaId, {
    requestKey: null,
  })
  const orcamentoId = proposta?.orcamento_origem
  if (!orcamentoId) return null

  const quoteItems = await pb.collection('quote_items').getFullList<any>({
    filter: `orcamento = "${orcamentoId}"`,
    requestKey: null,
  })
  if (!quoteItems.length) return null

  const productIds = Array.from(new Set(quoteItems.map((qi) => qi.produto).filter(Boolean)))
  const productMap = new Map<string, any>()
  if (productIds.length > 0) {
    const filterStr = productIds.map((pid) => `id = "${pid}"`).join(' || ')
    const productsList = await pb.collection('products').getFullList<any>({
      filter: filterStr,
      requestKey: null,
    })
    productsList.forEach((p) => productMap.set(p.id, p))
  }

  const settings = await getPricingSettings().catch(() => null)
  const markupCache = new Map<string, number>()

  const itens: ItemParaCustoEstimado[] = quoteItems.map((qi: any) => {
    const prod = qi.produto ? productMap.get(qi.produto) : null
    const isServico = qi.tipo_item === 'servico' || (!qi.tipo_item && prod?.tipo === 'Serviço')

    let markup = 0
    if (prod) {
      const cached = markupCache.get(prod.id)
      if (cached !== undefined) {
        markup = cached
      } else if (Number(prod.markup) > 0) {
        // 1) markup próprio do item
        markup = Number(prod.markup)
        markupCache.set(prod.id, markup)
      } else {
        const custo = Number(prod.custo_unitario) || 0
        if (custo > 0) {
          // 2) preço oficial pela cadeia de precificação aplicada ao custo
          try {
            const tipo = (prod.tipo === 'Serviço' ? 'Serviço' : 'Produto') as 'Produto' | 'Serviço'
            const comps = settings
              ? getComponentsForType(settings, tipo)
              : fallbackComponentsFor(tipo)
            const calc = calculateOfficialPrice(custo, comps)
            if (!calc.isBlocked && calc.markupResultante > 0) markup = calc.markupResultante
          } catch {
            /* defensivo: cai na razão direta */
          }
          if (!(markup > 0)) {
            const pv = Number(prod.preco_venda) || 0
            if (pv > 0) markup = calculateResultingMarkup(pv, custo)
          }
        }
        if (!(markup > 0)) {
          // 3) markup GERAL da cadeia do tipo do item (serviços → 2,1978x;
          //    produtos → 1,9231x com os percentuais vigentes)
          const tipo = (prod.tipo === 'Serviço' ? 'Serviço' : 'Produto') as 'Produto' | 'Serviço'
          markup = resolverMarkupGeralDaCadeia(tipo, settings)
        }
        // 4) markup 0 → chamador aplica o último recurso (próprio valor de venda)
        markupCache.set(prod.id, markup)
      }
    }

    const total = Number(qi.subtotal) || Number(qi.quantidade) * Number(qi.preco_unitario) || 0

    return {
      tipoItem: isServico ? 'servico' : 'produto',
      total,
      markup,
    }
  })

  const result = calcularCustoEstimadoPorItens(itens)
  return result.custoTotal > 0 || result.itensAvaliados > 0 ? result : null
}
