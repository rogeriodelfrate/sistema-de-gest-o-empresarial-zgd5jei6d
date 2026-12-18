/// <reference path="../pb_data/types.d.ts" />
/**
 * Migration 1787100000057 — REGRAVAÇÃO DA REC DA PROPOSTA 438/26 (só de serviços)
 *
 * Sintoma: o botão "Gerar Fatura" gerou a REC com valor INTEIRO (sem desconto)
 * e SEM o lado fiscal (sem status_servico, sem valor_servicos, nota_divisao errada).
 *
 * Correção (mesmo formato do gerador por aceite v0.0.1080/1081):
 * - invoice_items ficam com valor CHEIO (subtotal de tabela) e valor_desconto = 0;
 * - o desconto do bloco vai em `desconto_itens` DA FATURA;
 * - valor/valor_servicos ficam LÍQUIDOS;
 * - lado fiscal: tipo = 'servico', status_servico = 'Pendente',
 *   nota_divisao = 'desdobrada_servico'.
 *
 * IDEMPOTENTE: se a fatura já está com desconto_itens e valor líquidos corretos,
 * não altera nada (só loga). Nunca toca na proposta 436/26 nem em outras.
 */
migrate(
  (app) => {
    console.log('[migra 438/26] INÍCIO — regravação da REC da proposta 438/26')

    const propRecords = app.findRecordsByFilter('proposals', "numero = '438/26'", '-created', 10, 0)
    if (propRecords.length === 0) {
      console.log('[migra 438/26] ABORTO: proposta 438/26 não encontrada — nada a fazer')
      return
    }
    let prop = null
    for (const p of propRecords) {
      const st = String(p.get('status') || '').toLowerCase()
      if (st.indexOf('descart') === -1) {
        prop = p
        break
      }
    }
    if (!prop) prop = propRecords[0]
    const propId = prop.get('id')
    const propValorLiquido = Number(prop.get('valor')) || 0
    const descSrvValor = Number(prop.get('desconto_servicos_valor')) || 0
    const descSrvTipo = String(prop.get('desconto_servicos_tipo') || 'percentual')
    console.log(
      '[migra 438/26] proposta id=' +
        propId +
        ' valor_liquido=' +
        propValorLiquido.toFixed(2) +
        ' desconto_servicos(' +
        descSrvTipo +
        ')=' +
        descSrvValor,
    )

    // CHEIO do bloco de serviços a partir dos quote_items do orçamento de origem
    const orcamentoId = prop.get('orcamento_origem') || ''
    let cheioServicos = 0
    let cheioProdutos = 0
    if (orcamentoId) {
      const qItems = app.findRecordsByFilter(
        'quote_items',
        "orcamento = '" + orcamentoId + "'",
        '',
        500,
        0,
      )
      for (const qi of qItems) {
        const sub =
          Number(qi.get('subtotal')) ||
          (Number(qi.get('quantidade')) || 1) * (Number(qi.get('preco_unitario')) || 0)
        if (String(qi.get('tipo_item') || 'produto') === 'servico') cheioServicos += sub
        else cheioProdutos += sub
      }
    }
    const freteVal = Number(prop.get('frete')) || 0
    if (freteVal > 0) cheioProdutos += freteVal
    // Fallback: proposta sem itens estruturados mas com valor — tudo é serviço
    if (cheioServicos === 0 && cheioProdutos === 0 && propValorLiquido > 0) {
      cheioServicos = 54571.8 // cheio declarado pelo usuário para a 438/26
    }
    const descontoEsperado =
      Math.round((cheioServicos + cheioProdutos - propValorLiquido) * 100) / 100
    console.log(
      '[migra 438/26] cheio_servicos=' +
        cheioServicos.toFixed(2) +
        ' cheio_produtos=' +
        cheioProdutos.toFixed(2) +
        ' desconto_esperado=' +
        descontoEsperado.toFixed(2),
    )

    const calcDescBloco = (cheio, valor, tipo) => {
      if (!(cheio > 0)) return 0
      const v = Number(valor) || 0
      const desc = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
      return Math.round(Math.min(Math.max(desc, 0), cheio) * 100) / 100
    }

    const faturas = app.findRecordsByFilter(
      'invoices',
      "link_proposta = '" + propId + "'",
      '-created',
      20,
      0,
    )
    console.log('[migra 438/26] faturas vinculadas: ' + faturas.length)

    for (const inv of faturas) {
      const invId = inv.get('id')
      const invTipo = String(inv.get('tipo') || '')
      const divisao = String(inv.get('nota_divisao') || '')
      const blocoServico = divisao.indexOf('servico') !== -1 || invTipo === 'servico'

      // Itens da fatura: garantem valor CHEIO + valor_desconto = 0
      const itens = app.findRecordsByFilter('invoice_items', "fatura = '" + invId + "'", '', 500, 0)
      let cheioItens = 0
      for (const it of itens) {
        const sub = Number(it.get('subtotal')) || 0
        cheioItens += sub
        const descItem = Number(it.get('valor_desconto'))
        if (Number.isNaN(descItem) || descItem !== 0) {
          it.set('valor_desconto', 0)
          app.save(it)
        }
      }

      // Desconto do bloco correspondente (serviço puro → desconto de serviços)
      const descBloco = blocoServico
        ? calcDescBloco(cheioServicos, descSrvValor, descSrvTipo) || descontoEsperado
        : calcDescBloco(
            Math.max(0, cheioProdutos - freteVal),
            Number(prop.get('desconto_materiais_valor')) || 0,
            prop.get('desconto_materiais_tipo'),
          )
      const liquido =
        Math.round(
          (cheioItens > 0 ? cheioItens : cheioServicos + cheioProdutos - descBloco) * 100,
        ) / 100

      const descAtual = Number(inv.get('desconto_itens')) || 0
      const valorAtual = Number(inv.get('valor')) || 0
      const jaOk =
        Math.round(descAtual * 100) / 100 === Math.round(descBloco * 100) / 100 &&
        Math.round(valorAtual * 100) / 100 === Math.round(liquido * 100) / 100

      if (jaOk) {
        console.log(
          '[migra 438/26] fatura ' + inv.get('numero') + ' já consistente — nada a alterar',
        )
        continue
      }

      inv.set('desconto_itens', descBloco)
      inv.set('valor', liquido)
      if (blocoServico) {
        inv.set('tipo', 'servico')
        inv.set('valor_servicos', liquido)
        inv.set('valor_produtos', 0)
        inv.set('status_servico', 'Pendente')
        if (divisao !== 'desdobrada_servico' && divisao !== 'mae') {
          inv.set('nota_divisao', 'desdobrada_servico')
        }
      } else {
        inv.set('valor_produtos', liquido)
        inv.set('valor_servicos', 0)
        inv.set('status_produto', 'Pendente')
      }
      inv.set('provedor', inv.get('provedor') || 'manual')
      app.save(inv)
      console.log(
        '[migra 438/26] fatura ' +
          inv.get('numero') +
          ' regravada: cheio=' +
          (cheioItens > 0 ? cheioItens : cheioServicos + cheioProdutos).toFixed(2) +
          ' desconto_itens=' +
          descBloco.toFixed(2) +
          ' valor_liquido=' +
          liquido.toFixed(2) +
          ' tipo=' +
          inv.get('tipo') +
          ' status_servico=' +
          (inv.get('status_servico') || ''),
      )
    }

    console.log('[migra 438/26] FIM')
  },
  (app) => {
    // Revert: no-op (correção de dados pontual, não de estrutura)
  },
)
