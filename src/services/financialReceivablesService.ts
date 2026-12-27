import pb from '@/lib/pocketbase/client'
import { ProposalModel, getNextSequence, ProductModel } from '@/types/erp'
import { sanitizeRelation, sanitizeText } from '@/lib/pocketbase/payload'
import {
  buildFilhaServicoNfse,
  calcClassificacao,
  calcDescBlocoProposta,
  calcularBlocosProposta,
} from './invoiceDocumentAssembly'

export interface GenerateReceivablesResult {
  generated: boolean
  count: number
  total: number
  alreadyExisted?: boolean
  message: string
  invoiceMaeId?: string
}

/**
 * NOVO MODELO FINANCEIRO (2026):
 * Palavras do usuário:
 * "O financeiro só deve ser gerado a partir da emissão efetiva da nota.
 * A mudança de status deve gerar o faturamento (trazer a proposta para uma REC)
 * e ficar aguardando a emissão para gerar os vencimentos de acordo com o indicado
 * na proposta, separado por produtos e serviços."
 *
 * 1. Mudança de status da proposta gera SOMENTE a REC-mãe, status "Rascunho"
 *    (Aguardando Emissão), SEM vencimentos (sem parcelas criadas preliminarmente).
 * 2. Idempotência: se já existir fatura/REC vinculada à proposta, não duplica.
 * 3. As parcelas/vencimentos nascerão SOMENTE no pós-emissão de cada nota.
 *
 * DESCONTO EM CAMPO PRÓPRIO DO CABEÇALHO (modelo permanente, v0.0.1114):
 * invoice_items nasce com valor CHEIO (subtotal de tabela) e valor_desconto = 0;
 * o desconto TOTAL da fatura vive em invoices.valor_desconto (cabeçalho) e os
 * totais (valor/valor_produtos/valor_servicos) seguem LÍQUIDOS. A emissão lê o
 * desconto do cabeçalho (NF-e distribui vDesc nos itens; NFS-e desconto
 * incondicionado). Fix REC-161: antes gravava em `desconto_itens`, campo que
 * NÃO existe na coleção — PocketBase descartava em silêncio e a mãe nascia com
 * valor_desconto = 0 (desconto dos materiais perdido na emissão).
 * Desdobramento CON-023: proposta mista nasce MÃE NF-e (materiais, nota_divisao
 * 'desdobrada_produto') + FILHA NFS-e (serviços, nota_divisao 'desdobrada_servico').
 * O botão "Gerar Fatura" da edição da proposta usa ESTE MESMO caminho.
 */
