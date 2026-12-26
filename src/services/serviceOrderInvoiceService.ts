import pb from '@/lib/pocketbase/client'
import { ProductModel, ServiceOrderModel, InvoiceModel, getNextSequence } from '@/types/erp'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import { isItemFrete } from '@/lib/classifyFiscal'
import {
  calcClassificacao,
  buildFilhaServicoNfse,
  buildItemFiscalCabecalho,
  buildCamposFiscaisCabecalhoOS,
  type ItemFiscalCabecalhoInput,
} from '@/services/invoiceDocumentAssembly'

export type BillingScope = 'ambos' | 'servicos' | 'produtos'

export interface ExtractedBillableItem {
  id?: string
  produtoId: string
  tipo: 'produto' | 'servico'
  nome: string
  quantidade: number
  preco: number
  custo: number
  subtotal: number
  ncm: string
  cfop: string
  codigo_emissao: string
  codigo_municipal: string
  cnae: string
  lc116: string
  lc116_codigo6: string
  aliquota_icms: number
  aliquota_ipi: number
  origemFonte?: string
}

export interface OsExtractionResult {
  os: ServiceOrderModel
  items: ExtractedBillableItem[]
  hasProdutos: boolean
  hasServicos: boolean
  totalProdutos: number
  totalServicos: number
  valorFrete: number
  totalGeral: number
  sugeridoScope: BillingScope
}

/**
 * Busca produtos no catálogo com correspondência flexível por palavras-chave
 */
function findCatalogProduct(
  allProducts: ProductModel[],
  keywords: string[],
  tipo?: 'Produto' | 'Serviço',
): ProductModel | undefined {
  if (!allProducts || allProducts.length === 0) return undefined

  const kwLower = keywords.map((k) => k.toLowerCase().trim()).filter(Boolean)
  if (kwLower.length === 0) return undefined

  // 1. Tentar encontrar item que contenha todas as keywords
  const allMatch = allProducts.find((p) => {
    if (tipo && p.tipo !== tipo) return false
    const text = `${p.nome} ${p.descricao || ''} ${p.codigo || ''}`.toLowerCase()
    return kwLower.every((kw) => text.includes(kw))
  })
  if (allMatch) return allMatch

  // 2. Tentar encontrar item que contenha ao menos uma keyword
  return allProducts.find((p) => {
    if (tipo && p.tipo !== tipo) return false
    const text = `${p.nome} ${p.descricao || ''}`.toLowerCase()
    return kwLower.some((kw) => text.includes(kw))
  })
}

/**
 * Normaliza e enriquece um item com dados fiscais do produto correspondente
 */
function buildItemFromProduct(
  matchedProd: ProductModel | undefined,
  base: {
    produtoId?: string
    tipo?: 'produto' | 'servico'
    nome: string
    quantidade: number
    preco?: number
    custo?: number
    subtotal?: number
    ncm?: string
    cfop?: string
    codigo_emissao?: string
    codigo_municipal?: string
    cnae?: string
    lc116?: string
    lc116_codigo6?: string
    aliquota_icms?: number
    aliquota_ipi?: number
    origemFonte?: string
  },
): ExtractedBillableItem {
  // Resolução individual e precisa da natureza do item (produto vs serviço)
  let isServico = false
  if (base.tipo === 'servico') {
    isServico = true
  } else if (base.tipo === 'produto') {
    isServico = false
  } else if (matchedProd) {
    const pt = String(matchedProd.tipo || '')
      .toLowerCase()
      .trim()
    if (pt === 'serviço' || pt === 'servico') {
      isServico = true
    } else if (pt === 'produto') {
      isServico = false
    } else if (matchedProd.ncm && matchedProd.ncm.trim().length > 0) {
      isServico = false
    } else if (matchedProd.lc116 || (matchedProd as any).codigo_servico_municipal) {
      isServico = true
    }
  } else {
    // Sem catálogo vinculado
    if (base.ncm && base.ncm.trim().length > 0) {
      isServico = false
    } else if (base.lc116 || base.codigo_municipal) {
      isServico = true
    } else {
      const n = String(base.nome || '').toLowerCase()
      if (
        n.includes('serviço') ||
        n.includes('servico') ||
        n.includes('manuten') ||
        n.includes('visita') ||
        n.includes('instal') ||
        n.includes('mão de obra') ||
        n.includes('mao de obra') ||
        n.includes('reparo') ||
        n.includes('atendimento')
      ) {
        isServico = true
      }
    }
  }

  const qtd = Math.max(0.01, Number(base.quantidade) || 1)
  const precoUnit =
    Number(base.preco) ||
    Number(matchedProd?.preco_venda) ||
    (base.subtotal ? Number(base.subtotal) / qtd : 0) ||
    0
  const sub = Number(base.subtotal) || qtd * precoUnit
  const custoUnit = Number(base.custo) || Number(matchedProd?.custo_unitario) || 0

  return {
    produtoId: base.produtoId || matchedProd?.id || '',
    tipo: isServico ? 'servico' : 'produto',
    nome: base.nome || matchedProd?.nome || (isServico ? 'Serviço Técnico' : 'Material Aplicado'),
    quantidade: qtd,
    preco: precoUnit,
    custo: custoUnit,
    subtotal: sub,
    // Itens de serviço NUNCA levam NCM nem CFOP
    ncm: isServico ? '' : matchedProd?.ncm || base.ncm || '',
    cfop: isServico ? '' : matchedProd?.cfop || base.cfop || '5.102',
    // Itens de produto NUNCA levam Cód. Municipal, LC116 ou CNAE
    codigo_emissao: isServico
      ? matchedProd?.codigo_emissao ||
        (matchedProd as any)?.codigo_servico_municipal ||
        base.codigo_emissao ||
        ''
      : '',
    codigo_municipal: isServico
      ? (matchedProd as any)?.codigo_servico_municipal ||
        matchedProd?.codigo_municipal ||
        base.codigo_municipal ||
        ''
      : '',
    cnae: isServico ? matchedProd?.cnae || base.cnae || '' : '',
    lc116: isServico ? matchedProd?.lc116 || base.lc116 || '14.01' : '',
    // Snapshot fiscal: código nacional oficial de 6 dígitos do produto (cTribNac
    // da NFS-e Nacional). Sem ele a emissão deriva o código do grupo LC 116 e a
    // prefeitura rejeita com [E0312] (caso REC-171 / Visita Técnica 14.02.01).
    lc116_codigo6: isServico
      ? String((matchedProd as any)?.lc116_codigo6 || base.lc116_codigo6 || '').trim()
      : '',
    aliquota_icms: isServico ? 0 : matchedProd?.aliquota_icms || base.aliquota_icms || 0,
    aliquota_ipi: isServico ? 0 : matchedProd?.aliquota_ipi || base.aliquota_ipi || 0,
    origemFonte: base.origemFonte || 'os',
  }
}

