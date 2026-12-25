/**
 * FONTE ÚNICA da montagem do documento financeiro-fiscal.
 *
 * Regra permanente do usuário: tratativas financeiras (desconto, multa, taxa,
 * frete) devem ser contempladas na estrutura TODA — todos os caminhos de
 * geração de fatura/REC chamam este módulo; nunca cópias locais divergentes.
 *
 * MODELO DE DESCONTO (padrão REC-0147, vale para TODOS os documentos):
 * - A fatura nasce com VALOR CHEIO (itens e cabeçalho);
 * - O DESCONTO TOTAL entra em um CAMPO PRÓPRIO DO CABEÇALHO (valor_desconto);
 * - Valor final = cheio − desconto;
 * - Desconto NÃO é item a item: NÃO distribuir/ratear desconto nos itens.
 *
 * Outras regras mantidas:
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

/** DESCONTO TOTAL do documento (modelo de cabeçalho, vale para TODOS os caminhos):
 * cheio = soma CHEIA dos itens; descontoTotal = valor cheio − valor final.
 * O resultado vai em UM campo próprio do cabeçalho (invoices.valor_desconto);
 * itens NUNCA recebem desconto (nada de rateio item a item). */
export function calcDescontoCabecalho(cheio: number, valorFinal: number): number {
  const cheioR = Math.round((Number(cheio) || 0) * 100) / 100
  const finalR = Math.round((Number(valorFinal) || 0) * 100) / 100
  const desc = Math.round((cheioR - finalR) * 100) / 100
  // Nunca negativo, nunca maior que o cheio.
  return Math.min(Math.max(desc, 0), cheioR)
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

/** Payload da MÃE no modelo de CABEÇALHO: desconto TOTAL do bloco em
 * valor_desconto (campo real da coleção invoices). Fix REC-161: o aceite
 * gravava em `desconto_itens`, campo que NÃO existe — PocketBase descartava
 * em silêncio e o desconto dos materiais se perdia na emissão NF-e. */
export interface MaeHeaderDiscountInput {
  blocoLiquido: number
  blocoDesconto: number
  isBlocoProduto: boolean
}

export function calcDescontoMaeCabecalho(input: MaeHeaderDiscountInput): number {
  const desc = Math.round((Number(input.blocoDesconto) || 0) * 100) / 100
  if (!(desc > 0)) return 0
  const liq = Math.round((Number(input.blocoLiquido) || 0) * 100) / 100
  return input.isBlocoProduto ? desc : Math.min(desc, liq)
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

/** Payload da FILHA NFS-e (padrão CON-023 / REC-0147): só de serviço, VALOR CHEIO
 * do bloco com DESCONTO TOTAL no campo próprio do cabeçalho (valor_desconto),
 * lado fiscal NFS-e Pendente, vinculada à mãe e à proposta. */
export function buildFilhaServicoNfse(input: FilhaServicoInput): Record<string, unknown> {
  const cheio = Math.round((Number(input.liqServ) + Number(input.descServAplic || 0)) * 100) / 100
  return {
    numero: `${input.numeroMae}-SRV`,
    cliente: input.cliente,
    endereco_execucao: input.enderecoExecucao,
    tipo: 'servico' as const,
    data_emissao: input.dataEmissao,
    status: 'Rascunho' as const,
    valor: cheio,
    valor_produtos: 0,
    valor_servicos: cheio,
    valor_desconto:
      input.descServAplic > 0 ? Math.round(Number(input.descServAplic) * 100) / 100 : 0,
    status_servico: 'Pendente' as const,
    custo_total: 0,
    margem: 100,
    provedor: 'manual' as const,
    link_proposta: input.linkProposta,
    link_orcamento: input.linkOrcamento,
    fatura_pai: input.faturaPai,
    nota_divisao: 'desdobrada_servico' as const,
    tipo_documento_financeiro: 'fatura_mae' as const,
    financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
    observacoes: `Faturamento da Proposta ${input.propostaNumero} — bloco de SERVIÇOS (NFS-e) de R$ ${cheio.toFixed(2)}, desdobramento da fatura-mãe ${input.numeroMae} (padrão CON-023).`,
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

/** Campos fiscais do ITEM para o MONTADOR DE CABEÇALHO (buildCamposFiscaisCabecalhoOS):
 * fonte única do espelho JS no montador central (lib_invoice_document_assembly.js)
 * e dos 3 escopos de fatura de OS no createInvoiceFromOS (botão Faturar a partir
 * da OS). Mesma forma do item do cron (cron_invoices) e da emissão
 * (route_provider_emit): lado, subtotal, e os campos municipais só no serviço. */
export interface ItemFiscalCabecalhoInput {
  tipo_item: LadoFiscal
  produtoId: string
  subtotal: number
  ncm: string
  lc116: string
  lc116_codigo6: string
  codigo_municipal: string
  cnae: string
  codigo_emissao: string
}

export interface FallbackFiscalFontes {
  lc116_codigo6?: string | null
  codigo_tributacao_municipal?: string | null
}

/** Fallback de cIndOp padrão CON-023 (mesma regra de cron_invoices,
 * route_provider_emit e lib_nfse_nacional): NFS-e Nacional exige 6 dígitos
 * oficiais do item da Lista de Serviços da LC 116; quando o cadastro do
 * produto/serviço não traz lc116_codigo6, a REC nasce com o fallback '100301'
 * (código municipal 07498 do CON-023) — consistência com os demais caminhos. */
export const CINDOP_FALLBACK = '100301'
/** Par do fallback no campo municipal do item (mesmo par dos demais caminhos). */
export const CODIGO_MUNICIPAL_FALLBACK = '07498'

function primeiroTexto(...valores: (string | null | undefined)[]): string {
  for (const v of valores) {
    const t = String(v ?? '')
      .trim()
      .replace(/^["']|["']$/g, '')
    if (t) return t
  }
  return ''
}

/** Campos fiscais do ITEM a partir do cadastro do produto/serviço (fatura de OS
 * e demais caminhos de OS): normaliza vírgula decimal, corta NCM em item de
 * serviço e usa o fallback CON-023 quando o cadastro não traz lc116_codigo6.
 * Mesma matemática do espelho JS (lib_invoice_document_assembly.js). */
export function buildItemFiscalCabecalho(
  item: Partial<ItemFiscalCabecalhoInput>,
  fallback: FallbackFiscalFontes,
): ItemFiscalCabecalhoInput {
  const ncm = primeiroTexto(item.ncm)
  const lc = primeiroTexto(item.lc116)
  const cm = primeiroTexto(item.codigo_municipal)
  const cnae = primeiroTexto(item.cnae)
  const ce = primeiroTexto(item.codigo_emissao)
  let c6 = primeiroTexto(item.lc116_codigo6)
  const ehServico = item.tipo_item === 'servico'

  if (ehServico && !c6) {
    const fb6 = primeiroTexto(fallback.lc116_codigo6)
    if (fb6) c6 = fb6
  }
  if (ehServico && !c6) c6 = CINDOP_FALLBACK
  if (ehServico && !cm) {
    const fbCm = primeiroTexto(fallback.codigo_tributacao_municipal)
    if (fbCm) cm = fbCm
  }
  if (ehServico && !cm) cm = CODIGO_MUNICIPAL_FALLBACK

  return {
    tipo_item: ehServico ? 'servico' : 'produto',
    produtoId: String(item.produtoId || '').trim(),
    subtotal: Number(item.subtotal) || 0,
    ncm: ehServico ? '' : ncm,
    lc116: ehServico ? lc : '',
    lc116_codigo6: c6,
    codigo_municipal: ehServico ? cm : '',
    cnae: ehServico ? cnae : '',
    codigo_emissao: ehServico ? ce : '',
  }
}

/** Campos do CABEÇALHO da fatura derivados dos itens de CADA BLOCO (produtos,
 * serviços) — fonte única para os 3 escopos de fatura de OS (só serviços,
 * só produtos, misto). Espelho JS: lib_invoice_document_assembly.js. */
export function buildCamposFiscaisCabecalhoOS(itensFiscais: ItemFiscalCabecalhoInput[]): {
  status_produto: string | null
  status_servico: string | null
  item_lista_servico: string
  codigo_indicador_operacao: string
} {
  let itemLista = ''
  let cIndOp = ''
  let temServico = false
  let temProduto = false
  for (const it of itensFiscais) {
    if (it.tipo_item === 'servico') {
      temServico = true
      if (!itemLista) itemLista = primeiroTexto(it.codigo_municipal)
      if (!cIndOp) cIndOp = primeiroTexto(it.lc116_codigo6)
    } else {
      temProduto = true
    }
  }
  return {
    status_produto: temProduto ? 'Pendente' : null,
    status_servico: temServico ? 'Pendente' : null,
    item_lista_servico: itemLista,
    codigo_indicador_operacao: cIndOp,
  }
}
