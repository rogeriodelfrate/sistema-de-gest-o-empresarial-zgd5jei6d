/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// 1787100000081_backfill_invoice_items_tribnac_produtos.js — v0.0.1189
// E0312 / REC-171 — PARTE 2 do backfill (v0.0.1179 cobriu products):
// snapshot fiscal do item deve copiar o código OFICIAL de tributação
// nacional (lc116_codigo6, 6 dígitos da tabela NFS-e Nacional) do
// CADASTRO do produto em TODOS os caminhos de criação de invoice_items
// (OS, proposta/aceite, manual, cron, substitutiva, devolução, pública).
//
// BACKFILL IDEMPOTENTE (seleção por condição, no-op em banco vazio):
//   - para cada invoice_items com produto != "" e lc116_codigo6 VAZIO:
//     copia lc116_codigo6 do produto (se o produto tiver);
//     preenche lc116, cnae, codigo_municipal e codigo_emissao
//     SOMENTE se também estiverem vazios no item.
//   - nunca sobrescreve valor já existente no item; nunca toca preço,
//     desconto, quantidade ou qualquer outra lógica fiscal.
// =====================================================================

migrate(
  (app) => {
    var itens = []
    try {
      // Itens vinculados a produto com snapshot do código oficial vazio.
      var brutos = app.findRecordsByFilter(
        'invoice_items',
        "produto != '' && lc116_codigo6 = ''",
        '',
        0,
        0,
      )
      if (Array.isArray(brutos)) itens = brutos
      else if (brutos && typeof brutos.length === 'number')
        itens = Array.prototype.slice.call(brutos)
    } catch (errBusca) {
      console.log(
        '[BACKFILL_TRIBNAC] consulta sem resultados (base vazia ou coleção inexistente): ' +
          String(errBusca && errBusca.message ? errBusca.message : errBusca),
      )
      itens = []
    }

    if (itens.length === 0) {
      console.log(
        '[BACKFILL_TRIBNAC] nenhum invoice_items a preencher (no-op em base vazia / já migrado).',
      )
      return
    }

    var cacheProdutos = {}
    var atualizados = 0
    var semCodigoNoProduto = 0

    for (var i = 0; i < itens.length; i++) {
      var it = itens[i]
      var prodId = String(it.getString('produto') || '').trim()
      if (!prodId) continue

      var prod = null
      try {
        if (cacheProdutos[prodId]) {
          prod = cacheProdutos[prodId]
        } else {
          prod = app.findRecordById('products', prodId)
          cacheProdutos[prodId] = prod
        }
      } catch (errProd) {
        prod = null
      }
      if (!prod) continue

      var cod6 = String(prod.getString('lc116_codigo6') || '').trim()
      var lc116 = String(prod.getString('lc116') || '').trim()
      var cnae = String(prod.getString('cnae') || '').trim()
      var codMun = String(prod.getString('codigo_municipal') || '').trim()
      var codEmi = String(prod.getString('codigo_emissao') || '').trim()

      if (!cod6 && !lc116 && !cnae && !codMun && !codEmi) {
        semCodigoNoProduto++
        continue
      }

      var mudou = false
      if (!String(it.getString('lc116_codigo6') || '').trim() && cod6) {
        it.set('lc116_codigo6', cod6)
        mudou = true
      }
      if (!String(it.getString('lc116') || '').trim() && lc116) {
        it.set('lc116', lc116)
        mudou = true
      }
      if (!String(it.getString('cnae') || '').trim() && cnae) {
        it.set('cnae', cnae)
        mudou = true
      }
      if (!String(it.getString('codigo_municipal') || '').trim() && codMun) {
        it.set('codigo_municipal', codMun)
        mudou = true
      }
      if (!String(it.getString('codigo_emissao') || '').trim() && codEmi) {
        it.set('codigo_emissao', codEmi)
        mudou = true
      }

      if (mudou) {
        app.save(it)
        atualizados++
        if (atualizados <= 20) {
          console.log(
            '[BACKFILL_TRIBNAC] item ' +
              it.id +
              ' (fatura ' +
              String(it.getString('fatura') || '') +
              ') recebeu snapshot do produto ' +
              prodId +
              ' (lc116_codigo6="' +
              cod6 +
              '")',
          )
        }
      }
    }

    console.log(
      '[BACKFILL_TRIBNAC] RESULTADO: ' +
        atualizados +
        ' item(ns) atualizado(s), ' +
        semCodigoNoProduto +
        ' sem código algum no produto (nada gravado). Idempotente — reexecução é no-op.',
    )
  },
  (app) => {
    console.log(
      '[BACKFILL_TRIBNAC] rollback — nada estrutural a desfazer (snapshot copiado de decisão fiscal permanente).',
    )
  },
)
