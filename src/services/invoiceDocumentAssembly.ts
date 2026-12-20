/**
 * FONTE ÚNICA da montagem do documento financeiro-fiscal.
 *
 * Regra permanente do usuário: tratativas financeiras (desconto, multa, taxa,
 * frete) devem ser contempladas na estrutura TODA — todos os caminhos de
 * geração de fatura/REC chamam este módulo; nunca cópias locais divergentes.
 *
 * Padrão de referência: aceite (financialReceivablesService) → REC-147:
 * - Itens importam CHEIOS; o desconto da proposta fica em invoice_items.valor_desconto;
 * - Cabeçalho nasce LÍQUIDO por lado (valor / valor_produtos / valor_servicos / desconto_itens);
 * - Mista → mãe NF-e (materiais + frete) + filha NFS-e (serviços), padrão CON-023;
 * - Lados fiscais gravados como 'Pendente' (status_produto / status_servico);
 * - link_proposta / link_orcamento preenchidos;
 * - Frete NUNCA é item: fica em valor_frete e compõe o bloco produto SEM desconto.
 */

export type LadoFiscal = 'produto' | 'servico'

export interface ItemClassificado {
  lado: LadoFiscal
  subtotal: number
}

/** FONTE ÚNICA de classificação lado fiscal de um item (produto × serviço).
 * Mesma matemática usada no aceite (financialReceivablesService) e na emissão:
 * tipo_item 'servico', tipo do produto 'serviço/servico', ou item sem NCM mas
 * com campos de prefeitura/LC116. Um item de frete NÃO é classificado aqui
 * (expurgado antes — isItemFrete). */
export function calcClassificacao(
  item: {
    tipo_item?: string
    produtoId?: string
    ncm?: string
    lc116?: string
    codigo_municipal?: string
    cnae?: string
    codigo_emissao?: string
  },
  productsList: {
    id: string
    tipo?: string
    ncm?: string
    lc116?: string
    codigo_servico_municipal?: string
  }[] = [],
): ItemClassificado {
  const prod = item.produtoId ? productsList.find((p) => p.id === item.produtoId) : undefined
  const prodTipo = String(prod?.tipo ?? '')
    .toLowerCase()
    .trim()
  const subtotal = Number((item as { subtotal?: number }).subtotal) || 0
  const lado: LadoFiscal =
    item.tipo_item === 'servico' ||
    prodTipo === 'serviço' ||
    prodTipo === 'servico' ||
    Boolean(
      !item.ncm &&
      !prod?.ncm &&
      Boolean(
        item.lc116 ||
        item.codigo_municipal ||
        item.cnae ||
        item.codigo_emissao ||
        (prod as { lc116?: string } | undefined)?.lc116 ||
        (prod as { codigo_servico_municipal?: string } | undefined)?.codigo_servico_municipal,
      ),
    )
      ? 'servico'
      : 'produto'
  return { lado, subtotal }
}

/** MESMA MATEMÁTICA do aceite (calculateProposalTotals): tipo 'percentual' incide
 * sobre o cheio do bloco; tipo 'valor' é absoluto. Nunca negativo, nunca > cheio. */
export function calcDescBlocoProposta(cheio: number, valor: unknown, tipo: unknown): number {
  if (!(cheio > 0)) return 0
  const v = Number(valor) || 0
  const desc = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
  return Math.round(Math.min(Math.max(desc, 0), cheio) * 100) / 100
}

/** Distribui o desconto de cada bloco sobre os itens CHEIOS, proporcional ao
 * subtotal, com o ÚLTIMO item do bloco absorvendo o resíduo de arredondamento
 * (padrão do aceite). Itens de bloco sem desconto permanecem intocados. */
export function distribuirDescontoPorBloco<
  T extends { valor_desconto?: number } & Record<string, unknown>,
>(
  itens: readonly T[],
  classificar: (it: T) => ItemClassificado,
  descServicos: number,
  cheioServicos: number,
  descMateriais: number,
  cheioProdutos: number,
): T[] {
  const aplicarBloco = (lista: T[], descBloco: number, cheioBloco: number): T[] => {
    if (!(descBloco > 0) || !(cheioBloco > 0)) return lista
    let restante = Math.round(descBloco * 100) / 100
    return lista.map((it, idx) => {
      const sub = classificar(it).subtotal
      let d = Math.round((sub / cheioBloco) * descBloco * 100) / 100
      if (idx === lista.length - 1) d = Math.round(restante * 100) / 100
      d = Math.max(0, Math.min(d, sub))
      restante = Math.round((restante - d) * 100) / 100
      return { ...it, valor_desconto: d }
    })
  }
  const classificados = itens.map((it, i) => ({ it, i, lado: classificar(it).lado }))
  const paresSrv = classificados.filter((x) => x.lado === 'servico')
  const paresProd = classificados.filter((x) => x.lado === 'produto')
  const srvComDesc = aplicarBloco(
    paresSrv.map((x) => x.it),
    descServicos,
    cheioServicos,
  )
  const prodComDesc = aplicarBloco(
    paresProd.map((x) => x.it),
    descMateriais,
    cheioProdutos,
  )
  const resultado = [...itens]
  paresSrv.forEach((x, k) => {
    resultado[x.i] = srvComDesc[k]
  })
  paresProd.forEach((x, k) => {
    resultado[x.i] = prodComDesc[k]
  })
  return resultado
}

