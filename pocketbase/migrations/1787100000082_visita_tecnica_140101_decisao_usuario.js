/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// 1787100000082_visita_tecnica_140101_decisao_usuario.js — v0.0.1195
// DECISÃO DO USUÁRIO (26/12, definitiva): "Volte ao 14.01.01 e não
// pergunte de novo se quero trocar." O serviço "Visita Técnica" usa o
// código OFICIAL de tributação nacional 14.01.01 (tabela NFS-e Nacional,
// manutenção LC 116 14.01). As rejeições [E0312] do 14.02.01 ocorreram
// ANTES de o sistema perguntar ao usuário — falha do sistema, registrada.
//
// O QUE FAZ (idempotente, seleção por condição, no-op em base vazia):
//   1) products id 31agapf2i3re62f ("Visita Técnica", SVC-0421):
//      lc116_codigo6 "14.02.01" -> "14.01.01". lc116 ("14.01"),
//      codigo_emissao ("14.01"), codigo_municipal ("07498") e cnae
//      ("43.21-5-00") NÃO são tocados.
//   2) invoice_items da fatura REC-171 (id um7q96mrgrb9tb0,
//      numero_provedor REC171_SRV_my4pmaa4, RPS 96): lc116_codigo6 ->
//      "14.01.01". Também cobre por produto=31agapf2i3re62f com valor
//      ainda "14.02.01" (idempotente: reexecução é no-op).
//   3) quote_items órfãos no mesmo caso (mesma mecânica da v0.0.1189),
//      para que uma futura fatura gerada do orçamento não renasça com
//      14.02.01.
//
// NÃO FAZ: nenhuma emissão, nenhuma consulta ao provedor, nenhuma
// alteração em fiscal_settings, invoices ou lógica fiscal (dhEmi,
// numeração, guardas). A reemissão da REC-171 continua sendo decisão
// MANUAL do usuário (regra permanente v0.0.1194).
//
// A migration 1787100000080 (v0.0.1179, TRAVADA) fica intocada — ela
// escolheu 14.02.01 por decisão da época; esta registra a decisão nova.
// A v0.0.1189 (1787100000081) é genérica (copia lc116_codigo6 do produto
// para itens órfãos) e continua correta com o novo valor — nada a mudar.
// =====================================================================

migrate(
  (app) => {
    var NOVO_CODIGO = '14.01.01'
    var PRODUTO_ID = '31agapf2i3re62f'
    var FATURA_ID = 'um7q96mrgrb9tb0'
    var atualizados = 0

    // ---------------------------------------------------------------
    // 1) PRODUTO "Visita Técnica" (31agapf2i3re62f)
    // ---------------------------------------------------------------
    var produto = null
    try {
      produto = app.findRecordById('products', PRODUTO_ID)
    } catch (errProd) {
      console.log(
        '[TRIBNAC_140101] produto ' + PRODUTO_ID + ' não encontrado (no-op): ' + String(errProd),
      )
    }
    if (produto) {
      var codProd = String(produto.getString('lc116_codigo6') || '').trim()
      if (codProd === NOVO_CODIGO) {
        console.log(
          '[TRIBNAC_140101] produto "' +
            String(produto.getString('nome') || '') +
            '" (SVC-0421) JÁ tem lc116_codigo6="' +
            NOVO_CODIGO +
            '" — nada a fazer (idempotente).',
        )
      } else if (codProd === '14.02.01' || codProd === '') {
        produto.set('lc116_codigo6', NOVO_CODIGO)
        app.save(produto)
        atualizados++
        console.log(
          '[TRIBNAC_140101] produto "' +
            String(produto.getString('nome') || '') +
            '" (id=' +
            PRODUTO_ID +
            ') lc116_codigo6: "' +
            codProd +
            '" -> "' +
            NOVO_CODIGO +
            '" (decisão do usuário 26/12, definitiva — não perguntar de novo). lc116/codigo_emissao/codigo_municipal/cnae intocados.',
        )
      } else {
        console.warn(
          '[TRIBNAC_140101] produto "' +
            String(produto.getString('nome') || '') +
            '" tem lc116_codigo6="' +
            codProd +
            '" (inesperado) — NÃO sobrescrito; conferir manualmente.',
        )
      }
    }

    // ---------------------------------------------------------------
    // 2) ITEM da fatura REC-171 + itens órfãos do mesmo produto
    // ---------------------------------------------------------------
    var itens = []
    try {
      var brutos = app.findRecordsByFilter(
        'invoice_items',
        "lc116_codigo6 = '14.02.01' && (fatura = '" +
          FATURA_ID +
          "' || produto = '" +
          PRODUTO_ID +
          "')",
        '',
        0,
        0,
      )
      if (Array.isArray(brutos)) itens = brutos
      else if (brutos && typeof brutos.length === 'number')
        itens = Array.prototype.slice.call(brutos)
    } catch (errBusca) {
      console.log(
        '[TRIBNAC_140101] consulta invoice_items sem resultados (base vazia ou coleção inexistente): ' +
          String(errBusca && errBusca.message ? errBusca.message : errBusca),
      )
      itens = []
    }

    for (var i = 0; i < itens.length; i++) {
      var it = itens[i]
      it.set('lc116_codigo6', NOVO_CODIGO)
      app.save(it)
      atualizados++
      console.log(
        '[TRIBNAC_140101] invoice_item ' +
          it.id +
          ' (fatura ' +
          String(it.getString('fatura') || '') +
          ') lc116_codigo6 -> "' +
          NOVO_CODIGO +
          '"',
      )
    }

    // ---------------------------------------------------------------
    // 3) quote_items órfãos no mesmo caso (mesma mecânica v0.0.1189)
    // ---------------------------------------------------------------
    var qItens = []
    try {
      var qBrutos = app.findRecordsByFilter(
        'quote_items',
        "lc116_codigo6 = '14.02.01' && produto = '" + PRODUTO_ID + "'",
        '',
        0,
        0,
      )
      if (Array.isArray(qBrutos)) qItens = qBrutos
      else if (qBrutos && typeof qBrutos.length === 'number')
        qItens = Array.prototype.slice.call(qBrutos)
    } catch (errQ) {
      qItens = []
    }
    for (var q = 0; q < qItens.length; q++) {
      var qi = qItens[q]
      qi.set('lc116_codigo6', NOVO_CODIGO)
      app.save(qi)
      atualizados++
      console.log(
        '[TRIBNAC_140101] quote_item ' +
          qi.id +
          ' lc116_codigo6 -> "' +
          NOVO_CODIGO +
          '" (órfão do produto 31agapf2i3re62f)',
      )
    }

    console.log(
      '[TRIBNAC_140101] RESULTADO: ' +
        atualizados +
        ' registro(s) atualizado(s). Idempotente — reexecução é no-op. Nenhuma emissão, nenhum contador tocado.',
    )
  },
  (app) => {
    console.log(
      '[TRIBNAC_140101] rollback — nada estrutural a desfazer (decisão fiscal permanente do usuário).',
    )
  },
)
