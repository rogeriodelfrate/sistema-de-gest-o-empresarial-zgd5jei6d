/**
 * ESPELHO JS de src/services/invoiceDocumentAssembly.ts — FONTE ÚNICA da montagem
 * do documento fiscal/financeiro (v0.0.1103).
 *
 * Consumido pelo cron de contratos (cron_invoices.js) na JSVM (Goja), que não
 * carrega TypeScript: mesmo padrão do aceite (route_public_proposals.js, v0.0.1102)
 * e de lib_emissao_contratos_rec.js (require template literal INLINE no callback
 * — require(`${__hooks}/lib_invoice_document_assembly.js`) — provado v0.0.942/
 * v0.0.1182/v0.0.1186; concatenação dá "Invalid module" no JSVM; fallback
 * globalThis). QUALQUER mudança de regra começa no .ts e é espelhada
 * AQUI — nunca divergir (regra permanente: tratativas financeiras na estrutura TODA).
 *
 * MODELO DE DESCONTO (padrão REC-0147, vale para TODOS os documentos):
 * - A fatura nasce com VALOR CHEIO (itens e cabeçalho);
 * - O DESCONTO TOTAL entra em um CAMPO PRÓPRIO DO CABEÇALHO (valor_desconto);
 * - Valor final = cheio − desconto;
 * - Desconto NÃO é item a item: NÃO distribuir/ratear desconto nos itens.
 *
 * Publica globalThis.__libInvoiceDocumentAssembly (precedente lib_nfse_nacional)
 * e module.exports (require de arquivo local do pb_hooks).
 */