export async function generateReceivablesForProposal(
  proposal: ProposalModel,
  options?: {
    customTotal?: number
    custoMateriais?: number
    valorServicos?: number
  },
): Promise<GenerateReceivablesResult> {
  if (!proposal.id || !proposal.cliente) {
    return {
      generated: false,
      count: 0,
      total: 0,
      message: 'Proposta sem identificador ou cliente vinculado.',
    }
  }

  // 1. Verificar idempotência: se já existem faturas ATIVAS vinculadas à proposta
  // (fatura Cancelada não bloqueia a geração de uma nova — caso REC-161/436-26)
  const propNumeroClean = (proposal.numero || '').replace(/"/g, '\\"')
  const existingByRelation = await pb.collection('invoices').getList(1, 1, {
    filter: `(link_proposta = "${proposal.id}" || observacoes ~ "Proposta ${propNumeroClean}") && status != "Cancelada"`,
  })

  if (existingByRelation.totalItems > 0) {
    return {
      generated: false,
      count: existingByRelation.totalItems,
      total: 0,
      alreadyExisted: true,
      message: `Faturamento já foi gerado anteriormente para a Proposta ${proposal.numero}. Lançamentos preservados para não duplicar.`,
      invoiceMaeId: existingByRelation.items[0]?.id,
    }
  }

  const baseDate = proposal.data ? new Date(proposal.data) : new Date()
  const acceptanceDate = isNaN(baseDate.getTime()) ? new Date() : baseDate

  // 2. Analisar se o orçamento/proposta tem produtos, serviços ou ambos e carregar
  //    itens estruturados (valores CHEIOS de tabela — o desconto não é assado no item)
  let hasProdutos = false
  let hasServicos = false
  let cheioProdutos = 0
  let cheioServicos = 0

  const quoteItemsList: any[] = []

  if (proposal.orcamento_origem) {
    try {
      const qItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${proposal.orcamento_origem}"`,
        expand: 'produto',
      })
      quoteItemsList.push(...qItems)
    } catch (qErr) {
      console.warn('Não foi possível carregar quote_items para determinar tipo da fatura:', qErr)
    }
  }

  // Carregar produtos vinculados para preencher metadados fiscais nos itens (NCM, CFOP, LC116, etc.)
  const quoteProdIds = Array.from(
    new Set(
      quoteItemsList
        .map((qi) => qi.produto)
        .filter((pId): pId is string =>
          Boolean(pId && typeof pId === 'string' && pId.trim().length > 0),
        ),
    ),
  )

  const productMetaMap = new Map<string, ProductModel>()
  if (quoteProdIds.length > 0) {
    try {
      const filterProds = quoteProdIds.map((id) => `id = "${id}"`).join(' || ')
      const prods = await pb.collection('products').getFullList<ProductModel>({
        filter: filterProds,
      })
      prods.forEach((p) => productMetaMap.set(p.id, p))
    } catch (pErr) {
      console.warn('Não foi possível carregar metadados fiscais dos produtos de quote_items:', pErr)
    }
  }

  // CLASSIFICAÇÃO ÚNICA por item — fonte única invoiceDocumentAssembly.calcClassificacao
  // (mesma matemática da emissão). Serve tanto para os totais por bloco
  // (cheioServicos/cheioProdutos) quanto para o roteamento dos itens.
  const productsList = Array.from(productMetaMap.values())
  const quoteItensClassificados = quoteItemsList.map((qi: any) => {
    const prodId = qi.produto || ''
    const prodMeta = prodId
      ? (qi.expand?.produto as ProductModel) || productMetaMap.get(prodId)
      : undefined
    const cls = calcClassificacao(
      {
        tipo_item: qi.tipo_item,
        produtoId: prodId || undefined,
        ncm: prodMeta?.ncm,
        lc116: qi.lc116,
        codigo_municipal: qi.codigo_municipal,
        cnae: qi.cnae,
        codigo_emissao: qi.codigo_emissao,
      },
      productsList,
    )
    const sub =
      Number(qi.subtotal) || (Number(qi.quantidade) || 1) * (Number(qi.preco_unitario) || 0)

    return { qi, prodMeta, lado: cls.lado, sub }
  })
  for (const it of quoteItensClassificados) {
    // GUARDA nao_faturavel (SVC-0410, v0.0.1206): item não soma no total.
    if (it.prodMeta?.nao_faturavel === true) {
      console.warn(
        `[GUARDA nao_faturavel][REC] item pulado: ${it.qi.nome_item || it.prodMeta.nome}`,
      )
      continue
    }
    if (it.lado === 'servico') {
      hasServicos = true
      cheioServicos += it.sub
    } else {
      hasProdutos = true
      cheioProdutos += it.sub
    }
  }

  // Fallback com base em options
  if (options?.valorServicos && options.valorServicos > 0) {
    hasServicos = true
    if (!cheioServicos) cheioServicos = options.valorServicos
  }
  if (options?.custoMateriais && options.custoMateriais > 0) {
    hasProdutos = true
    if (!cheioProdutos) cheioProdutos = options.custoMateriais
  }

  // Se houver frete cadastrado na proposta, soma na parte de produtos/transporte
  const freteVal = Number(proposal.frete) || 0
  if (freteVal > 0) {
    hasProdutos = true
    cheioProdutos += freteVal
  }

  // Se nada foi discriminado mas há valor total na proposta, fallback para serviços
  if (!hasProdutos && !hasServicos && (Number(proposal.valor) || 0) > 0) {
    hasServicos = true
    cheioServicos = Number(proposal.valor) || 0
  }

  // DESCONTO POR BLOCO — fonte única invoiceDocumentAssembly.calcDescBlocoProposta:
  // tipo 'percentual' incide sobre o cheio do bloco; tipo 'valor' é absoluto.
  // Frete não sofre desconto: o desconto de materiais incide só sobre os itens
  const descServicos = calcDescBlocoProposta(
    cheioServicos,
    (proposal as any).desconto_servicos_valor,
    (proposal as any).desconto_servicos_tipo,
  )
  const descMateriais = calcDescBlocoProposta(
    Math.max(0, cheioProdutos - freteVal),
    (proposal as any).desconto_materiais_valor,
    (proposal as any).desconto_materiais_tipo,
  )

  // BLOCOS LÍQUIDOS POR LADO — fonte única invoiceDocumentAssembly.calcularBlocosProposta
  // (formato do aceite v0.0.1076+): frete compõe o bloco produto SEM desconto; desconto
  // por bloco limitado ao cheio; cabeçalho líquido e margem recalculada sobre o líquido.
  const blocos = calcularBlocosProposta({
    isOrigemProposta: true,
    cheioProdutos: Math.max(0, cheioProdutos - freteVal),
    cheioServicos,
    valorFrete: freteVal,
    descPropostaTotal: descMateriais + descServicos,
    descPropostaServicos: descServicos,
    totalItens: cheioProdutos + cheioServicos,
    custoTotal: 0,
  })

  const liqProdutos = Math.round((cheioProdutos - descMateriais) * 100) / 100
  const liqServicos = blocos.liqServ

  // Total líquido: proposal.valor é a autoridade (já gravado líquido pela ProposalForm);
  // fallback = soma dos blocos líquidos (frete já está dentro de liqProdutos).
  const totalValue =
    Number(options?.customTotal ?? proposal.valor) ||
    Math.round((liqProdutos + liqServicos) * 100) / 100

  // Desdobramento CON-023: mista = MÃE NF-e (materiais) + FILHA NFS-e (serviços)
  const isBipartida = blocos.isMistaProp
  const defaultTipo: 'servico' | 'produto' = cheioProdutos > 0 ? 'produto' : 'servico'

  const seqNumero = await getNextSequence('invoices', 'REC')

  // GERAÇÃO DA REC-MÃE (Faturamento aguardando emissão, SEM vencimentos):
  const invoiceMae = await pb.collection('invoices').create({
    numero: seqNumero,
    cliente: proposal.cliente,
    endereco_execucao: (proposal as any).endereco_execucao || undefined,
    tipo: defaultTipo,
    data_emissao: acceptanceDate.toISOString().slice(0, 10),
    data_vencimento: undefined, // Sem vencimento preliminar
    status: 'Rascunho', // Aguardando emissão
    // Valor COMPLETO da proposta no cabeçalho (regra "valor total manda", CON-006):
    // a fatura-mãe carrega cheio − desconto de TODA a proposta (produtos + serviços
    // somados); os lados bipartidos ficam nos campos próprios (valor_produtos /
    // valor_servicos) e nas duas notas na frente (NF-e materiais + NFS-e serviços).
    // Só quando NÃO é bipartida o valor é o lado único (liqProd ou liqServ).
    valor: isBipartida ? Math.round((blocos.liqProd + liqServicos) * 100) / 100 : totalValue,
    valor_produtos: isBipartida || defaultTipo === 'produto' ? blocos.liqProd : 0,
    valor_servicos: isBipartida || defaultTipo === 'servico' ? liqServicos : 0,
    // MODELO DE CABEÇALHO (fix REC-161): o desconto TOTAL da fatura vai em
    // valor_desconto (campo real da coleção). `desconto_itens` NÃO existe —
    // PocketBase descartava em silêncio e a mãe nascia sem desconto.
    // Desconto TOTAL da proposta no cabeçalho (materiais + serviços). Em
    // bipartida, cada NOTA leva só o desconto do SEU bloco (NF-e: descMateriais;
    // NFS-e: descServAplic da filha) — o excedente aqui nunca vai para a NF-e.
    valor_desconto: isBipartida
      ? Math.round((descMateriais + descServicos) * 100) / 100
      : (defaultTipo === 'produto' ? descMateriais : descServicos) > 0
        ? defaultTipo === 'produto'
          ? descMateriais
          : descServicos
        : 0,
    status_produto: defaultTipo === 'produto' || isBipartida ? 'Pendente' : undefined,
    status_servico: defaultTipo === 'servico' || isBipartida ? 'Pendente' : undefined,
    custo_total: 0,
    margem: 100,
    provedor: 'manual',
    nota_divisao: isBipartida
      ? 'mae'
      : defaultTipo === 'produto'
        ? 'desdobrada_produto'
        : 'desdobrada_servico',
    link_proposta: proposal.id,
    link_orcamento: proposal.orcamento_origem || null,
    tipo_documento_financeiro: 'fatura_mae',
    financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
    observacoes:
      `Faturamento da Proposta ${proposal.numero} — Aguardando emissão fiscal para gerar vencimentos de acordo com a proposta.${
        isBipartida
          ? ` Desdobrada (CON-023): NF-e de Materiais R$ ${liqProdutos.toFixed(2)} e NFS-e de Serviços R$ ${liqServicos.toFixed(2)} (fatura-filha ${seqNumero}-SRV).`
          : ''
      } ${proposal.descricao ? `Assunto: ${proposal.descricao}` : ''}`.trim(),
    historico_status: [
      {
        data: new Date().toISOString(),
        status_anterior: '',
        novo_status: 'Rascunho',
        motivo: `Faturamento gerado a partir da Proposta ${proposal.numero} (status: Aguardando Emissão, sem vencimentos prévios)`,
      },
    ],
  })

  // Fatura-filha NFS-e (padrão CON-023) para proposta mista: o valor de serviços
  // nunca fica dentro da NF-e de materiais.
  let filhaSrvId: string | undefined
  if (isBipartida && liqServicos > 0) {
    try {
      const filha = await pb.collection('invoices').create(
        buildFilhaServicoNfse({
          numeroMae: seqNumero,
          cliente: proposal.cliente,
          enderecoExecucao: (proposal as any).endereco_execucao || null,
          dataEmissao: acceptanceDate.toISOString().slice(0, 10),
          liqServ: liqServicos,
          descServAplic: descServicos,
          linkProposta: proposal.id,
          linkOrcamento: proposal.orcamento_origem || null,
          faturaPai: invoiceMae.id,
          propostaNumero: proposal.numero,
        }),
      )
      filhaSrvId = filha.id
    } catch (eFilha) {
      console.warn('[generateReceivablesForProposal] Erro ao criar fatura-filha NFS-e:', eFilha)
      filhaSrvId = undefined
    }
  }

  // Gravar os itens em invoice_items para manter memória dos materiais e serviços a
  // emitir — SEMPRE com valor CHEIO (subtotal de tabela) e valor_desconto = 0; o
  // desconto do bloco vive em valor_desconto DO CABEÇALHO da fatura e a emissão
  // distribui por item (NF-e) / aplica incondicionado (NFS-e).
  for (const { qi, prodMeta, lado, sub } of quoteItensClassificados) {
    const prodId = qi.produto || ''

    // GUARDA nao_faturavel (SVC-0410, v0.0.1206): item não entra nos recebíveis.
    if (prodMeta?.nao_faturavel === true) continue

    const unit =
      Number(qi.preco_unitario) || (Number(qi.quantidade) ? sub / Number(qi.quantidade) : sub)
    const isSrv = lado === 'servico'

    // Roteamento por tipo (CON-023): na mista, serviços vão para a filha NFS-e e
    // produtos ficam na mãe NF-e; na unipartida, tudo fica na fatura única.
    const maeIsProduto = defaultTipo === 'produto'
    let faturaAlvoId: string | undefined
    if (isSrv) {
      faturaAlvoId = filhaSrvId || (!maeIsProduto ? invoiceMae.id : undefined)
    } else {
      faturaAlvoId = maeIsProduto ? invoiceMae.id : undefined
    }
    if (!faturaAlvoId) continue

    await pb
      .collection('invoice_items')
      .create({
        fatura: faturaAlvoId,
        produto: sanitizeRelation(prodId),
        nome_item: qi.nome_item || prodMeta?.nome || (isSrv ? 'Serviço' : 'Material'),
        quantidade: Number(qi.quantidade) || 1,
        preco_unitario: unit,
        subtotal: sub,
        valor_desconto: 0,
        custo_unitario: Number(prodMeta?.custo_unitario) || 0,
        ncm: isSrv ? '' : sanitizeText(prodMeta?.ncm),
        cfop: isSrv ? '' : sanitizeText(prodMeta?.cfop || '5.102'),
        codigo_emissao: isSrv
          ? sanitizeText(prodMeta?.codigo_emissao || (prodMeta as any)?.codigo_servico_municipal)
          : '',
        codigo_municipal: isSrv
          ? sanitizeText((prodMeta as any)?.codigo_servico_municipal || prodMeta?.codigo_municipal)
          : '',
        cnae: sanitizeText(prodMeta?.cnae),
        lc116: isSrv ? sanitizeText(prodMeta?.lc116 || '14.01') : '',
        lc116_codigo6: isSrv ? sanitizeText(qi.lc116_codigo6 || prodMeta?.lc116_codigo6) : '',
        aliquota_icms: isSrv ? null : prodMeta?.aliquota_icms || null,
        aliquota_ipi: isSrv ? null : prodMeta?.aliquota_ipi || null,
      })
      .catch((itemErr) => {
        console.warn(
          `[generateReceivablesForProposal] Falha ao vincular item à fatura ${seqNumero}:`,
          itemErr,
        )
      })
  }

  return {
    generated: true,
    count: filhaSrvId ? 2 : 1,
    total: totalValue,
    invoiceMaeId: invoiceMae.id,
    message: filhaSrvId
      ? `Faturamento gerado: REC ${seqNumero} (NF-e, Materiais) + REC ${seqNumero}-SRV (NFS-e, Serviços), status 'Aguardando Emissão' com desconto do bloco gravado em campo próprio (sem vencimentos antecipados).`
      : `Faturamento gerado com sucesso: REC ${seqNumero} criada com status 'Aguardando Emissão' (sem vencimentos antecipados). Os vencimentos nascerão da emissão efetivas das notas.`,
  }
}