/**
 * Extrai todos os itens faturáveis de uma Ordem de Serviço, inspecionando:
 * 1. service_order_items (itens e apontamentos registrados)
 * 2. materiais_utilizados_json (materiais e componentes salvos na OS)
 * 3. material_requests (solicitações de materiais atendidas na OS)
 * 4. stock_deliveries (remessas/entregas de estoque destinadas à OS)
 * 5. proposta_origem (itens de quote_items caso a OS tenha nascido de proposta)
 * 6. itens_serie_json (itens instalados/movimentados com número de série)
 * 7. relatorio_atividade / observacoes_motivo / descricao (caso não haja itens estruturados,
 *    analisa o texto da atividade executada para sugerir serviços e peças aplicadas na fatura,
 *    cruzando com o catálogo de produtos — estritamente SOMENTE LEITURA, sem persistir na OS).
 */
export async function extractOsBillableItems(
  osId: string,
  providedProducts?: ProductModel[],
): Promise<OsExtractionResult> {
  if (!osId) {
    throw new Error('ID da Ordem de Serviço não informado.')
  }

  // 1. Obter registro completo da OS
  const osRec = await pb.collection('service_orders').getOne<ServiceOrderModel>(osId, {
    expand: 'cliente,proposta_origem',
  })

  // 2. Obter catálogo de produtos
  const allProducts: ProductModel[] =
    providedProducts && providedProducts.length > 0
      ? providedProducts
      : await pb
          .collection('products')
          .getFullList<ProductModel>({ sort: 'nome' })
          .catch(() => [])

  const prodMap = new Map<string, ProductModel>()
  allProducts.forEach((p) => prodMap.set(p.id, p))

  const collectedItems: ExtractedBillableItem[] = []
  const seenKeys = new Set<string>()

  const addItemSafely = (item: ExtractedBillableItem) => {
    // Evita duplicatas idênticas pelo par (tipo + nome normalizado)
    const key = `${item.tipo}:${item.nome.trim().toLowerCase()}`
    if (!seenKeys.has(key)) {
      seenKeys.add(key)
      collectedItems.push(item)
    }
  }

  // 3. Buscar service_order_items vinculados à OS (por ID ou número)
  try {
    const soItems = await pb.collection('service_order_items').getFullList<any>({
      filter: `os = "${osId}" || os = "${osRec.numero}"`,
      expand: 'produto',
    })

    for (const si of soItems) {
      const matchedProd = si.expand?.produto || (si.produto ? prodMap.get(si.produto) : undefined)
      const isServ =
        si.tipo_item === 'servico' ||
        matchedProd?.tipo === 'Serviço' ||
        String(matchedProd?.tipo || '').toLowerCase() === 'servico'

      addItemSafely(
        buildItemFromProduct(matchedProd, {
          produtoId: si.produto || '',
          tipo: isServ ? 'servico' : 'produto',
          nome: si.nome_item || matchedProd?.nome || 'Item de OS',
          quantidade: Number(si.quantidade) || 1,
          preco: Number(si.preco_unitario) || 0,
          subtotal: Number(si.subtotal) || 0,
          origemFonte: 'service_order_items',
        }),
      )
    }
  } catch (err) {
    console.warn('[extractOsBillableItems] Erro ao consultar service_order_items:', err)
  }

  // 4. Inspecionar materiais_utilizados_json
  if (
    Array.isArray(osRec.materiais_utilizados_json) &&
    osRec.materiais_utilizados_json.length > 0
  ) {
    for (const mat of osRec.materiais_utilizados_json as any[]) {
      const pId = mat.produtoId || mat.produto_id || ''
      const matchedProd = pId ? prodMap.get(pId) : findCatalogProduct(allProducts, [mat.nome || ''])
      const qtd = Number(mat.quantidade) || 1
      const preco = Number(mat.preco || mat.preco_unitario) || Number(matchedProd?.preco_venda) || 0

      addItemSafely(
        buildItemFromProduct(matchedProd, {
          produtoId: pId || matchedProd?.id || '',
          tipo: 'produto',
          nome: mat.nome || mat.descricao || matchedProd?.nome || 'Material Utilizado na OS',
          quantidade: qtd,
          preco,
          subtotal: Number(mat.subtotal) || qtd * preco,
          origemFonte: 'materiais_utilizados_json',
        }),
      )
    }
  }

  // 5. Inspecionar material_requests (Solicitações de Materiais vinculadas à OS)
  try {
    const matReqs = await pb.collection('material_requests').getFullList<any>({
      filter: `ordem_servico = "${osId}"`,
    })

    for (const req of matReqs) {
      if (Array.isArray(req.itens_solicitados)) {
        for (const it of req.itens_solicitados) {
          const pId = it.produtoId || ''
          const matchedProd = pId
            ? prodMap.get(pId)
            : findCatalogProduct(allProducts, [it.nome || ''])
          const qtd = Number(it.quantidade_atendida || it.quantidade) || 1
          const preco = Number(matchedProd?.preco_venda) || 0

          addItemSafely(
            buildItemFromProduct(matchedProd, {
              produtoId: pId || matchedProd?.id || '',
              tipo: 'produto',
              nome: it.nome || matchedProd?.nome || 'Material de Solicitação',
              quantidade: qtd,
              preco,
              subtotal: qtd * preco,
              origemFonte: 'material_requests',
            }),
          )
        }
      }
    }
  } catch (err) {
    console.warn('[extractOsBillableItems] Erro ao consultar material_requests:', err)
  }

  // 6. Inspecionar stock_deliveries (Entregas de Estoque da OS)
  try {
    const deliveries = await pb.collection('stock_deliveries').getFullList<any>({
      filter: `ordem_servico = "${osId}"`,
    })

    for (const deliv of deliveries) {
      if (Array.isArray(deliv.itens)) {
        for (const it of deliv.itens) {
          const pId = it.produtoId || ''
          const matchedProd = pId
            ? prodMap.get(pId)
            : findCatalogProduct(allProducts, [it.nome || ''])
          const qtd = Number(it.quantidade) || 1
          const preco = Number(matchedProd?.preco_venda) || 0

          addItemSafely(
            buildItemFromProduct(matchedProd, {
              produtoId: pId || matchedProd?.id || '',
              tipo: 'produto',
              nome: it.nome || matchedProd?.nome || 'Material Entregue',
              quantidade: qtd,
              preco,
              subtotal: qtd * preco,
              origemFonte: 'stock_deliveries',
            }),
          )
        }
      }
    }
  } catch (err) {
    console.warn('[extractOsBillableItems] Erro ao consultar stock_deliveries:', err)
  }

  // 7. Se a OS tiver proposta de origem e ainda não tiver itens suficientes, buscar quote_items
  if (collectedItems.length === 0 && (osRec as any).proposta_origem) {
    try {
      const propId = (osRec as any).proposta_origem
      const propRec = await pb.collection('proposals').getOne<any>(propId, {
        expand: 'orcamento_origem',
      })
      const orcId = propRec.orcamento_origem || propRec.expand?.orcamento_origem?.id
      if (orcId) {
        const qItems = await pb.collection('quote_items').getFullList<any>({
          filter: `orcamento = "${orcId}"`,
          expand: 'produto',
        })
        for (const qi of qItems) {
          const matchedProd =
            qi.expand?.produto || (qi.produto ? prodMap.get(qi.produto) : undefined)
          const isServ =
            qi.tipo_item === 'servico' ||
            matchedProd?.tipo === 'Serviço' ||
            String(matchedProd?.tipo || '').toLowerCase() === 'servico'

          addItemSafely(
            buildItemFromProduct(matchedProd, {
              produtoId: qi.produto || '',
              tipo: isServ ? 'servico' : 'produto',
              nome: qi.nome_item || matchedProd?.nome || 'Item da Proposta',
              quantidade: Number(qi.quantidade) || 1,
              preco: Number(qi.preco_unitario) || 0,
              subtotal: Number(qi.subtotal) || 0,
              origemFonte: 'quote_items',
            }),
          )
        }
      }
    } catch (err) {
      console.warn('[extractOsBillableItems] Erro ao consultar proposta de origem:', err)
    }
  }

  // 8. Se ainda assim NÃO foram encontrados itens (caso típico da OS-007 do Condomínio Mirante do Tatuapé):
  // O técnico e a gestão registraram o escopo em relatorio_atividade, observacoes_motivo e descricao.
  // Analisamos o texto para decompor em serviços executados e peças/materiais consumidos.
  if (collectedItems.length === 0) {
    const parsedGeneratedItems: ExtractedBillableItem[] = []
    const relatorio = (osRec.relatorio_atividade || '').trim()
    const motivo = (osRec.observacoes_motivo || '').trim()
    const desc = (osRec.descricao || '').trim()
    const fullText = `${desc} \n ${motivo} \n ${relatorio}`.toLowerCase()

    // 8.1 Identificar serviços e materiais mencionados no fluxo da OS
    const temInterfone = fullText.includes('interfone') || fullText.includes('interfonia')
    const temFacial = fullText.includes('facial') || fullText.includes('leitor')
    const temPortao =
      fullText.includes('portão') ||
      fullText.includes('portao') ||
      fullText.includes('trava') ||
      fullText.includes('fechadura')
    const temCerca =
      fullText.includes('cerca') || fullText.includes('arame') || fullText.includes('isolador')
    const temTrafo =
      fullText.includes('trafo') || fullText.includes('transformador') || fullText.includes('fonte')

    // Materiais identificados no relatório da OS-007:
    // "Cabo e fechadura trocados e problema no trafo"
    if (temPortao || fullText.includes('fechadura') || fullText.includes('trava')) {
      const prodFechadura =
        findCatalogProduct(allProducts, ['fechadura'], 'Produto') ||
        findCatalogProduct(allProducts, ['trava', 'solenoide'], 'Produto')
      parsedGeneratedItems.push(
        buildItemFromProduct(prodFechadura, {
          tipo: 'produto',
          nome: prodFechadura?.nome || 'Fechadura Elétrica / Trava Solenoide com Cabeamento',
          quantidade: 1,
          preco: prodFechadura?.preco_venda || 280,
          origemFonte: 'relatorio_atividade',
        }),
      )
    }

    if (temTrafo) {
      const prodTrafo =
        findCatalogProduct(allProducts, ['trafo'], 'Produto') ||
        findCatalogProduct(allProducts, ['transformador'], 'Produto') ||
        findCatalogProduct(allProducts, ['fonte'], 'Produto')
      parsedGeneratedItems.push(
        buildItemFromProduct(prodTrafo, {
          tipo: 'produto',
          nome: prodTrafo?.nome || 'Transformador (Trafo) 12V / Fonte de Alimentação',
          quantidade: 1,
          preco: prodTrafo?.preco_venda || 115,
          origemFonte: 'relatorio_atividade',
        }),
      )
    }

    if (temCerca || fullText.includes('arame') || fullText.includes('isolador')) {
      const prodCerca =
        findCatalogProduct(allProducts, ['arame'], 'Produto') ||
        findCatalogProduct(allProducts, ['cerca'], 'Produto') ||
        findCatalogProduct(allProducts, ['isolador'], 'Produto')
      parsedGeneratedItems.push(
        buildItemFromProduct(prodCerca, {
          tipo: 'produto',
          nome: prodCerca?.nome || 'Arame de Aço Inox e Isoladores para Cerca Elétrica',
          quantidade: 1,
          preco: prodCerca?.preco_venda || 95,
          origemFonte: 'relatorio_atividade',
        }),
      )
    }

    if (temInterfone) {
      const prodCabo =
        findCatalogProduct(allProducts, ['cabo', 'interfone'], 'Produto') ||
        findCatalogProduct(allProducts, ['cabo', 'cci'], 'Produto') ||
        findCatalogProduct(allProducts, ['cabo'], 'Produto')
      parsedGeneratedItems.push(
        buildItemFromProduct(prodCabo, {
          tipo: 'produto',
          nome: prodCabo?.nome || 'Cabo de Comunicação CCI / Par Trançado para Interfone',
          quantidade: 1,
          preco: prodCabo?.preco_venda || 65,
          origemFonte: 'relatorio_atividade',
        }),
      )
    }

    // Serviços identificados no fluxo da OS:
    // Serviço 1: Manutenção corretiva de interfonia e controle de acesso
    const srvInterf =
      findCatalogProduct(allProducts, ['interfone'], 'Serviço') ||
      findCatalogProduct(allProducts, ['manutencao', 'interfone'], 'Serviço') ||
      findCatalogProduct(allProducts, ['visita'], 'Serviço')
    parsedGeneratedItems.push(
      buildItemFromProduct(srvInterf, {
        tipo: 'servico',
        nome:
          srvInterf?.nome ||
          (temInterfone && temFacial
            ? 'Manutenção Corretiva em Interfonia e Leitor Facial'
            : 'Manutenção Corretiva do Sistema de Interfone'),
        quantidade: 1,
        preco: srvInterf?.preco_venda || 280,
        origemFonte: 'relatorio_atividade',
      }),
    )

    // Serviço 2: Reparo e alinhamento de portão lateral e cerca elétrica
    if (temPortao || temCerca) {
      const srvCerca =
        findCatalogProduct(allProducts, ['cerca'], 'Serviço') ||
        findCatalogProduct(allProducts, ['portao'], 'Serviço') ||
        findCatalogProduct(allProducts, ['manutencao'], 'Serviço')
      parsedGeneratedItems.push(
        buildItemFromProduct(srvCerca, {
          tipo: 'servico',
          nome:
            srvCerca?.nome ||
            'Manutenção Corretiva em Portão Lateral e Cerca Elétrica (Troca de Arame e Trafo)',
          quantidade: 1,
          preco: srvCerca?.preco_venda || 290,
          origemFonte: 'relatorio_atividade',
        }),
      )
    }

    // Se nenhum serviço ou material específico foi gerado pela análise detalhada,
    // usar a descrição geral da OS
    if (parsedGeneratedItems.length === 0) {
      const fallbackTotal = Number(osRec.total) || Number(osRec.custo_atendimento) || 250
      parsedGeneratedItems.push({
        produtoId: '',
        tipo: 'servico',
        nome: desc || `Serviço de Manutenção Técnica conf. OS ${osRec.numero}`,
        quantidade: 1,
        preco: fallbackTotal,
        custo: Number(osRec.custo_atendimento) || 0,
        subtotal: fallbackTotal,
        ncm: '',
        cfop: '',
        codigo_emissao: '',
        codigo_municipal: '',
        cnae: '',
        lc116: '14.01',
        lc116_codigo6: '',
        aliquota_icms: 0,
        aliquota_ipi: 0,
        origemFonte: 'descricao_os',
      })
    }

    // REGRA DE PROTEÇÃO DE DADOS: O fluxo de faturamento é ESTRITAMENTE SOMENTE LEITURA sobre a OS.
    // NUNCA grava, cria, consolida ou "corrige" service_order_items nem atualiza campos/totais na service_orders.
    // Os itens gerados pelo relatório são apenas sugeridos para a fatura na memória do front.
    parsedGeneratedItems.forEach((it) => addItemSafely(it))
  }

  // 9. REGRA ESTRUTURAL PERMANENTE: Frete NUNCA é item de orçamento/proposta/fatura/nota.
  // Expurgar itens de frete da lista de itens e alocar a somatória em valorFrete.
  const nonFreteItems: ExtractedBillableItem[] = []
  let valorFrete = 0

  for (const it of collectedItems) {
    if (isItemFrete(it)) {
      valorFrete += it.subtotal
    } else {
      nonFreteItems.push(it)
    }
  }

  // 10. Calcular totais separados por produto e serviço (sem itens de frete)
  let totalProdutos = 0
  let totalServicos = 0
  let hasProdutos = false
  let hasServicos = false

  for (const it of nonFreteItems) {
    if (it.tipo === 'produto') {
      hasProdutos = true
      totalProdutos += it.subtotal
    } else {
      hasServicos = true
      totalServicos += it.subtotal
    }
  }

  const totalGeral = totalProdutos + totalServicos + valorFrete

  let sugeridoScope: BillingScope = 'ambos'
  if (hasProdutos && !hasServicos) sugeridoScope = 'produtos'
  if (!hasProdutos && hasServicos) sugeridoScope = 'servicos'

  return {
    os: osRec,
    items: nonFreteItems,
    hasProdutos,
    hasServicos,
    totalProdutos,
    totalServicos,
    valorFrete,
    totalGeral,
    sugeridoScope,
  }
}