export interface BlocosPropostaInput {
  isOrigemProposta: boolean
  cheioProdutos: number
  cheioServicos: number
  valorFrete: number
  descPropostaTotal: number
  descPropostaServicos: number
  totalItens: number
  custoTotal: number
}

export interface BlocosPropostaResult {
  cheioProdProposta: number
  isMistaProp: boolean
  descServAplic: number
  descTotalAplic: number
  temDescontoProposta: boolean
  descProdAplic: number
  liqServ: number
  liqProd: number
  valorLiquidoProposta: number
  margemProposta: number
}

/** Blocos líquidos por lado para uma REC de origem PROPOSTA (formato do aceite):
 * frete compõe o bloco produto SEM desconto; desconto limitado ao cheio do bloco;
 * cabeçalho líquido e margem recalculada sobre o líquido. */
export function calcularBlocosProposta(input: BlocosPropostaInput): BlocosPropostaResult {
  const cheioProdProposta = input.cheioProdutos + (Number(input.valorFrete) || 0)
  const isMistaProp = input.isOrigemProposta && cheioProdProposta > 0 && input.cheioServicos > 0
  const descServAplic = input.isOrigemProposta
    ? Math.min(input.descPropostaServicos, input.cheioServicos)
    : 0
  const descTotalAplic = input.isOrigemProposta
    ? Math.min(input.descPropostaTotal, input.totalItens)
    : 0
  const temDescontoProposta = input.isOrigemProposta && descTotalAplic > 0
  const descProdAplic = Math.round((descTotalAplic - descServAplic) * 100) / 100
  const liqServ = Math.round((input.cheioServicos - descServAplic) * 100) / 100
  const liqProd = Math.round((cheioProdProposta - descProdAplic) * 100) / 100
  const valorLiquidoProposta = cheioProdProposta > 0 ? liqProd : liqServ
  const margemProposta =
    valorLiquidoProposta > 0
      ? ((valorLiquidoProposta - input.custoTotal) / valorLiquidoProposta) * 100
      : 0
  return {
    cheioProdProposta,
    isMistaProp,
    descServAplic,
    descTotalAplic,
    temDescontoProposta,
    descProdAplic,
    liqServ,
    liqProd,
    valorLiquidoProposta,
    margemProposta,
  }
}

export interface FilhaServicoInput {
  numeroMae: string
  cliente: string
  enderecoExecucao: string | null
  dataEmissao: string
  liqServ: number
  descServAplic: number
  linkProposta: string | null
  linkOrcamento: string | null
  faturaPai: string
  propostaNumero: string
}

/** Payload da FILHA NFS-e (padrão CON-023 / REC-147): só de serviço, líquido,
 * lado fiscal NFS-e Pendente, vinculada à mãe e à proposta. */
export function buildFilhaServicoNfse(input: FilhaServicoInput): Record<string, unknown> {
  return {
    numero: `${input.numeroMae}-SRV`,
    cliente: input.cliente,
    endereco_execucao: input.enderecoExecucao,
    tipo: 'servico' as const,
    data_emissao: input.dataEmissao,
    status: 'Rascunho' as const,
    valor: input.liqServ,
    valor_produtos: 0,
    valor_servicos: input.liqServ,
    desconto_itens: input.descServAplic > 0 ? input.descServAplic : 0,
    status_servico: 'Pendente' as const,
    custo_total: 0,
    margem: 100,
    provedor: 'manual',
    link_proposta: input.linkProposta,
    link_orcamento: input.linkOrcamento,
    fatura_pai: input.faturaPai,
    nota_divisao: 'desdobrada_servico' as const,
    tipo_documento_financeiro: 'fatura_mae' as const,
    financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
    observacoes: `Faturamento da Proposta ${input.propostaNumero} — bloco de SERVIÇOS (NFS-e) de R$ ${input.liqServ.toFixed(2)}, desdobramento da fatura-mãe ${input.numeroMae} (padrão CON-023).`,
    historico_status: [
      {
        data: new Date().toISOString(),
        status_anterior: '',
        novo_status: 'Rascunho',
        motivo: `Fatura-filha NFS-e de serviços gerada a partir da Proposta ${input.propostaNumero} (desdobramento padrão CON-023 da fatura-mãe ${input.numeroMae})`,
      },
    ],
  }
}
