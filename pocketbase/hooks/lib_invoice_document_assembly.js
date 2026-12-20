/**
 * ESPELHO JS de src/services/invoiceDocumentAssembly.ts — FONTE ÚNICA da montagem
 * do documento fiscal/financeiro (v0.0.1103).
 *
 * Consumido pelo cron de contratos (cron_invoices.js) na JSVM (Goja), que não
 * carrega TypeScript: mesmo padrão do aceite (route_public_proposals.js, v0.0.1102)
 * e de lib_emissao_contratos_rec.js (require(__hooks + '/...') provado v0.0.942,
 * com fallback globalThis). QUALQUER mudança de regra começa no .ts e é espelhada
 * AQUI — nunca divergir (regra permanente: tratativas financeiras na estrutura TODA).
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

  // === Espelho de distribuirDescontoPorBloco ===
  // Último item do bloco absorve o resíduo; desconto nunca negativo nem > subtotal.
  function distribuirDescontoPorBloco(
    itens,
    classificar,
    descServicos,
    cheioServicos,
    descMateriais,
    cheioProdutos,
  ) {
    const aplicarBloco = function (lista, descBloco, cheioBloco) {
      if (!(descBloco > 0) || !(cheioBloco > 0)) return lista
      let restante = round2(descBloco)
      return lista.map(function (it, idx) {
        const sub = classificar(it).subtotal
        let d = round2((sub / cheioBloco) * descBloco)
        if (idx === lista.length - 1) d = round2(restante)
        d = Math.max(0, Math.min(d, sub))
        restante = round2(restante - d)
        const copia = Object.assign({}, it)
        copia.valor_desconto = d
        return copia
      })
    }
    const classificados = (itens || []).map(function (it, i) {
      return { it: it, i: i, lado: classificar(it).lado }
    })
    const paresSrv = classificados.filter(function (x) {
      return x.lado === 'servico'
    })
    const paresProd = classificados.filter(function (x) {
      return x.lado === 'produto'
    })
    const srvComDesc = aplicarBloco(
      paresSrv.map(function (x) {
        return x.it
      }),
      descServicos,
      cheioServicos,
    )
    const prodComDesc = aplicarBloco(
      paresProd.map(function (x) {
        return x.it
      }),
      descMateriais,
      cheioProdutos,
    )
    const resultado = (itens || []).slice()
    paresSrv.forEach(function (x, k) {
      resultado[x.i] = srvComDesc[k]
    })
    paresProd.forEach(function (x, k) {
      resultado[x.i] = prodComDesc[k]
    })
    return resultado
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
    return {
      numero: input.numeroMae + '-SRV',
      cliente: input.cliente,
      endereco_execucao: input.enderecoExecucao,
      tipo: 'servico',
      data_emissao: input.dataEmissao,
      status: 'Rascunho',
      valor: input.liqServ,
      valor_produtos: 0,
      valor_servicos: input.liqServ,
      desconto_itens: input.descServAplic > 0 ? input.descServAplic : 0,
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
        Number(input.liqServ).toFixed(2) +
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

  const lib = {
    calcClassificacao: calcClassificacao,
    calcDescBlocoProposta: calcDescBlocoProposta,
    distribuirDescontoPorBloco: distribuirDescontoPorBloco,
    calcularBlocosProposta: calcularBlocosProposta,
    buildFilhaServicoNfse: buildFilhaServicoNfse,
  }

  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__libInvoiceDocumentAssembly = lib
    }
  } catch (_) {}
  try {
    if (typeof module !== 'undefined' && module.exports) {
      module.exports = lib
    }
  } catch (_) {}
})()