/**
 * Filtra a lista de itens conforme a escolha do usuário (ambos, servicos, produtos)
 */
export function filterItemsByBillingScope(
  items: ExtractedBillableItem[],
  scope: BillingScope,
): ExtractedBillableItem[] {
  if (scope === 'servicos') {
    return items.filter((it) => it.tipo === 'servico')
  }
  if (scope === 'produtos') {
    return items.filter((it) => it.tipo === 'produto')
  }
  return [...items]
}

/**
 * Cria a fatura completa no módulo financeiro a partir de uma OS,
 * respeitando a escolha do usuário (ambos, serviços, produtos) e aplicando
 * a regra fiscal:
 * - "ambos": Fatura MÃE NF-e (nota_divisao = 'mae', materiais + frete) + FILHA
 *            NFS-e de serviços (-SRV, desdobrada_servico) — padrão CON-023,
 *            idêntico ao InvoiceForm/fonte única (invoiceDocumentAssembly).
 * - "servicos": Fatura única tipo servico (NFS-e)
 * - "produtos": Fatura única tipo produto (NF-e Materiais)
 *
 * FONTE ÚNICA (regra permanente, estrutura TODA): lado fiscal de cada item
 * (calcClassificacao) e desconto por bloco item a item
 * (distribuirDescontoPorBloco — itens CHEIOS + invoice_items.valor_desconto)
 * vêm de services/invoiceDocumentAssembly, MESMA matemática dos demais
 * caminhos (InvoiceForm v0.0.1101, aceite v0.0.1102, cron/run-routine
 * v0.0.1104/1105, devolução v0.0.1106). OS não tem desconto de proposta:
 * blocos de desconto = 0 por construção (no-op que mantém o caminho único).
 */
