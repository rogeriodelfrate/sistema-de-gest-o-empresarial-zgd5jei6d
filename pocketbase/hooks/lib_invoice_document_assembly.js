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

  const lib = {
    calcClassificacao: calcClassificacao,
    calcDescBlocoProposta: calcDescBlocoProposta,
    calcDescontoCabecalho: calcDescontoCabecalho,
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
