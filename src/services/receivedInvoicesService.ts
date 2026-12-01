import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import {
  InboundInvoiceModel,
  ProductModel,
  FiscalSettingsModel,
  InboundInvoiceItem,
} from '@/types/erp'
import { formatCPFCNPJ } from '@/lib/formatters'
import {
  findMatchingLink,
  normalizeItemText,
  getAllNfeItemLinks,
} from '@/services/nfeItemLinkService'
import { getCentralStockLocation } from '@/services/stockLocationService'

export interface FocusReceivedNfeItem {
  nome_emitente?: string
  documento_emitente?: string
  cnpj_destinatario?: string
  chave_nfe: string
  valor_total?: string
  data_emissao?: string
  situacao?: string
  manifestacao_destinatario?:
    | 'nulo'
    | 'ciencia'
    | 'confirmacao'
    | 'desconhecimento'
    | 'nao_realizada'
  nfe_completa?: boolean
  tipo_nfe?: string
  versao?: number
  digest_value?: string
  numero_carta_correcao?: string
  carta_correcao?: string
  data_carta_correcao?: string
  data_cancelamento?: string
  justificativa_cancelamento?: string
}

export interface DfeSyncReport {
  executed_at?: string
  duracao_ms?: number
  provedor?: string
  ambiente?: string
  cnpj_consultado?: string
  nfe_encontradas?: number
  nfse_encontradas?: number
  novas_importadas?: number
  atualizadas?: number
  manifestadas?: number
  xmls_baixados?: number
  erros?: string[]
  resumo?: string
}

export interface DfeFetchResult {
  ok: boolean
  disponivel: boolean
  provedor?: string
  ambiente?: string
  cnpj_consultado?: string
  motivo?: string
  mensagem?: string
  total?: number
  notas: FocusReceivedNfeItem[]
  statusCode?: number
  syncReport?: DfeSyncReport
}

export interface ManifestResult {
  ok: boolean
  status?: string
  status_sefaz?: string
  mensagem_sefaz?: string
  protocolo?: string
  data_manifesto?: string
  tipo?: string
  error?: string
}

export interface AutomationExecutionReport {
  chave: string
  numero_nota: string
  emitente: string
  manifestada: boolean
  financeiro_gerado: boolean
  estoque_gerado: boolean
  aguardando_manual: boolean
  motivo_manual?: string
  itens_ignorados_estoque_flag: string[]
  detalhes: string[]
}

/**
 * Dispara a sincronização ativa no backend contra o provedor (Focus NFe)
 * Chamada pelo botão "Buscar Novas Notas Agora" na tela de Notas Recebidas
 */
export async function syncReceivedNfesBackend(): Promise<{
  ok: boolean
  report?: DfeSyncReport
  error?: string
}> {
  try {
    const res = await pb.send<{ ok: boolean; report?: DfeSyncReport; error?: string }>(
      '/backend/v1/fiscal/dfe/sync',
      {
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        headers: { Authorization: getAuthBearerToken() },
        method: 'POST',
        requestKey: null,
      },
    )
    return res
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        err?.data?.error ||
        'Falha de comunicação com o backend durante a sincronização de DF-e.',
    }
  }
}

/**
 * Consulta o backend para buscar notas recebidas contra a empresa no provedor (Focus NFe)
 */
export async function fetchReceivedNfes(): Promise<DfeFetchResult> {
  try {
    const res = await pb.send<DfeFetchResult>('/backend/v1/fiscal/dfe/recebidas', {
      method: 'GET',
      requestKey: null,
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      headers: { Authorization: getAuthBearerToken() },
    })
    return res
  } catch (err: any) {
    return {
      ok: false,
      disponivel: false,
      motivo:
        err?.message ||
        'Detecção automática indisponível no momento — importe o XML da nota recebida manualmente.',
      notas: [],
    }
  }
}

/**
 * Manifesta uma nota recebida via backend (ciência, confirmação, etc.)
 */