export async function createInvoiceFromOS(params: {
  osId: string
  scope: BillingScope
  userId?: string
  userName?: string
  dataVencimento?: string
  observacoesAdicionais?: string
  items?: ExtractedBillableItem[]
}): Promise<{ invoice: InvoiceModel; children: InvoiceModel[]; message: string }> {
  const { osId, scope, userId, userName } = params

  // 1. Extrair itens da OS se não foram fornecidos
  const extraction = await extractOsBillableItems(osId)
  const rawItems = params.items && params.items.length > 0 ? params.items : extraction.items

  // Isola qualquer frete que ainda possa estar na lista de itens fornecida
  const cleanItems: ExtractedBillableItem[] = []
  let valorFreteCalculado = extraction.valorFrete || 0

  for (const it of rawItems) {
    if (isItemFrete(it)) {
      valorFreteCalculado += it.subtotal
    } else {
      cleanItems.push(it)
    }
  }

  const filteredItems = filterItemsByBillingScope(cleanItems, scope)

  if (filteredItems.length === 0 && valorFreteCalculado === 0) {
    throw new Error('Nenhum item encontrado para o escopo selecionado nesta Ordem de Serviço.')
  }

  const osRec = extraction.os
  const clienteId = osRec.cliente
  if (!clienteId) {
    throw new Error('A Ordem de Serviço não possui cliente vinculado.')
  }

  const todayYmd = new Date().toISOString().slice(0, 10)
  const defaultDueDate =
    params.dataVencimento ||
    new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  // Totais do conjunto filtrado
  // FONTE ÚNICA: lado de cada item vem de calcClassificacao
  // (invoiceDocumentAssembly) — nunca comparação local de tipo.
  const ladoDe = (it: ExtractedBillableItem) =>
    calcClassificacao({ ...it, tipo_item: it.tipo }, []).lado
  const prodItems = filteredItems.filter((it) => ladoDe(it) === 'produto')
  const srvItems = filteredItems.filter((it) => ladoDe(it) === 'servico')
  const valProdutos = prodItems.reduce((acc, it) => acc + it.subtotal, 0)
  const valServicos = srvItems.reduce((acc, it) => acc + it.subtotal, 0)
  // Frete compõe o total da fatura e pertence à NF-e de materiais / produtos
  const totalFatura = valProdutos + valServicos + valorFreteCalculado

  const invNum = await getNextSequence('invoices', 'REC')

  const isBipartida = scope === 'ambos' && prodItems.length > 0 && srvItems.length > 0
  // O banco aceita estritamente 'servico' ou 'produto'.
  // Para faturas mãe bipartidas (com produtos e serviços), a mãe grava 'servico' com nota_divisao='mae'
  // e o lado de serviços vai para a FILHA NFS-e (-SRV) — padrão CON-023 do InvoiceForm.
  const tipoFatura: 'servico' | 'produto' =
    scope === 'produtos' || (prodItems.length > 0 && srvItems.length === 0) ? 'produto' : 'servico'
  const notaDivisao = isBipartida ? 'mae' : 'unica'
  // Cabeçalho da mãe (formato do aceite): valor = bloco produto (materiais +
  // frete); o bloco serviço vive na filha NFS-e.
  const valorMae = isBipartida
    ? Math.round((valProdutos + valorFreteCalculado) * 100) / 100
    : totalFatura

  const obsBase = `Fatura gerada a partir da OS ${osRec.numero} (${osRec.descricao || 'Atendimento em Campo'}) — Escopo: ${
    scope === 'ambos'
      ? 'Produtos e Serviços (Bipartida NF-e + NFS-e)'
      : scope === 'servicos'
        ? 'Apenas Serviços (NFS-e)'
        : 'Apenas Produtos (NF-e Materiais)'
  }`
  const observacoes = params.observacoesAdicionais
    ? `${obsBase}. ${params.observacoesAdicionais}`
    : obsBase

  // ITENS FISCAIS + CABEÇALHO FISCAL — FONTE ÚNICA (invoiceDocumentAssembly):
  // buildItemFiscalCabecalho normaliza cada item (com fallback CON-023
  // cIndOp '100301' + código municipal '07498' quando o cadastro do produto/
  // serviço não traz lc116_codigo6 — caso real Visita Técnica/REC-171) e
  // buildCamposFiscaisCabecalhoOS deriva do bloco os campos do cabeçalho
  // (status_produto/status_servico/item_lista_servico/codigo_indicador_operacao).
  // Mesma matemática dos demais caminhos (aceite, cron, emissão) — nunca
  // montagem manual divergente.
  const itensFiscais: ItemFiscalCabecalhoInput[] = filteredItems.map((it) =>
    buildItemFiscalCabecalho(
      {
        tipo_item: ladoDe(it),
        produtoId: it.produtoId || '',
        subtotal: it.subtotal || 0,
        ncm: it.ncm || '',
        lc116: it.lc116 || '',
        lc116_codigo6: (it as any).lc116_codigo6 || '',
        codigo_municipal: it.codigo_municipal || '',
        cnae: it.cnae || '',
        codigo_emissao: it.codigo_emissao || '',
      },
      {
        lc116_codigo6: '',
        codigo_tributacao_municipal: '',
      },
    ),
  )
  const camposFiscais = buildCamposFiscaisCabecalhoOS(itensFiscais)

  // Validar se endereco_execucao existe no banco antes de gravar para evitar falha de FK
  let safeEndereco: string | null = null
  if ((osRec as any).endereco_execucao) {
    try {
      const addr = await pb
        .collection('client_addresses')
        .getOne((osRec as any).endereco_execucao)
        .catch(() => null)
      if (addr) safeEndereco = addr.id
    } catch {
      safeEndereco = null
    }
  }

  // 2. Criar a fatura principal
  const invPayload: any = {
    numero: invNum,
    cliente: clienteId,
    tipo: tipoFatura,
    data_emissao: sanitizeDate(todayYmd),
    data_vencimento: sanitizeDate(defaultDueDate),
    status: 'Rascunho',
    valor: valorMae,
    custo_total: 0,
    margem: 100,
    provedor: 'manual',
    link_os: osId,
    nota_divisao: notaDivisao,
    valor_produtos: valProdutos,
    valor_servicos: isBipartida ? valServicos : valServicos,
    valor_frete: valorFreteCalculado > 0 ? valorFreteCalculado : null,
    data_vencimento_produto: isBipartida ? sanitizeDate(defaultDueDate) : null,
    data_vencimento_servico: isBipartida ? sanitizeDate(defaultDueDate) : null,
    // Lado fiscal por bloco — FONTE ÚNICA buildCamposFiscaisCabecalhoOS: na
    // bipartida, a mãe NF-e nasce Pendente (status_produto) e o lado serviço
    // vive na FILHA NFS-e; fatura só de serviço → NFS-e pendente (status_servico);
    // só de produto → NF-e pendente. item_lista_servico/codigo_indicador_operacao
    // nascem preenchidos do primeiro item de serviço (com fallback CON-023),
    // garantindo o botão de emitir nota (REC-171).
    status_produto: camposFiscais.status_produto,
    status_servico: camposFiscais.status_servico,
    item_lista_servico: camposFiscais.item_lista_servico || null,
    codigo_indicador_operacao: camposFiscais.codigo_indicador_operacao || null,
    tipo_documento_financeiro: isBipartida ? 'fatura_mae' : undefined,
    financeiro_status_detalhe: isBipartida
      ? 'Aguardando emissão de nota para gerar vencimentos'
      : undefined,
    endereco_execucao: safeEndereco,
    observacoes,
    historico_status: [
      {
        data: new Date().toISOString(),
        usuario: userId,
        usuario_nome: userName || 'Sistema',
        status_anterior: 'Nenhum',
        novo_status: 'Rascunho',
        motivo: `Fatura criada a partir da OS ${osRec.numero} com escopo: ${scope}`,
      },
    ],
  }

  // GUARDA FISCAL (nunca fatura cru): com lado de serviço presente, os campos
  // obrigatórios da NFS-e Nacional têm que existir no cabeçalho antes de gravar.
  if (camposFiscais.status_servico) {
    if (!String(camposFiscais.item_lista_servico || '').trim()) {
      throw new Error(
        'Faturamento bloqueado: item_lista_servico ausente no cabeçalho da fatura (NFS-e Nacional exige o item da Lista de Serviços da LC 116). Verifique o cadastro fiscal do produto/serviço na OS.',
      )
    }
    if (!String(camposFiscais.codigo_indicador_operacao || '').trim()) {
      throw new Error(
        'Faturamento bloqueado: codigo_indicador_operacao (cIndOp, 6 dígitos LC 116) ausente no cabeçalho da fatura. Verifique o cadastro fiscal do produto/serviço na OS.',
      )
    }
  }

  const createdInvoice = await pb.collection('invoices').create<InvoiceModel>(invPayload)

  // 3. Desdobramento CON-023 (fonte única, formato do aceite): na mista, os itens
  // de serviço vão para a FILHA NFS-e (REC-xxx-SRV, desdobrada_servico, lado
  // fiscal Pendente) e os produtos ficam na MÃE NF-e. Criada APÓS a mãe existir
  // (fatura_pai), ANTES de gravar os itens — idêntico ao InvoiceForm.
  const createdChildren: InvoiceModel[] = []
  let filhaSrvId: string | undefined
  if (isBipartida && valServicos > 0) {
    try {
      const filha = await pb.collection('invoices').create<InvoiceModel>({
        ...buildFilhaServicoNfse({
          numeroMae: invNum,
          cliente: clienteId,
          enderecoExecucao: safeEndereco,
          dataEmissao: sanitizeDate(todayYmd),
          liqServ: valServicos,
          descServAplic: 0,
          linkProposta: (osRec as any).proposta_origem || null,
          linkOrcamento: null,
          faturaPai: createdInvoice.id,
          propostaNumero: osRec.numero || '',
        }),
        // Campos fiscais do cabeçalho da FILHA NFS-e (fonte única, mesmo
        // bloco da mãe): a filha nasce com item_lista_servico e cIndOp
        // preenchidos — mesma regra do espelho JS completarFiscalFatura.
        item_lista_servico: camposFiscais.item_lista_servico || null,
        codigo_indicador_operacao: camposFiscais.codigo_indicador_operacao || null,
      } as any)
      // Ajuste de texto/vínculo para a origem OS (a lib escreve no formato da
      // proposta): observações da OS + link_os. Payload/estados vêm da lib.
      await pb.collection('invoices').update(filha.id, {
        observacoes: `${obsBase} — bloco de SERVIÇOS (NFS-e) de R$ ${valServicos.toFixed(2)}, desdobramento da fatura-mãe ${invNum} (padrão CON-023).`,
        link_os: osId,
      })
      filhaSrvId = filha.id
      createdChildren.push(filha)
    } catch (eFilha) {
      console.warn('[createInvoiceFromOS] Erro ao criar fatura-filha NFS-e:', eFilha)
    }
  }

  // 4. Regra do desconto (estrutura TODA): itens nascem com VALOR CHEIO e sem
  // desconto por item. A OS não tem desconto de proposta; qualquer desconto
  // total do documento fica no cabeçalho da fatura, nunca distribuído nos itens.
  // 5. Inserir itens na tabela invoice_items (roteamento CON-023: na mista,
  // serviços vão para a filha NFS-e e produtos ficam na mãe).
  for (const it of filteredItems) {
    const { lado: isSrv } = calcClassificacao({ ...it, tipo_item: it.tipo }, [])
    let faturaAlvoId: string = createdInvoice.id
    if (isBipartida) {
      if (isSrv) {
        if (!filhaSrvId) continue
        faturaAlvoId = filhaSrvId
      }
    }
    await pb.collection('invoice_items').create({
      fatura: faturaAlvoId,
      produto: sanitizeRelation(it.produtoId),
      nome_item: it.nome,
      quantidade: it.quantidade,
      preco_unitario: it.preco,
      subtotal: it.subtotal,
      valor_desconto: 0,
      custo_unitario: it.custo,
      ncm: sanitizeText(it.ncm),
      cfop: sanitizeText(it.cfop),
      codigo_emissao: sanitizeText(it.codigo_emissao),
      codigo_municipal: sanitizeText(it.codigo_municipal),
      cnae: sanitizeText(it.cnae),
      lc116: sanitizeText(it.lc116),
      lc116_codigo6: sanitizeText(it.lc116_codigo6),
      aliquota_icms: it.aliquota_icms || null,
      aliquota_ipi: it.aliquota_ipi || null,
    })
  }

  // REGRA ESTRUTURAL PERMANENTE:
  // Fatura mista (bipartida) é criada apenas como fatura mãe.
  // Nenhum filho (-PRD/-SRV) pode ser gerado antecipadamente no salvamento da OS;
  // os desdobramentos/parcelas só nascem no backend quando a nota do bloco for AUTORIZADA.
  // (A filha NFS-e de serviços — REC-xxx-SRV — é parte da estrutura TODA do
  // documento, igual no InvoiceForm; ela não é desdobramento financeiro.)

  const successMessage = isBipartida
    ? `Fatura mãe ${invNum} criada com sucesso! ${prodItems.length} produto(s) (NF-e) e ${srvItems.length} serviço(s) (NFS-e${filhaSrvId ? ` ${createdChildren[0]?.numero ?? ''}` : ''}). Os desdobramentos financeiros nascerão após a autorização da nota fiscal.`
    : `Fatura ${invNum} criada com sucesso com ${filteredItems.length} item(ns) da OS ${osRec.numero}.`

  return {
    invoice: createdInvoice,
    children: createdChildren,
    message: successMessage,
  }
}