;(function () {
  const round2 = function (n) {
    return Math.round((Number(n) || 0) * 100) / 100
  }

  // === Espelho de calcClassificacao (invoiceDocumentAssembly.ts) ===
  function calcClassificacao(item, productsList) {
    const lista = Array.isArray(productsList) ? productsList : []
    const prod =
      item && item.produtoId
        ? lista.find(function (p) {
            return p && p.id === item.produtoId
          })
        : undefined
    const prodTipo = String((prod && prod.tipo) || '')
      .toLowerCase()
      .trim()
    const subtotal = Number(item && item.subtotal) || 0
    const lado =
      (item && item.tipo_item === 'servico') ||
      prodTipo === 'serviço' ||
      prodTipo === 'servico' ||
      Boolean(
        !(item && item.ncm) &&
        !(prod && prod.ncm) &&
        Boolean(
          (item && (item.lc116 || item.codigo_municipal || item.cnae || item.codigo_emissao)) ||
          (prod && (prod.lc116 || prod.codigo_servico_municipal)),
        ),
      )
        ? 'servico'
        : 'produto'
    return { lado: lado, subtotal: subtotal }
  }

  // === Espelho de calcDescBlocoProposta ===
  function calcDescBlocoProposta(cheio, valor, tipo) {
    if (!(cheio > 0)) return 0
    const v = Number(valor) || 0
    const desc = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
    return round2(Math.min(Math.max(desc, 0), cheio))
  }

  // === Espelho de calcDescontoCabecalho ===
  // Desconto TOTAL do documento (modelo de cabeçalho): cheio − valor final,
  // nunca negativo, nunca maior que o cheio. Itens NUNCA recebem desconto.
  function calcDescontoCabecalho(cheio, valorFinal) {
    const cheioR = round2(cheio)
    const finalR = round2(valorFinal)
    const desc = round2(cheioR - finalR)
    return Math.min(Math.max(desc, 0), cheioR)
  }

  // === Espelho de calcularBlocosProposta ===
  function calcularBlocosProposta(input) {
    const cheioProdProposta = (input.cheioProdutos || 0) + (Number(input.valorFrete) || 0)
    const isMistaProp = input.isOrigemProposta && cheioProdProposta > 0 && input.cheioServicos > 0
    const descServAplic = input.isOrigemProposta
      ? Math.min(input.descPropostaServicos, input.cheioServicos)
      : 0
    const descTotalAplic = input.isOrigemProposta
      ? Math.min(input.descPropostaTotal, input.totalItens)
      : 0
    const temDescontoProposta = input.isOrigemProposta && descTotalAplic > 0
    const descProdAplic = round2(descTotalAplic - descServAplic)
    const liqServ = round2(input.cheioServicos - descServAplic)
    const liqProd = round2(cheioProdProposta - descProdAplic)
    const valorLiquidoProposta = cheioProdProposta > 0 ? liqProd : liqServ
    const margemProposta =
      valorLiquidoProposta > 0
        ? ((valorLiquidoProposta - input.custoTotal) / valorLiquidoProposta) * 100
        : 0
    return {
      cheioProdProposta: cheioProdProposta,
      isMistaProp: isMistaProp,
      descServAplic: descServAplic,
      descTotalAplic: descTotalAplic,
      temDescontoProposta: temDescontoProposta,
      descProdAplic: descProdAplic,
      liqServ: liqServ,
      liqProd: liqProd,
      valorLiquidoProposta: valorLiquidoProposta,
      margemProposta: margemProposta,
    }
  }

  // === Espelho de buildFilhaServicoNfse ===
  function buildFilhaServicoNfse(input) {
    const cheio = round2(Number(input.liqServ) + Number(input.descServAplic || 0))
    return {
      numero: input.numeroMae + '-SRV',
      cliente: input.cliente,
      endereco_execucao: input.enderecoExecucao,
      tipo: 'servico',
      data_emissao: input.dataEmissao,
      status: 'Rascunho',
      valor: cheio,
      valor_produtos: 0,
      valor_servicos: cheio,
      valor_desconto: input.descServAplic > 0 ? round2(input.descServAplic) : 0,
      status_servico: 'Pendente',
      custo_total: 0,
      margem: 100,
      provedor: 'manual',
      link_proposta: input.linkProposta,
      link_orcamento: input.linkOrcamento,
      fatura_pai: input.faturaPai,
      nota_divisao: 'desdobrada_servico',
      tipo_documento_financeiro: 'fatura_mae',
      financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
      observacoes:
        'Faturamento da Proposta ' +
        input.propostaNumero +
        ' — bloco de SERVIÇOS (NFS-e) de R$ ' +
        Number(cheio).toFixed(2) +
        ', desdobramento da fatura-mãe ' +
        input.numeroMae +
        ' (padrão CON-023).',
      historico_status: [
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Rascunho',
          motivo:
            'Fatura-filha NFS-e de serviços gerada a partir da Proposta ' +
            input.propostaNumero +
            ' (desdobramento padrão CON-023 da fatura-mãe ' +
            input.numeroMae +
            ')',
        },
      ],
    }
  }

  // === GUARDA FISCAL DE FATURAS (E0008, v0.0.1168) — ponto ÚNICO de normalização ===
  // Regra estrutural permanente: NENHUM caminho grava fatura sem os campos fiscais
  // do(s) bloco(s). Em vez de consertar caminho por caminho (padrão que o usuário
  // proíbe), a normalização vive AQUI e roda na gravação (guard_invoice_fiscal.js)
  // e no backfill (mesmo critério). Nunca apaga, nunca sobrescreve valor existente,
  // nunca toca em fatura já autorizada (tem número de nota). Itens de serviço NUNCA
  // recebem NCM/CFOP (regra do frontend), produtos NUNCA recebem campos municipais.
  // Retorna { alterados: [campos], itensAlterados: n } — gravação efetiva é do chamador.
  function completarFiscalFatura(app, fatura) {
    const alterados = []
    let itensAlterados = 0
    if (!app || !fatura) return { alterados: alterados, itensAlterados: 0 }

    const numeroNfse = String(fatura.get('numero_nfse') || '').trim()
    const numeroNfe = String(fatura.get('numero_nfe_oficial') || '').trim()
    if (numeroNfse || numeroNfe) {
      return { alterados: alterados, itensAlterados: 0 } // já autorizada — intocável
    }

    let itens = []
    try {
      itens = app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 500, 0, {
        id: fatura.id,
      })
    } catch (_) {
      itens = []
    }

    let srvSub = 0
    let prodSub = 0
    let firstServItem = null
    for (let k = 0; k < itens.length; k++) {
      const item = itens[k]
      const sub = Number(item.get('subtotal')) || 0
      const lc = String(item.get('lc116') || '').trim()
      const cm = String(item.get('codigo_municipal') || '').trim()
      const cnae = String(item.get('cnae') || '').trim()
      const ce = String(item.get('codigo_emissao') || '').trim()
      const ncm = String(item.get('ncm') || '').trim()
      const ehServicoItem = Boolean(lc || cm || cnae || ce)

      if (ehServicoItem) {
        srvSub += sub
        if (!firstServItem) firstServItem = item
        continue // item já classificado como serviço — intocável
      }
      if (ncm) {
        prodSub += sub
        continue // item de produto já classificado — intocável
      }

      // Item sem classificação: deriva do cadastro do produto vinculado.
      const produtoId = String(item.get('produto') || '').trim()
      if (!produtoId) continue
      let produto = null
      try {
        produto = app.findRecordById('products', produtoId)
      } catch (_) {
        continue
      }
      if (!produto) continue

      const prodLc = String(produto.get('lc116') || '').trim()
      const prodCm =
        String(produto.get('codigo_municipal') || '').trim() ||
        String(produto.get('codigo_servico_municipal') || '').trim()
      const prodCnae = String(produto.get('cnae') || '').trim()
      const prodTipo = String(produto.get('tipo') || '')
        .toLowerCase()
        .trim()
      const ehServicoProduto =
        prodTipo === 'serviço' || prodTipo === 'servico' || Boolean(prodLc || prodCm || prodCnae)

      // GUARDA nao_faturavel (SVC-0410, v0.0.1206): produto marcado como
      // nao_faturavel NUNCA entra na montagem de documento fiscal.
      if (produto.getBool && produto.getBool('nao_faturavel') === true) {
        console.warn(
          '[GUARDA nao_faturavel][ASSEMBLY] item pulado: ' +
            (String(item.get('nome_item') || '').trim() ||
              String(produto.get('nome') || produtoId)),
        )
        continue
      }

      if (ehServicoProduto) {
        item.set('lc116', prodLc)
        item.set('codigo_municipal', prodCm)
        item.set('cnae', prodCnae)
        if (!item.get('codigo_emissao') && prodLc) item.set('codigo_emissao', prodLc)
        app.save(item)
        itensAlterados++
        srvSub += sub
        if (!firstServItem) firstServItem = item
      } else {
        prodSub += sub
      }
    }

    const temServ = srvSub > 0 || String(fatura.get('tipo') || '') === 'servico'
    const temProd = prodSub > 0 || String(fatura.get('tipo') || '') === 'produto'

    const statusServ = String(fatura.get('status_servico') || '').trim()
    if (temServ && !statusServ) {
      fatura.set('status_servico', 'Pendente') // select que ACEITA 'Pendente'
      alterados.push('status_servico=Pendente')
    }
    const statusProd = String(fatura.get('status_produto') || '').trim()
    if (temProd && !statusProd) {
      fatura.set('status_produto', 'Pendente')
      alterados.push('status_produto=Pendente')
    }

    // Valores por bloco: só quando o campo está 0 e o bloco existe — nunca
    // sobrescreve (faturas de proposta já nascem com os valores certos).
    if (temServ && (Number(fatura.get('valor_servicos')) || 0) === 0 && round2(srvSub) > 0) {
      fatura.set('valor_servicos', round2(srvSub))
      alterados.push('valor_servicos=' + round2(srvSub))
    }
    if (temProd && (Number(fatura.get('valor_produtos')) || 0) === 0 && round2(prodSub) > 0) {
      fatura.set('valor_produtos', round2(prodSub))
      alterados.push('valor_produtos=' + round2(prodSub))
    }

    // Cabeçalho fiscal complementar (estrutura TODA): item_lista_servico e
    // codigo_indicador_operacao — copiados do PRIMEIRO item de serviço (que já
    // carrega o cadastro do produto). Nunca inventa: só grava se a fonte existe.
    if (temServ && firstServItem) {
      const itCm = String(firstServItem.get('codigo_municipal') || '').trim()
      const itC6 = String(firstServItem.get('lc116_codigo6') || '').trim()
      if (String(fatura.get('item_lista_servico') || '').trim() === '' && itCm) {
        fatura.set('item_lista_servico', itCm)
        alterados.push('item_lista_servico=' + itCm)
      }
      if (String(fatura.get('codigo_indicador_operacao') || '').trim() === '' && itC6) {
        fatura.set('codigo_indicador_operacao', itC6)
        alterados.push('codigo_indicador_operacao=' + itC6)
      }
    }

    return { alterados: alterados, itensAlterados: itensAlterados }
  }

  const lib = {
    calcClassificacao: calcClassificacao,
    calcDescBlocoProposta: calcDescBlocoProposta,
    calcDescontoCabecalho: calcDescontoCabecalho,
    calcularBlocosProposta: calcularBlocosProposta,
    buildFilhaServicoNfse: buildFilhaServicoNfse,
    completarFiscalFatura: completarFiscalFatura,
  }

  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__libInvoiceDocumentAssembly = lib
    }
  } catch (_) {}
  module.exports = lib
  console.log('[LIB_CARREGADA] lib_invoice_document_assembly.js | via require')
})()