export async function manifestNfe(params: {
  chave: string
  tipo: 'ciencia' | 'confirmacao' | 'desconhecimento' | 'nao_realizada'
  justificativa?: string
}): Promise<ManifestResult> {
  try {
    const res = await pb.send<ManifestResult>('/backend/v1/fiscal/dfe/manifestar', {
      method: 'POST',
      body: params,
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      headers: { Authorization: getAuthBearerToken() },
      requestKey: null,
    })
    return res
  } catch (err: any) {
    // Tentar extrair a mensagem real do JSON retornado pelo backend/SEFAZ/Focus
    let msg = err?.data?.error || err?.response?.error || err?.data?.message || err?.message || ''
    if (typeof err?.data === 'string') {
      try {
        const parsed = JSON.parse(err.data)
        if (parsed.error) msg = parsed.error
        else if (parsed.message) msg = parsed.message
      } catch {
        /* intentionally ignored */
      }
    }
    if (!msg || msg === 'Something went wrong.') {
      msg = 'Falha ao comunicar com a SEFAZ. Verifique o tipo do documento ou tente novamente.'
    }
    return {
      ok: false,
      error: msg,
    }
  }
}

/**
 * Baixa o XML completo da nota recebida pela chave de acesso
 */
export async function downloadNfeXml(
  chave: string,
): Promise<{ ok: boolean; xml?: string; error?: string }> {
  try {
    const res = await pb.send<{ ok: boolean; xml?: string; error?: string }>(
      `/backend/v1/fiscal/dfe/xml/${encodeURIComponent(chave)}`,
      {
        method: 'GET',
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        headers: { Authorization: getAuthBearerToken() },
        requestKey: null,
      },
    )
    return res
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Não foi possível obter o XML integral. Certifique-se de manifestar a nota primeiro.',
    }
  }
}

/**
 * Parser client-side do XML de NF-e
 */
