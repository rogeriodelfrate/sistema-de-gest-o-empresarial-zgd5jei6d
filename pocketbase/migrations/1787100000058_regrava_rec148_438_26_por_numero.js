/// <reference path="../pb_data/types.d.ts" />
/**
 * Migration 1787100000058 — REGRAVAÇÃO EFETIVA DA REC-148 (proposta 438/26, só de serviços)
 *
 * A migration 057 rodou como no-op: filtrava faturas por link_proposta, que
 * justamente está VAZIO nesta fatura (é a causa do bug do botão "Gerar Fatura").
 * Esta busca a fatura por numero = 'REC-148' (id 0mchkp200jwvgee).
 *
 * Formato provado (v0.0.1076-1081, padrão REC-0147 da 436/26):
 * - itens com valor CHEIO + valor_desconto por item (distribuição proporcional
 *   ao subtotal cheio, último item absorve o resíduo de arredondamento);
 * - fatura com valor/valor_servicos LÍQUIDOS (44786.76) e valor_produtos = 0;
 * - lado fiscal NFS-e: tipo='servico', status_servico='Pendente',
 *   nota_divisao='desdobrada_servico', tipo_documento_financeiro='fatura_mae';
 * - link_proposta preenchido com y46kvz9tf3plmq9 (o que faz o botão "Gerar
 *   Fatura" da proposta encontrar esta fatura em vez de criar duplicata).
 *
 * IDEMPOTENTE, com logs de início/fim/aborto. NÃO seta desconto_itens (campo
 * NÃO existe na collection invoices — set em campo inexistente no JSVM é
 * descartado em silêncio). Nunca toca na 436/26/REC-0147 nem em outras faturas.
 */
migrate(
  (app) => {
    console.log('[migra 058 REC-148] INÍCIO — regravação efetiva da REC da proposta 438/26')

    var PROP_ID = 'y46kvz9tf3plmq9'
    var DESC_FALLBACK = 9785.04 // medido na proposta: desconto_servicos 'valor'

    // Proposta (por id; fallback pelo numero)
    var prop = null
    try {
      prop = app.findRecordById('proposals', PROP_ID)
    } catch (_) {
      prop = null
    }
    if (!prop) {
      var propList = app.findRecordsByFilter('proposals', "numero = '438/26'", '-created', 1, 0)
      if (propList.length > 0) prop = propList[0]
    }
    if (!prop) {
      console.log('[migra 058 REC-148] ABORTO: proposta 438/26 não encontrada')
      return
    }
    var propLink = prop.get('id')
    var descSrvValor = Number(prop.get('desconto_servicos_valor')) || 0
    var descSrvTipo = String(prop.get('desconto_servicos_tipo') || 'percentual')

    // Fatura alvo (por numero — link_proposta está vazio, não dá para usar)
    var faturas = app.findRecordsByFilter('invoices', "numero = 'REC-148'", '-created', 5, 0)
    if (faturas.length === 0) {
      console.log('[migra 058 REC-148] ABORTO: fatura REC-148 não encontrada')
      return
    }
    var inv = faturas[0]
    var invId = inv.get('id')

    // Itens da fatura: cheio (subtotal de tabela) — nada é assado no item
    var itens = app.findRecordsByFilter('invoice_items', "fatura = '" + invId + "'", '', 500, 0)
    var cheioItens = 0
    var somaDescAtual = 0
    for (var i = 0; i < itens.length; i++) {
      cheioItens += Number(itens[i].get('subtotal')) || 0
      somaDescAtual += Number(itens[i].get('valor_desconto')) || 0
    }
    cheioItens = Math.round(cheioItens * 100) / 100
    somaDescAtual = Math.round(somaDescAtual * 100) / 100

    // Desconto do bloco: proposta só de serviços → desconto_servicos
    var calcDesc = function (cheio, valor, tipo) {
      if (!(cheio > 0)) return 0
      var v = Number(valor) || 0
      var d = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
      return Math.round(Math.min(Math.max(d, 0), cheio) * 100) / 100
    }
    var descBloco = calcDesc(cheioItens, descSrvValor, descSrvTipo)
    if (!(descBloco > 0)) descBloco = DESC_FALLBACK
    var liquido = Math.round((cheioItens - descBloco) * 100) / 100

    console.log(
      '[migra 058 REC-148] fatura id=' +
        invId +
        ' cheio_itens=' +
        cheioItens.toFixed(2) +
        ' desconto=' +
        descBloco.toFixed(2) +
        ' liquido=' +
        liquido.toFixed(2) +
        ' soma_desc_itens_atual=' +
        somaDescAtual.toFixed(2),
    )
    if (liquido <= 0 || cheioItens <= 0) {
      console.log('[migra 058 REC-148] ABORTO: cheio/desconto inconsistentes')
      return
    }

    var valorAtual = Math.round((Number(inv.get('valor')) || 0) * 100) / 100
    var ladoOk =
      inv.get('tipo') === 'servico' &&
      String(inv.get('nota_divisao') || '') === 'desdobrada_servico' &&
      String(inv.get('status_servico') || '') === 'Pendente' &&
      String(inv.get('tipo_documento_financeiro') || '') === 'fatura_mae'
    var jaOk =
      inv.get('link_proposta') === propLink &&
      valorAtual === liquido &&
      ladoOk &&
      somaDescAtual === Math.round(descBloco * 100) / 100
    if (jaOk) {
      console.log('[migra 058 REC-148] fatura já consistente — nada a alterar')
      return
    }

    // 1) Itens: valor_desconto proporcional ao subtotal cheio, último absorve resíduo
    if (somaDescAtual !== Math.round(descBloco * 100) / 100) {
      var acum = 0
      for (var j = 0; j < itens.length; j++) {
        var it = itens[j]
        var sub = Number(it.get('subtotal')) || 0
        var vd
        if (j === itens.length - 1) {
          vd = Math.round((descBloco - acum) * 100) / 100
        } else {
          vd = cheioItens > 0 ? Math.round(descBloco * (sub / cheioItens) * 100) / 100 : 0
          acum = Math.round((acum + vd) * 100) / 100
        }
        var atual = Number(it.get('valor_desconto')) || 0
        if (Math.round(atual * 100) / 100 !== Math.round(vd * 100) / 100) {
          it.set('valor_desconto', vd)
          app.save(it)
        }
      }
      console.log(
        '[migra 058 REC-148] itens regravados com valor_desconto (soma=' +
          descBloco.toFixed(2) +
          ')',
      )
    }

    // 2) Fatura: totais líquidos + lado fiscal NFS-e + link_proposta
    inv.set('link_proposta', propLink)
    inv.set('valor', liquido)
    inv.set('tipo', 'servico')
    inv.set('valor_servicos', liquido)
    inv.set('valor_produtos', 0)
    inv.set('status_servico', 'Pendente')
    inv.set('nota_divisao', 'desdobrada_servico')
    inv.set('tipo_documento_financeiro', 'fatura_mae')
    if (!String(inv.get('provedor') || '')) inv.set('provedor', 'manual')
    app.save(inv)

    console.log(
      '[migra 058 REC-148] FIM — REC-148 regravada: valor=' +
        liquido.toFixed(2) +
        ' desconto_itens_distribuido=' +
        descBloco.toFixed(2) +
        ' tipo=servico nota_divisao=desdobrada_servico status_servico=Pendente link_proposta=' +
        propLink,
    )
  },
  (app) => {
    // Revert: no-op (correção de dados pontual, não de estrutura)
  },
)