/**
 * GERAÇÃO IDEMPOTENTE DE VENCIMENTOS NO PÓS-EMISSÃO DE CADA NOTA:
 * Chamada quando a NF-e (produtos) e/ou NFS-e (serviços) for emitida/autorizada.
 * Segue as condições de pagamento indicadas na proposta, na OS ou informado manualmente.
 * Proteção explícita: NUNCA aplica regra fixa de parcelamento ("3x" era apenas exemplo).
 */
export async function generateInstallmentsAfterEmission(params: {
  invoiceId: string
  componente: 'produto' | 'servico' | 'ambos'
  valorEmitido?: number
  manualInstallments?: Array<{ dueDate: string; value: number; label?: string }>
}): Promise<{ count: number; total: number; message: string }> {
  const { invoiceId, componente, manualInstallments } = params

  const invoice = await pb.collection('invoices').getOne(invoiceId, {
    expand: 'link_proposta,link_os',
  })

  // PROTEÇÃO INEGOCIÁVEL: REC 005, 006, 007, 008, 0012 e 0013 protegidas
  const numLimpo = (invoice.numero || '').toUpperCase().trim()
  if (['REC-005', 'REC-006', 'REC-007', 'REC-008', 'REC-0012', 'REC-0013'].includes(numLimpo)) {
    return {
      count: 0,
      total: 0,
      message: `Fatura ${numLimpo} protegida por regra de integridade histórica — vencimentos não alterados.`,
    }
  }

  // REGRA ESTRUTURAL (VINCULAÇÃO À QUITAÇÃO EXISTENTE):
  // Se a fatura já tem pagamento registrado (status 'Paga' ou data_pagamento_produto / data_pagamento_servico),
  // NUNCA criar recebível novo! Vincula à quitação existente para evitar dupla contagem no caixa.
  const isPaga = invoice.status === 'Paga'
  const pagProd = Boolean(invoice.data_pagamento_produto)
  const pagServ = Boolean(invoice.data_pagamento_servico)
  const quitadaTotal = isPaga || (pagProd && pagServ)

  // Checar se o componente específico já está quitado
  const quitadoComponente =
    quitadaTotal ||
    (componente === 'produto' && pagProd) ||
    (componente === 'servico' && pagServ) ||
    (componente === 'ambos' && pagProd && pagServ)

  if (quitadoComponente) {
    const dataRef =
      invoice.data_pagamento_produto || invoice.data_pagamento_servico || 'pagamento anterior'
    return {
      count: 0,
      total: 0,
      message: `Fatura ${numLimpo} já possui quitação registrada (${dataRef}, status="${invoice.status}"). Vinculado à quitação existente sem criar novo recebível.`,
    }
  }

  // Idempotência e Reuso Estrutural:
  // 1. Verificar se já existem recebíveis vinculados a esta fatura-mãe (fatura_pai = invoiceId)
  const existingReceivables = await pb.collection('invoices').getFullList({
    filter: `fatura_pai = "${invoiceId}" && tipo_documento_financeiro = "recebivel" && status != "Cancelada"`,
  })

  // 2. Se a fatura-mãe possui link_proposta, checar se já existem recebíveis da mesma proposta
  // evitando que reemissões ou chamadas repetidas criem duplicatas de recebíveis (ex: REC-023)
  let proposalReceivables: any[] = []
  if (invoice.link_proposta) {
    try {
      proposalReceivables = await pb.collection('invoices').getFullList({
        filter: `link_proposta = "${invoice.link_proposta}" && tipo_documento_financeiro = "recebivel" && status != "Cancelada"`,
      })
    } catch {
      /* intentionally ignored */
    }
  }

  // Se existirem recebíveis da proposta sem fatura_pai vinculada, reusar e vincular à fatura_pai
  for (const pr of proposalReceivables) {
    if (!pr.fatura_pai) {
      await pb
        .collection('invoices')
        .update(pr.id, { fatura_pai: invoice.id })
        .catch(() => {})
      existingReceivables.push(pr)
    }
  }

  const hasReceivablesProd = existingReceivables.some((r) => r.tipo === 'produto')
  const hasReceivablesServ = existingReceivables.some((r) => r.tipo === 'servico')

  const componentsToGenerate: ('produto' | 'servico')[] = []
  if (componente === 'produto' && !hasReceivablesProd) componentsToGenerate.push('produto')
  if (componente === 'servico' && !hasReceivablesServ) componentsToGenerate.push('servico')
  if (componente === 'ambos') {
    if (!hasReceivablesProd) componentsToGenerate.push('produto')
    if (!hasReceivablesServ) componentsToGenerate.push('servico')
  }

  if (componentsToGenerate.length === 0) {
    return {
      count: 0,
      total: 0,
      message:
        'Vencimentos já foram gerados anteriormente para este componente fiscal (idempotência preservada).',
    }
  }

  // REGRA ESTRUTURAL: ler regime de recebimento sempre do documento de origem:
  // 1. Proposta vinculada diretamente
  // 2. Contrato vinculado à fatura (ou proposta atrelada ao contrato)
  // 3. Ordem de Serviço vinculada (ou proposta de origem da OS)
  let proposal = invoice.expand?.link_proposta as ProposalModel | undefined

  if (!proposal && invoice.contrato_id) {
    try {
      const contractRec = await pb.collection('contracts').getOne(invoice.contrato_id, {
        expand: 'proposta_id',
      })
      if (contractRec?.expand?.proposta_id) {
        proposal = contractRec.expand.proposta_id as ProposalModel
      }
    } catch {
      /* intentionally ignored */
    }
  }

  if (!proposal && invoice.link_os) {
    try {
      const osRec = await pb.collection('service_orders').getOne(invoice.link_os, {
        expand: 'proposta_origem',
      })
      if (osRec?.expand?.proposta_origem) {
        proposal = osRec.expand.proposta_origem as ProposalModel
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // REGRA ESTRUTURAL (correção REC-117 / Proposta 424/26): faturas emitidas direto
  // por NFS-e/NF-e carregam apenas link_orcamento (sem link_proposta). Resolver a
  // proposta pelo orçamento de origem, preferindo a versão que já tem parcelas_json
  // gravado — sem isso a fatura nascia "à vista" mesmo com proposta parcelada.
  if (!proposal && invoice.link_orcamento) {
    try {
      const proposalsByQuote = await pb.collection('proposals').getList(1, 20, {
        filter: `orcamento_origem = "${invoice.link_orcamento}"`,
        sort: '-versao',
      })
      const items = proposalsByQuote.items as ProposalModel[]
      const comParcelas = items.find(
        (p) => Array.isArray(p.parcelas_json) && p.parcelas_json.length > 0,
      )
      proposal = comParcelas || items[0] || undefined
    } catch {
      /* intentionally ignored */
    }
  }

  const formaTipo = (proposal?.forma_pagamento_tipo || 'À Vista').trim()
  const formaDetalhe = (proposal?.forma_pagamento_detalhe || '').trim()

  const today = new Date()

  // Helper para somar dias a uma data
  const addDays = (d: Date, days: number) => {
    const nd = new Date(d.getTime())
    nd.setDate(nd.getDate() + days)
    return nd.toISOString().slice(0, 10)
  }

  const parseDays = (txt?: string, fb = 30) => {
    if (!txt) return fb
    const m = txt.match(/\d+/)
    return m ? parseInt(m[0], 10) : fb
  }

  const parseN = (txt?: string, fb = 1) => {
    if (!txt) return fb
    const m = txt.match(/\d+/)
    return m ? Math.max(1, parseInt(m[0], 10)) : fb
  }

  let totalCreated = 0
  let totalValue = 0

  // ESTRUTURA (correção REC-0012 / Proposta 264/26): em fatura bipartida (produtos E serviços),
  // se o valor do componente estiver ausente/zerado, NUNCA usar o total da fatura como fallback —
  // isso gerava recebível de "Serviços (NFS-e)" com materiais+serviços somados. Nesses casos o
  // vencimento do componente NÃO é gerado e o resultado sinaliza a pendência para revisão manual
  // (sem recálculo automático de valores — faturamento a partir de OS é somente leitura).
  // Bipartida REAL (mãe desdobrada CON-023): nota_divisao = 'mae' (fix valores 436/26).
  // O fallback por "valor_produtos > 0 && valor_servicos > 0" já não engana mais:
  // a mãe bipartida nasce com AMBOS os lados preenchidos (v0.0.1147), e o
  // fallback antigo contava RECEBÍVEL como bipartida (não é — é componente único).
  const faturaBipartida = (invoice as any).nota_divisao === 'mae'
  const avisosRevisao: string[] = []

  // Determinar estrutura de datas de vencimento sincronizadas por condição de pagamento
  // Para que parcelas de materiais e serviços tenham exatamente as MESMAS datas pareadas
  const getDatesForPlan = (nParcelas: number): string[] => {
    const dates: string[] = []
    if (formaTipo.startsWith('Parcelas') || formaTipo === 'parcelado') {
      for (let i = 1; i <= nParcelas; i++) {
        // Se a fatura-mãe já tem duplicatas com datas definidas, tentar alinhar
        dates.push(addDays(today, i * 30))
      }
    } else if (formaTipo.includes('50% Sinal')) {
      const prazoDias = parseDays(proposal?.prazo_execucao, 30)
      dates.push(today.toISOString().slice(0, 10))
      dates.push(addDays(today, prazoDias))
    } else if (formaTipo.startsWith('Faturado')) {
      const dias = parseDays(formaDetalhe, 30)
      dates.push(addDays(today, dias))
    } else {
      dates.push(today.toISOString().slice(0, 10))
    }
    return dates
  }

  for (const comp of componentsToGenerate) {
    const valorComponente =
      comp === 'produto' ? Number(invoice.valor_produtos) || 0 : Number(invoice.valor_servicos) || 0

    let compValor: number
    if (valorComponente > 0) {
      compValor = valorComponente
    } else if (faturaBipartida) {
      // Fatura bipartida com valor do componente indeterminável: sinalizar, NUNCA inferir nem usar o total geral.
      avisosRevisao.push(
        comp === 'produto'
          ? 'valor de produtos não determinado na fatura bipartida — vencimento de Materiais NÃO gerado (revisar manualmente a composição produtos × serviços)'
          : 'valor de serviços não determinado na fatura bipartida — vencimento de Serviços NÃO gerado (revisar manualmente a composição produtos × serviços)',
      )
      continue
    } else {
      // Fatura de componente único estrito: o total da fatura É o valor deste componente.
      compValor =
        comp === 'produto'
          ? componente === 'produto'
            ? Number(params.valorEmitido || invoice.valor)
            : 0
          : componente === 'servico'
            ? componente === 'servico'
              ? Number(params.valorEmitido || invoice.valor)
              : 0
            : 0
    }

    if (compValor <= 0) continue

    // Montar plano de parcelas conforme informado manualmente, ou pela proposta
    interface Plan {
      dueDate: string
      value: number
      label: string
    }
    const plans: Plan[] = []

    if (Array.isArray(manualInstallments) && manualInstallments.length > 0) {
      manualInstallments.forEach((mi, idx) => {
        plans.push({
          dueDate: mi.dueDate || today.toISOString().slice(0, 10),
          value: Number(mi.value) || compValor,
          label: mi.label || `Parcela ${idx + 1}/${manualInstallments.length}`,
        })
      })
    } else if (
      proposal?.parcelas_json &&
      (Array.isArray(proposal.parcelas_json)
        ? proposal.parcelas_json.length > 0
        : String(proposal.parcelas_json ?? '').trim() !== '')
    ) {
      // REGRA ESTRUTURAL (Sinal + Parcelas): cada item do parcelas_json gravado na
      // proposta É um recebível (sinal + parcelas mensais com valores próprios).
      // Usa o valor do item (pj.valor); rateio igual só quando a soma dos itens
      // divergir do total emitido (valores incoerentes com a nota).
      const planItens = proposal.parcelas_json as Array<Record<string, any>>
      const n = planItens.length
      const somaItens = planItens.reduce((s, pj) => s + (Number(pj?.valor) || 0), 0)
      const usaValoresItens = somaItens > 0 && Math.abs(somaItens - compValor) <= 0.05
      const part = Math.round((compValor / n) * 100) / 100
      let acc = 0
      planItens.forEach((pj: any, idx: number) => {
        const isLast = idx === n - 1
        let v: number
        if (!usaValoresItens) {
          v = isLast ? Math.round((compValor - acc) * 100) / 100 : part
        } else if (
          comp === 'produto' &&
          typeof pj.valor_materiais === 'number' &&
          pj.valor_materiais > 0
        ) {
          v = pj.valor_materiais
        } else if (
          comp === 'servico' &&
          typeof pj.valor_servicos === 'number' &&
          pj.valor_servicos > 0
        ) {
          v = pj.valor_servicos
        } else {
          v = Number(pj?.valor) || 0
        }
        acc += v
        const diasItem = Number(pj?.dias)
        const due =
          pj.data_vencimento ||
          (Number.isFinite(diasItem)
            ? addDays(today, diasItem)
            : addDays(today, idx === 0 ? 0 : idx * 30))
        plans.push({
          dueDate: due,
          value: v,
          label: pj.descricao || `Parcela ${idx + 1}/${n}`,
        })
      })
    } else if (faturaBipartida || formaTipo.startsWith('Parcelas') || formaTipo === 'parcelado') {
      // Regra estrutural para propostas bipartidas (ou parcelado):
      // Vencimentos 7/30/60 dias a partir da autorização; 3 parcelas com centavo ajustado na última.
      // Regra do projeto: à vista = 7 dias da emissão (nunca 0 dias).
      const n = faturaBipartida ? 3 : parseN(formaDetalhe, 3)
      const part = Math.round((compValor / n) * 100) / 100
      let acc = 0
      const dates = [addDays(today, 7), addDays(today, 30), addDays(today, 60)]
      for (let i = 1; i <= n; i++) {
        const isLast = i === n
        const v = isLast ? Math.round((compValor - acc) * 100) / 100 : part
        acc += v
        plans.push({
          dueDate: dates[i - 1] || addDays(today, (i - 1) * 30),
          value: v,
          label: `Parcela ${i}/${n}`,
        })
      }
    } else if (formaTipo.includes('50% Sinal')) {
      // No momento da emissão, se houver término/parcela restante
      const half1 = Math.round(compValor * 0.5 * 100) / 100
      const half2 = Math.round((compValor - half1) * 100) / 100
      const dates = getDatesForPlan(2)
      plans.push({
        dueDate: dates[0] || today.toISOString().slice(0, 10),
        value: half1,
        label: '1ª Parcela (50%)',
      })
      plans.push({
        dueDate: dates[1] || addDays(today, 30),
        value: half2,
        label: `2ª Parcela (50%)`,
      })
    } else {
      plans.push({
        dueDate: today.toISOString().slice(0, 10),
        value: compValor,
        label: 'Vencimento integral',
      })
    }

    // Gravar cada recebível no banco
    const totalInst = plans.length
    for (let pi = 0; pi < totalInst; pi++) {
      const pl = plans[pi]
      const pNum = pi + 1

      // Idempotência por parcela: verificar se já existe recebível desta parcela e componente
      const alreadyExists = existingReceivables.some(
        (r) => r.tipo === comp && Number(r.parcela_numero) === pNum,
      )
      if (alreadyExists) {
        continue
      }

      const seq = await getNextSequence('invoices', 'REC')
      const compLabel = comp === 'produto' ? 'Materiais (NF-e)' : 'Serviços (NFS-e)'

      await pb.collection('invoices').create({
        numero: seq,
        cliente: invoice.cliente,
        endereco_execucao: invoice.endereco_execucao || undefined,
        tipo: comp,
        data_emissao: today.toISOString().slice(0, 10),
        data_vencimento: pl.dueDate,
        status: 'Emitida',
        valor: pl.value,
        valor_produtos: comp === 'produto' ? pl.value : 0,
        valor_servicos: comp === 'servico' ? pl.value : 0,
        custo_total: 0,
        margem: 100,
        provedor: 'manual',
        link_proposta: invoice.link_proposta || undefined,
        link_orcamento: invoice.link_orcamento || undefined,
        link_os: invoice.link_os || undefined,
        fatura_pai: invoice.id,
        tipo_documento_financeiro: 'recebivel',
        parcela_numero: pi + 1,
        parcelas_total: totalInst,
        observacoes: `Contas a Receber — ${compLabel} — ${pl.label} (${pi + 1}/${totalInst}) — Origem: Fatura ${invoice.numero}. Vencimento: ${pl.dueDate}`,
        historico_status: [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Emitida',
            motivo: `Vencimento ${pi + 1}/${totalInst} gerado na emissão efetiva da nota de ${compLabel}`,
          },
        ],
      })

      totalCreated++
      totalValue += pl.value
    }

    // Atualizar data de vencimento correspondente na fatura-mãe
    const firstDue = plans[0]?.dueDate
    const updatePayload: Record<string, unknown> = {}
    if (comp === 'produto') {
      updatePayload.data_vencimento_produto = firstDue
      updatePayload.status_produto = 'Pendente'
    } else {
      updatePayload.data_vencimento_servico = firstDue
      updatePayload.status_servico = 'Pendente'
    }
    if (!invoice.data_vencimento && firstDue) {
      updatePayload.data_vencimento = firstDue
    }

    // RODADA 7 (decisão do usuário): a nota fiscal PARCELADA deve levar TODAS as
    // datas de vencimento no campo de vencimento da nota — gravar duplicatas_json
    // na fatura-mãe com TODAS as parcelas geradas (o emissor NF-e/NFS-e,
    // route_provider_emit.js, lê este campo e injeta as duplicatas reais).
    // Mantém o 1º vencimento como está. Em fatura bipartida, o primeiro
    // componente a gravar vence (datas são pareadas; evita sobrescrever o par).
    if (plans.length > 0 && !invoice.duplicatas_json) {
      updatePayload.duplicatas_json = plans.map((pl, idx) => ({
        numero: String(idx + 1).padStart(3, '0'),
        data_vencimento: pl.dueDate,
        valor: Math.round((Number(pl.value) || 0) * 100) / 100,
      }))
    }

    await pb
      .collection('invoices')
      .update(invoice.id, updatePayload)
      .catch(() => {})
  }

  const sufixoAviso = avisosRevisao.length > 0 ? ` ATENÇÃO: ${avisosRevisao.join(' | ')}.` : ''
  return {
    count: totalCreated,
    total: totalValue,
    message: `${totalCreated} vencimento(s) gerado(s) com sucesso a partir da emissão efetiva das notas (R$ ${totalValue.toFixed(2)}).${sufixoAviso}`,
  }
}