export function parseNfeXmlContent(xmlStr: string) {
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(xmlStr, 'text/xml')

  const parseError = xmlDoc.getElementsByTagName('parsererror')
  if (parseError.length > 0) {
    throw new Error('O conteúdo XML não é válido.')
  }

  const chNFe =
    xmlDoc.getElementsByTagName('chNFe')[0]?.textContent ||
    xmlDoc.getElementsByTagName('infNFe')[0]?.getAttribute('Id')?.replace('NFe', '') ||
    `CHAVE-${Date.now()}`

  const nNF = xmlDoc.getElementsByTagName('nNF')[0]?.textContent || '0000'
  const serie = xmlDoc.getElementsByTagName('serie')[0]?.textContent || '1'
  const dhEmi =
    xmlDoc.getElementsByTagName('dhEmi')[0]?.textContent ||
    xmlDoc.getElementsByTagName('dEmi')[0]?.textContent ||
    new Date().toISOString().split('T')[0]

  const emit = xmlDoc.getElementsByTagName('emit')[0]
  const emitNome = emit?.getElementsByTagName('xNome')[0]?.textContent || 'Fornecedor XML'
  const rawEmitCpfCnpj =
    emit?.getElementsByTagName('CNPJ')[0]?.textContent?.trim() ||
    emit?.getElementsByTagName('CPF')[0]?.textContent?.trim() ||
    ''
  const emitCNPJ = rawEmitCpfCnpj ? formatCPFCNPJ(rawEmitCpfCnpj) : '00.000.000/0000-00'

  const dest = xmlDoc.getElementsByTagName('dest')[0]
  const destCNPJ =
    dest?.getElementsByTagName('CNPJ')[0]?.textContent ||
    dest?.getElementsByTagName('CPF')[0]?.textContent ||
    ''

  const vNF = parseFloat(xmlDoc.getElementsByTagName('vNF')[0]?.textContent || '0')
  const vProd = parseFloat(xmlDoc.getElementsByTagName('vProd')[0]?.textContent || '0')

  const detList = xmlDoc.getElementsByTagName('det')
  const items: {
    codigo: string
    descricao: string
    ncm: string
    cfop: string
    unidade: string
    quantidade: number
    preco_unitario: number
    subtotal: number
  }[] = []

  for (let i = 0; i < detList.length; i++) {
    const det = detList[i]
    const prod = det.getElementsByTagName('prod')[0]
    if (prod) {
      const cProd = prod.getElementsByTagName('cProd')[0]?.textContent || ''
      const xProd = prod.getElementsByTagName('xProd')[0]?.textContent || ''
      const NCM = prod.getElementsByTagName('NCM')[0]?.textContent || ''
      const CFOP = prod.getElementsByTagName('CFOP')[0]?.textContent || ''
      const uCom = (prod.getElementsByTagName('uCom')[0]?.textContent || 'UN').trim()
      const qCom = parseFloat(prod.getElementsByTagName('qCom')[0]?.textContent || '1')
      const vUnCom = parseFloat(prod.getElementsByTagName('vUnCom')[0]?.textContent || '0')
      const vProdItem = parseFloat(prod.getElementsByTagName('vProd')[0]?.textContent || '0')

      items.push({
        codigo: cProd,
        descricao: xProd,
        ncm: NCM,
        cfop: CFOP,
        unidade: uCom,
        quantidade: qCom,
        preco_unitario: vUnCom,
        subtotal: vProdItem,
      })
    }
  }

  // Leitura das formas e condições de pagamento do XML
  // //pag/detPag/tPag e //pag/detPag/indPag
  const detPagList = xmlDoc.getElementsByTagName('detPag')
  let tPag = ''
  let indPag = ''
  if (detPagList.length > 0) {
    tPag = detPagList[0].getElementsByTagName('tPag')[0]?.textContent?.trim() || ''
    indPag = detPagList[0].getElementsByTagName('indPag')[0]?.textContent?.trim() || ''
  } else {
    // Caso o XML use <pag><tPag> diretamente
    tPag = xmlDoc.getElementsByTagName('tPag')[0]?.textContent?.trim() || ''
    indPag = xmlDoc.getElementsByTagName('indPag')[0]?.textContent?.trim() || ''
  }

  // Tabela de conversão tPag -> forma de pagamento interna:
  // 01 -> 'Dinheiro', 02 -> 'Cheque', 03 -> 'Cartão de Crédito', 04 -> 'Cartão de Débito', 15 -> 'Boleto', 16/17 -> 'PIX', demais/99 -> 'Boleto'
  let formaPagamentoSugerida = 'Boleto'
  if (tPag === '01') {
    formaPagamentoSugerida = 'Dinheiro'
  } else if (tPag === '02') {
    formaPagamentoSugerida = 'Cheque'
  } else if (tPag === '03') {
    formaPagamentoSugerida = 'Cartão de Crédito'
  } else if (tPag === '04') {
    formaPagamentoSugerida = 'Cartão de Débito'
  } else if (tPag === '15') {
    formaPagamentoSugerida = 'Boleto'
  } else if (tPag === '16' || tPag === '17') {
    formaPagamentoSugerida = 'PIX'
  } else {
    formaPagamentoSugerida = 'Boleto'
  }

  const dataEmissaoLimpa = dhEmi.split('T')[0]

  // Parcelas do XML: ler as duplicatas <cobr><dup>
  const installments: { numero: string; vencimento: string; valor: number }[] = []
  const dupList = xmlDoc.getElementsByTagName('dup')
  for (let i = 0; i < dupList.length; i++) {
    const d = dupList[i]
    const nDup = d.getElementsByTagName('nDup')[0]?.textContent || `${i + 1}`
    const rawVenc = d.getElementsByTagName('dVenc')[0]?.textContent?.trim() || ''
    const dVenc = rawVenc.includes('T') ? rawVenc.split('T')[0] : rawVenc
    const vDup = parseFloat(d.getElementsByTagName('vDup')[0]?.textContent || '0')
    if (dVenc) {
      installments.push({ numero: nDup, vencimento: dVenc, valor: vDup })
    }
  }

  const totalNotaCalculado = vNF || vProd

  // Fallback 1: se não houver <dup> mas houver <cobr><fat> com vLiq / dVenc
  if (installments.length === 0) {
    const fatList = xmlDoc.getElementsByTagName('fat')
    if (fatList.length > 0) {
      const fat = fatList[0]
      const vLiq = parseFloat(fat.getElementsByTagName('vLiq')[0]?.textContent || '0')
      const rawFatVenc = fat.getElementsByTagName('dVenc')[0]?.textContent?.trim() || ''
      const fatVenc = rawFatVenc.includes('T') ? rawFatVenc.split('T')[0] : rawFatVenc
      const fatValor = vLiq > 0 ? vLiq : totalNotaCalculado
      if (fatVenc || fatValor > 0) {
        let fallbackVenc = fatVenc
        if (!fallbackVenc) {
          if (indPag === '0') {
            fallbackVenc = dataEmissaoLimpa
          } else {
            const d = new Date(dataEmissaoLimpa || Date.now())
            d.setDate(d.getDate() + 30)
            fallbackVenc = d.toISOString().split('T')[0]
          }
        }
        installments.push({
          numero: '1',
          vencimento: fallbackVenc,
          valor: fatValor,
        })
      }
    }
  }

  // Fallback 2: se não houver cobrança nenhuma, gerar 1 parcela única com o valor total da nota
  // (vencimento = data de emissão se à vista; D+30 se a prazo)
  if (installments.length === 0) {
    let vencimentoPadrao = dataEmissaoLimpa
    if (indPag !== '0') {
      // a prazo (indPag === '1' ou ausente)
      const d = new Date(dataEmissaoLimpa || Date.now())
      if (isNaN(d.getTime())) {
        vencimentoPadrao = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split('T')[0]
      } else {
        d.setDate(d.getDate() + 30)
        vencimentoPadrao = d.toISOString().split('T')[0]
      }
    }
    installments.push({
      numero: '1',
      vencimento: vencimentoPadrao,
      valor: totalNotaCalculado,
    })
  }

  // Condição de pagamento tipo: 'a_vista' ou 'parcelado'
  const condicaoPagamentoTipo: 'a_vista' | 'parcelado' =
    installments.length > 1 || indPag === '1' ? 'parcelado' : 'a_vista'

  return {
    chave_acesso: chNFe,
    numero_nota: nNF,
    serie,
    data_emissao: dataEmissaoLimpa,
    emitente_nome: emitNome,
    emitente_cnpj: emitCNPJ,
    destinatario_cnpj: destCNPJ,
    valor_total: totalNotaCalculado,
    valor_produtos: vProd,
    items,
    installments,
    forma_pagamento_sugerida: formaPagamentoSugerida,
    condicao_pagamento_tipo: condicaoPagamentoTipo,
    tPag,
    indPag,
  }
}

/**
 * Obtém as configurações fiscais e de automação vigentes
 */
export async function getFiscalSettings(): Promise<FiscalSettingsModel | null> {
  try {
    const fs = await pb
      .collection('fiscal_settings')
      .getFirstListItem<FiscalSettingsModel>('singleton_key = "only"')
    return fs
  } catch {
    return null
  }
}

/**
 * Atualiza os botões das regras de automação
 */
export async function updateAutomationRules(rules: {
  auto_manifestacao_nfe?: boolean
  auto_entrada_financeiro?: boolean
  auto_entrada_estoque?: boolean
  ultimos_resultados_automacao_json?: any
}): Promise<boolean> {
  try {
    const fs = await pb
      .collection('fiscal_settings')
      .getFirstListItem<FiscalSettingsModel>('singleton_key = "only"')
    await pb.collection('fiscal_settings').update(fs.id, rules)
    return true
  } catch (err) {
    console.error('Erro ao atualizar regras de automação:', err)
    return false
  }
}

/**
 * Avalia se todos os itens de uma nota estão devidamente cadastrados no catálogo
 * (seja por ID direto, código exato, descrição normalizada ou vínculo registrado em nfe_item_links)
 */
export async function evaluateCatalogMatching(params: {
  emitenteCnpj: string
  rawItems: { codigo: string; descricao: string; ncm?: string }[]
  catalogProducts: ProductModel[]
  links: any[]
}): Promise<{
  allRegistered: boolean
  matchedItems: {
    codigo: string
    descricao: string
    catalogProduct?: ProductModel
    isMatched: boolean
    matchedBy: 'id' | 'codigo' | 'nome' | 'link' | 'none'
    naoMovimentarEstoque: boolean
  }[]
}> {
  const { emitenteCnpj, rawItems, catalogProducts, links } = params

  const matchedItems = rawItems.map((raw) => {
    // 1. Verificar se existe link registrado em nfe_item_links
    const linkMatch = findMatchingLink(
      {
        supplierCnpj: emitenteCnpj,
        supplierProductCode: raw.codigo,
        supplierDescription: raw.descricao,
        ncm: raw.ncm,
      },
      links,
    )

    let foundProd: ProductModel | undefined
    let matchedBy: 'id' | 'codigo' | 'nome' | 'link' | 'none' = 'none'

    if (linkMatch?.productId) {
      foundProd = catalogProducts.find((p) => p.id === linkMatch.productId)
      if (foundProd) matchedBy = 'link'
    }

    if (!foundProd && raw.codigo) {
      foundProd = catalogProducts.find(
        (p) => p.codigo && p.codigo.trim().toLowerCase() === raw.codigo.trim().toLowerCase(),
      )
      if (foundProd) matchedBy = 'codigo'
    }

    if (!foundProd && raw.descricao) {
      const normDesc = normalizeItemText(raw.descricao)
      foundProd = catalogProducts.find((p) => p.nome && normalizeItemText(p.nome) === normDesc)
      if (foundProd) matchedBy = 'nome'
    }

    const naoMov = Boolean(foundProd?.nao_movimentar_estoque)

    return {
      codigo: raw.codigo,
      descricao: raw.descricao,
      catalogProduct: foundProd,
      isMatched: Boolean(foundProd),
      matchedBy,
      naoMovimentarEstoque: naoMov,
    }
  })

  const allRegistered = matchedItems.length > 0 && matchedItems.every((it) => it.isMatched)

  return {
    allRegistered,
    matchedItems,
  }
}

/**
 * Executa as automações ativas sobre uma lista de notas recebidas
 */
export async function processAutomationsForInboundNfes(options: {
  rules: {
    auto_manifestacao_nfe: boolean
    auto_entrada_financeiro: boolean
    auto_entrada_estoque: boolean
  }
  detectedNotes: FocusReceivedNfeItem[]
  catalogProducts: ProductModel[]
  links: any[]
}): Promise<AutomationExecutionReport[]> {
  const { rules, detectedNotes, catalogProducts, links } = options
  const reports: AutomationExecutionReport[] = []

  const centralLocation = await getCentralStockLocation()

  for (const nfe of detectedNotes) {
    const report: AutomationExecutionReport = {
      chave: nfe.chave_nfe,
      numero_nota: '',
      emitente: nfe.nome_emitente || 'Fornecedor',
      manifestada: false,
      financeiro_gerado: false,
      estoque_gerado: false,
      aguardando_manual: false,
      itens_ignorados_estoque_flag: [],
      detalhes: [],
    }

    try {
      // 1. REGRA 1: Manifestação Automática (se ativa)
      if (rules.auto_manifestacao_nfe) {
        if (!nfe.manifestacao_destinatario || nfe.manifestacao_destinatario === 'nulo') {
          const manRes = await manifestNfe({
            chave: nfe.chave_nfe,
            tipo: 'ciencia',
          })
          if (manRes.ok) {
            report.manifestada = true
            report.detalhes.push(
              'Manifestação automática (Ciência da Operação) registrada com sucesso.',
            )
          } else {
            report.detalhes.push(`Tentativa de auto-manifestação: ${manRes.error || 'Não aceita'}`)
          }
        } else {
          report.manifestada = true
          report.detalhes.push(
            `Já manifestada anteriormente como "${nfe.manifestacao_destinatario}".`,
          )
        }
      }

      // Se nem regra b nem c estiverem ativas, apenas registra o estado da nota
      if (!rules.auto_entrada_financeiro && !rules.auto_entrada_estoque) {
        reports.push(report)
        continue
      }

      // Para avaliar regras b e c, precisamos do XML completo para ler itens
      let xmlContent = ''
      const xmlRes = await downloadNfeXml(nfe.chave_nfe)
      if (xmlRes.ok && xmlRes.xml) {
        xmlContent = xmlRes.xml
      }

      if (!xmlContent) {
        // XML ainda não disponível no provedor
        report.aguardando_manual = true
        report.motivo_manual =
          'XML completo ainda não distribuído pela SEFAZ (aguarda processamento do provedor ou importação manual).'
        report.detalhes.push(report.motivo_manual)
        reports.push(report)
        continue
      }

      const parsed = parseNfeXmlContent(xmlContent)
      report.numero_nota = parsed.numero_nota
      report.emitente = parsed.emitente_nome

      // Avaliar se TODOS os itens estão no catálogo
      const evalResult = await evaluateCatalogMatching({
        emitenteCnpj: parsed.emitente_cnpj,
        rawItems: parsed.items,
        catalogProducts,
        links,
      })

      if (!evalResult.allRegistered) {
        const pendentes = evalResult.matchedItems
          .filter((it) => !it.isMatched)
          .map((it) => it.descricao || it.codigo)
          .join(', ')

        report.aguardando_manual = true
        report.motivo_manual = `Itens não cadastrados no catálogo: ${pendentes}. Nenhuma entrada automática foi processada.`
        report.detalhes.push(report.motivo_manual)

        // Grava ou atualiza a nota com status "Aguardando conferência manual" para ficar visível na tela
        await upsertInboundInvoiceRecord({
          parsed,
          xmlRaw: xmlContent,
          status: 'Importada',
          statusAutomacao: 'Aguardando conferência manual',
          auditLog: [
            {
              data: new Date().toISOString(),
              usuario: 'Sistema (regra automática)',
              acao: 'Avaliação de Itens da NF-e',
              detalhe: report.motivo_manual,
            },
          ],
          evalResult,
        })

        reports.push(report)
        continue
      }

      // TODOS os itens estão cadastrados!
      // Montar itens para salvar
      const itensProntos: InboundInvoiceItem[] = parsed.items.map((it, idx) => {
        const match = evalResult.matchedItems[idx]
        const prod = match.catalogProduct!
        const naoMov = Boolean(prod.nao_movimentar_estoque)

        if (naoMov) {
          report.itens_ignorados_estoque_flag.push(prod.nome || it.descricao)
        }

        return {
          codigo: it.codigo,
          descricao: it.descricao,
          nome_personalizado: prod.nome || it.descricao,
          produto_id: prod.id,
          produto_codigo: prod.codigo,
          produto_nome: prod.nome,
          vinculo_automatico: true,
          ncm: it.ncm,
          cfop: it.cfop,
          unidade: it.unidade,
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal,
          movimentar_estoque: !naoMov, // Se flag ativa, ignora estoque
          desmembramento: {
            ativo: false,
            fator_conversao: 1,
            unidade_destino: it.unidade || 'un',
            quantidade_final: it.quantidade,
          },
        }
      })

      // 2. REGRA 3 (c): Entrada no Estoque Central (se ativa)
      let itensEstoqueMovimentados = 0
      if (rules.auto_entrada_estoque) {
        for (const it of itensProntos) {
          if (!it.movimentar_estoque || !it.produto_id) {
            continue
          }

          try {
            await pb.collection('stock_movements').create({
              produto: it.produto_id,
              tipo: 'entrada',
              quantidade: it.quantidade,
              motivo: 'compra',
              data: new Date().toISOString(),
              localizacao_destino: centralLocation?.id || null,
              observacoes: `Entrada automática NF-e ${parsed.numero_nota} (${parsed.emitente_nome}) - Item: "${it.produto_nome || it.descricao}" [Sistema (regra automática)]`,
            })

            // Atualizar custo_unitario e ultimo_preco_pago no cadastro do produto
            await pb.collection('products').update(it.produto_id, {
              custo_unitario: it.preco_unitario,
              ultimo_preco_pago: it.preco_unitario,
              fornecedor_padrao: parsed.emitente_nome,
            })

            itensEstoqueMovimentados++
          } catch (stkErr) {
            console.error('Erro ao movimentar estoque automático:', stkErr)
          }
        }

        if (itensEstoqueMovimentados > 0) {
          report.estoque_gerado = true
          report.detalhes.push(
            `Entrada física gerada no Estoque Central para ${itensEstoqueMovimentados} item(ns).`,
          )
        } else if (report.itens_ignorados_estoque_flag.length > 0) {
          report.detalhes.push(
            `Nenhum movimento gerado: todos os itens marcados com flag "Não movimentar estoque" (${report.itens_ignorados_estoque_flag.join(', ')}).`,
          )
        }
      }

      // 3. REGRA 2 (b): Entrada Financeira Automática (se ativa)
      let parcelasGeradas = 0
      let createdInvoiceId = ''

      // Cria ou atualiza a nota fiscal de entrada
      const invoiceRecord = await upsertInboundInvoiceRecord({
        parsed,
        xmlRaw: xmlContent,
        status: itensEstoqueMovimentados > 0 ? 'Processada com Estoque' : 'Processada sem Estoque',
        statusAutomacao:
          rules.auto_entrada_financeiro && rules.auto_entrada_estoque
            ? 'Entrada completa gerada'
            : rules.auto_entrada_financeiro
              ? 'Entrada financeira gerada'
              : 'Entrada no estoque gerada',
        itensJson: itensProntos,
        auditLog: [
          {
            data: new Date().toISOString(),
            usuario: 'Sistema (regra automática)',
            acao: 'Processamento Automático de Entrada',
            detalhe: `Nota ${parsed.numero_nota} processada automaticamente. Regras: Fin=${rules.auto_entrada_financeiro}, Est=${rules.auto_entrada_estoque}.`,
          },
        ],
        evalResult,
      })
      createdInvoiceId = invoiceRecord.id

      if (rules.auto_entrada_financeiro && parsed.valor_total > 0) {
        // Verificar se já há contas a pagar vinculadas a esta nota para evitar duplicidade
        const existingExpenses = await pb.collection('expenses').getFullList({
          filter: `link_nota_entrada = "${createdInvoiceId}"`,
        })

        if (existingExpenses.length === 0) {
          // Gerar parcelas do XML ou parcela única
          const parcelasParaCriar =
            parsed.installments && parsed.installments.length > 0
              ? parsed.installments
              : [
                  {
                    numero: '1',
                    vencimento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
                      .toISOString()
                      .split('T')[0],
                    valor: parsed.valor_total,
                  },
                ]

          for (let pIdx = 0; pIdx < parcelasParaCriar.length; pIdx++) {
            const parc = parcelasParaCriar[pIdx]
            const label =
              parcelasParaCriar.length > 1
                ? ` (Parcela ${parc.numero || pIdx + 1}/${parcelasParaCriar.length})`
                : ''
            const desc = `NF-e ${parsed.numero_nota} - ${parsed.emitente_nome}${label}`

            await pb.collection('expenses').create({
              descricao: desc,
              categoria: 'Compras',
              valor: parc.valor,
              data: parc.vencimento,
              status: 'Pendente',
              forma_pagamento: (parsed.forma_pagamento_sugerida || 'Boleto') as any,
              link_nota_entrada: createdInvoiceId,
              numero_nota: parsed.numero_nota,
              fornecedor: parsed.emitente_nome,
              observacoes: `Contas a pagar gerado automaticamente pelo Sistema (regra automática). Emitente: ${parsed.emitente_nome}. Meio: ${parsed.forma_pagamento_sugerida || 'Boleto'}.`,
            })
            parcelasGeradas++
          }
          report.financeiro_gerado = true
          report.detalhes.push(`${parcelasGeradas} parcela(s) gerada(s) no Contas a Pagar.`)
        } else {
          report.financeiro_gerado = true
          report.detalhes.push('Financeiro já havia sido gerado anteriormente para esta nota.')
        }
      }

      reports.push(report)
    } catch (notaErr: any) {
      report.detalhes.push(`Erro no processamento da nota: ${notaErr?.message || String(notaErr)}`)
      reports.push(report)
    }
  }

  // Atualizar log da última execução nas configurações fiscais
  try {
    const summaryMsg = `Execução em ${new Date().toLocaleString('pt-BR')}: ${reports.length} notas analisadas.`
    await updateAutomationRules({
      ultimos_resultados_automacao_json: {
        ultima_execucao: new Date().toISOString(),
        notas_processadas: reports.length,
        notas_manifestadas: reports.filter((r) => r.manifestada).length,
        entradas_financeiras: reports.filter((r) => r.financeiro_gerado).length,
        entradas_estoque: reports.filter((r) => r.estoque_gerado).length,
        aguardando_manual: reports.filter((r) => r.aguardando_manual).length,
        mensagem: summaryMsg,
      },
    })
  } catch {
    /* intentionally ignored */
  }

  return reports
}

async function upsertInboundInvoiceRecord(data: {
  parsed: any
  xmlRaw: string
  status: any
  statusAutomacao: string
  itensJson?: InboundInvoiceItem[]
  auditLog: any[]
  evalResult?: any
}): Promise<InboundInvoiceModel> {
  const { parsed, xmlRaw, status, statusAutomacao, itensJson, auditLog, evalResult } = data

  const payload: any = {
    chave_acesso: parsed.chave_acesso,
    numero_nota: parsed.numero_nota,
    serie: parsed.serie,
    emitente_nome: parsed.emitente_nome,
    emitente_cnpj: parsed.emitente_cnpj,
    destinatario_cnpj: parsed.destinatario_cnpj,
    data_emissao: parsed.data_emissao || null,
    data_entrada: new Date().toISOString().split('T')[0],
    valor_total: parsed.valor_total,
    valor_produtos: parsed.valor_produtos,
    status,
    origem: 'DF-e Automático Contra Empresa',
    xml_raw: xmlRaw ? xmlRaw.slice(0, 500000) : '',
    status_automacao: statusAutomacao,
    audit_log_json: auditLog,
    regras_aplicadas_json: {
      todos_itens_cadastrados: Boolean(evalResult?.allRegistered),
      itens_sem_estoque_flag: evalResult?.matchedItems
        ?.filter((i: any) => i.naoMovimentarEstoque)
        .map((i: any) => i.descricao),
    },
  }

  if (itensJson && itensJson.length > 0) {
    payload.itens_json = itensJson
  }

  let existing: InboundInvoiceModel | null = null
  try {
    existing = await pb
      .collection('inbound_invoices')
      .getFirstListItem<InboundInvoiceModel>(`chave_acesso = "${parsed.chave_acesso}"`)
  } catch {
    existing = null
  }

  if (existing) {
    // Se a nota já teve entrada finalizada anteriormente, preservar status de conclusão e não reverter
    const existingStatus = String(existing.status || '').toLowerCase()
    const existingStatusConf = String(existing.status_conferencia || '').toLowerCase()
    const isAlreadyCompleted =
      existingStatus === 'processada com estoque' ||
      existingStatus === 'processada sem estoque' ||
      existingStatusConf === 'concluida' ||
      existingStatusConf === 'conferida'

    if (isAlreadyCompleted) {
      delete payload.status
      delete payload.status_automacao
      delete payload.data_entrada
    }

    // Mesclar histórico de auditoria
    const existingLogs = Array.isArray(existing.audit_log_json) ? existing.audit_log_json : []
    payload.audit_log_json = [...existingLogs, ...auditLog]
    return await pb.collection('inbound_invoices').update<InboundInvoiceModel>(existing.id, payload)
  } else {
    return await pb.collection('inbound_invoices').create<InboundInvoiceModel>(payload)
  }
}

/**
 * Busca o XML na Focus / SEFAZ sob demanda para uma nota que está sem itens_json,
 * parseia os itens e salva na inbound_invoices.
 */
export async function fetchAndPopulateInboundInvoiceItems(
  invoice: InboundInvoiceModel,
): Promise<{ ok: boolean; itens: InboundInvoiceItem[]; error?: string }> {
  if (!invoice.chave_acesso) {
    return {
      ok: false,
      itens: [],
      error: 'Nota não possui chave de acesso para consulta de XML na SEFAZ.',
    }
  }

  // 1. Tentar baixar o XML via Focus
  let xmlContent = invoice.xml_raw || ''
  if (!xmlContent || xmlContent.trim().length === 0) {
    const xmlRes = await downloadNfeXml(invoice.chave_acesso)
    if (xmlRes.ok && xmlRes.xml) {
      xmlContent = xmlRes.xml
    }
  }

  if (!xmlContent || xmlContent.trim().length === 0) {
    return {
      ok: false,
      itens: [],
      error: 'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
    }
  }

  try {
    const parsed = parseNfeXmlContent(xmlContent)
    if (!parsed.items || parsed.items.length === 0) {
      return {
        ok: false,
        itens: [],
        error: 'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
      }
    }

    const items: InboundInvoiceItem[] = parsed.items.map((it) => ({
      codigo: it.codigo,
      descricao: it.descricao,
      ncm: it.ncm,
      unidade: it.unidade,
      quantidade: it.quantidade,
      preco_unitario: it.preco_unitario,
      subtotal: it.subtotal,
      movimentar_estoque: true,
    }))

    // Atualiza a nota no PocketBase com os itens e o xml_raw
    try {
      await pb.collection('inbound_invoices').update(invoice.id, {
        itens_json: items,
        xml_raw: xmlContent.slice(0, 500000),
      })
    } catch (saveErr) {
      console.warn('Aviso: itens obtidos mas falha ao persistir na nota:', saveErr)
    }

    return {
      ok: true,
      itens: items,
    }
  } catch (parseErr: any) {
    return {
      ok: false,
      itens: [],
      error:
        parseErr?.message ||
        'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
    }
  }
}
