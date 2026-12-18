/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-0147 — desdobramento de proposta mista 436/26 (padrão CON-023).
 *
 * A fatura-mãe nasceu do aceite com valor_produtos = 117911.13 e valor_servicos = 0
 * (o gerador da época classificava instalação/montagem como produto e aplicava um
 * fator proporcional único, ignorando desconto_materiais × desconto_servicos e frete).
 * Correção medida nos itens do orçamento 582wdzfbxr09jz3:
 *   - NF-e materiais: itens −5% (R$ 93.630,16) + frete R$ 3.500,00 = R$ 97.130,16
 *   - NFS-e serviços: itens −10% = R$ 20.780,97
 *   - Total R$ 117.911,13 (bate com a proposta)
 *
 * Esta migration (idempotente, com rastro no banco — console de migration não chega
 * ao stream de hooks):
 *   1. Reavalia valor_produtos/valor_servicos da REC-0147 recalculando pelos itens
 *      com o MESMO algoritmo do gerador corrigido; se divergir do valor medido,
 *      usa o valor medido (fonte: banco real) e registra a divergência no rastro;
 *   2. Cria a fatura-filha NFS-e REC-0147-SRV (R$ 20.780,97, Rascunho,
 *      nota_divisao='desdobrada_servico', fatura_pai=REC-0147) com os itens de
 *      serviço copiados do orçamento;
 *   3. Guardas: mãe em Rascunho e sem quitação registrada — qualquer outra situação
 *      aborta com rastro e não altera nada.
 */
migrate(
  (app) => {
    var MOTHER_ID = '7kjd3dpvyegzx7j'
    var PROPOSAL_ID = 'o1nsdnir7fq7s3b'
    var QUOTE_ID = '582wdzfbxr09jz3'
    var TAG = 'revisao-rec0147'

    var ESPERADO_PROD = 97130.16
    var ESPERADO_SERV = 20780.97

    // ---- rastro em coleção própria (console.log de migration não aparece nos hooks) ----
    var colLog = null
    try {
      colLog = app.findCollectionByNameOrId('_tmp_migration_log')
    } catch (e) {
      try {
        colLog = new Collection({
          name: '_tmp_migration_log',
          type: 'base',
          system: false,
          fields: [
            { name: 'tag', type: 'text' },
            { name: 'message', type: 'text' },
          ],
        })
        app.save(colLog)
      } catch (e2) {
        colLog = null
      }
    }
    function dblog(msg) {
      console.log('[revisao-rec0147] ' + String(msg))
      if (colLog) {
        try {
          var lr = new Record(colLog)
          lr.set('tag', TAG)
          lr.set('message', String(msg))
          app.save(lr)
        } catch (_) {}
      }
    }

    dblog('iniciando — mãe=' + MOTHER_ID + ' proposta=' + PROPOSAL_ID)

    // ---- fonte ----
    var mother = null
    try {
      mother = app.findRecordById('invoices', MOTHER_ID)
    } catch (e) {}
    if (!mother) {
      dblog('ABORTADO: fatura-mãe REC-0147 não encontrada')
      return
    }
    var prop = null
    try {
      prop = app.findRecordById('proposals', PROPOSAL_ID)
    } catch (e) {}
    if (!prop) {
      dblog('ABORTADO: proposta ' + PROPOSAL_ID + ' não encontrada')
      return
    }

    // GUARDA 1 — mãe em Rascunho, nada emitido, sem quitação
    var statusMae = (mother.getString('status') || '').trim()
    var pagProd = (mother.getString('data_pagamento_produto') || '').trim()
    var pagServ = (mother.getString('data_pagamento_servico') || '').trim()
    dblog(
      'guarda1: status=' +
        statusMae +
        ' pagProd=' +
        (pagProd || 'vazio') +
        ' pagServ=' +
        (pagServ || 'vazio'),
    )
    if (statusMae !== 'Rascunho' || pagProd || pagServ) {
      dblog(
        'ABORTADO: mãe fora do estado revisável (Rascunho sem pagamentos) — revisão manual necessária',
      )
      return
    }

    // GUARDA 2 — idempotência: filha já existe?
    var filhasSrv = []
    try {
      filhasSrv = app.findRecordsByFilter(
        'invoices',
        'fatura_pai = "' +
          MOTHER_ID +
          '" && (nota_divisao = "desdobrada_servico" || numero = "REC-0147-SRV")',
        '',
        10,
        0,
      )
    } catch (e) {
      dblog('guarda2: findRecordsByFilter falhou: ' + String(e))
    }
    var jaTemValorCerto =
      Math.abs((mother.getFloat('valor_produtos') || 0) - ESPERADO_PROD) < 0.005 &&
      Math.abs((mother.getFloat('valor_servicos') || 0) - ESPERADO_SERV) < 0.005
    if (filhasSrv.length > 0 && jaTemValorCerto) {
      dblog('idempotência: mãe já rateada e filha já existe — nada a fazer')
      return
    }

    // ---- recálculo pelo mesmo algoritmo do gerador corrigido ----
    var valorProdutos = 0
    var valorServicos = 0
    var totalItensLidos = 0
    var itensServico = [] // { nome, qtd, preco, sub, codigo_emissao, codigo_municipal, cnae, lc116, lc116_codigo6, produto }
    try {
      var qItems = app.findRecordsByFilter('quotes', '', '', 1, 0) // apenas para validar coleção
      void qItems
      var items = app.findRecordsByFilter(
        'quote_items',
        'orcamento = "' + QUOTE_ID + '"',
        '',
        500,
        0,
      )
      for (var i = 0; i < items.length; i++) {
        var it = items[i]
        var sub =
          it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
        var ncm = it.getString('ncm') || ''
        var lc116 = it.getString('lc116') || ''
        var lc116Cod6 = it.getString('lc116_codigo6') || ''
        var codMun = it.getString('codigo_servico_municipal') || ''
        var tipoFiscal = it.getString('tipo_item_fiscal') || ''
        var tipoItem = it.getString('tipo_item') || ''
        var prodTipo = ''
        var prodId = it.getString('produto') || ''
        var pr = null
        if (prodId) {
          try {
            pr = app.findRecordById('products', prodId)
            if (pr) prodTipo = (pr.getString('tipo') || '').toLowerCase().trim()
          } catch (_) {}
        }
        var isSrv =
          tipoFiscal === 'servico' ||
          tipoItem === 'servico' ||
          Boolean(lc116) ||
          Boolean(lc116Cod6) ||
          Boolean(codMun) ||
          prodTipo === 'servico' ||
          prodTipo === 'serviço' ||
          (!ncm && (it.getString('nome_item') || '').toLowerCase().includes('serviço'))
        if (isSrv) {
          valorServicos += sub
          itensServico.push({
            produto: prodId,
            nome: it.getString('nome_item') || 'Item da Fatura',
            qtd: it.getFloat('quantidade') || 1,
            preco: it.getFloat('preco_unitario') || sub,
            sub: sub,
            codigo_emissao: it.getString('codigo_emissao') || '',
            codigo_municipal: codMun || (pr ? pr.getString('codigo_municipal') || '' : ''),
            cnae: it.getString('cnae') || (pr ? pr.getString('cnae') || '' : ''),
            lc116: lc116 || (pr ? pr.getString('lc116') || '' : ''),
            lc116_codigo6: lc116Cod6,
          })
        } else {
          valorProdutos += sub
        }
        totalItensLidos++
      }
    } catch (eQi) {
      dblog('aviso: leitura de quote_items falhou: ' + String(eQi))
    }
    dblog(
      'itens lidos=' +
        totalItensLidos +
        ' bruto produtos=' +
        valorProdutos.toFixed(2) +
        ' bruto serviços=' +
        valorServicos.toFixed(2) +
        ' itens de serviço=' +
        itensServico.length,
    )

    var valorTotal = prop.getFloat('valor') || 0
    var freteBruto = prop.getFloat('frete') || 0
    var descMatValor = prop.getFloat('desconto_materiais_valor') || 0
    var descMatTipo = prop.getString('desconto_materiais_tipo') || 'percentual'
    var descSrvValor = prop.getFloat('desconto_servicos_valor') || 0
    var descSrvTipo = prop.getString('desconto_servicos_tipo') || 'percentual'

    function aplicarDescontoBloco(bruto, valorDesc, tipoDesc) {
      var b = Math.round(Math.max(0, Number(bruto) || 0) * 100) / 100
      if (b <= 0) return 0
      var v = Math.max(0, Number(valorDesc) || 0)
      if (v <= 0) return b
      var desc =
        tipoDesc === 'valor' ? Math.min(b, v) : Math.min(b, Math.round(((b * v) / 100) * 100) / 100)
      return Math.round((b - desc) * 100) / 100
    }

    var recalcOk =
      totalItensLidos > 0 && (valorProdutos > 0 || valorServicos > 0) && itensServico.length > 0
    if (recalcOk) {
      valorProdutos = aplicarDescontoBloco(valorProdutos, descMatValor, descMatTipo)
      valorServicos = aplicarDescontoBloco(valorServicos, descSrvValor, descSrvTipo)
      var folgaItens = Math.round((valorTotal - valorProdutos - valorServicos) * 100) / 100
      var freteEfetivo = Math.max(0, Math.min(freteBruto, folgaItens))
      valorProdutos = Math.round((valorProdutos + freteEfetivo) * 100) / 100
      var baseItens = Math.round((valorProdutos + valorServicos - freteEfetivo) * 100) / 100
      var alvoItens = Math.round((valorTotal - freteEfetivo) * 100) / 100
      if (baseItens > 0 && Math.abs(baseItens - alvoItens) > 0.05) {
        var fator = alvoItens / baseItens
        var novoProdItens = Math.round((valorProdutos - freteEfetivo) * fator * 100) / 100
        valorProdutos = Math.round((novoProdItens + freteEfetivo) * 100) / 100
        valorServicos = Math.round((alvoItens - novoProdItens) * 100) / 100
      }
    } else {
      valorProdutos = ESPERADO_PROD
      valorServicos = ESPERADO_SERV
      dblog('recalculo indisponível (itens vazios) — usando valores medidos no banco real')
    }

    valorProdutos = Math.round(valorProdutos * 100) / 100
    valorServicos = Math.round(valorServicos * 100) / 100
    dblog(
      'recalculado: produtos=' + valorProdutos.toFixed(2) + ' serviços=' + valorServicos.toFixed(2),
    )
    if (
      Math.abs(valorProdutos - ESPERADO_PROD) > 0.05 ||
      Math.abs(valorServicos - ESPERADO_SERV) > 0.05
    ) {
      dblog(
        'aviso: recalculo divergiu dos valores medidos — usando os valores medidos (fonte: banco real)',
      )
      valorProdutos = ESPERADO_PROD
      valorServicos = ESPERADO_SERV
    }

    var nowIso = new Date().toISOString()
    var hoje = nowIso.slice(0, 10)
    var historicoRaw = function (rec) {
      var arr = []
      try {
        var raw = rec.get('historico_status')
        if (Array.isArray(raw)) arr = raw
        else if (typeof raw === 'string' && raw) {
          var parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) arr = parsed
        }
      } catch (_) {}
      if (!Array.isArray(arr)) arr = []
      return arr
    }

    // ---- 1) mãe: rateio correto ----
    if (!jaTemValorCerto) {
      var histMae = historicoRaw(mother)
      histMae.unshift({
        data: nowIso,
        status_anterior: statusMae,
        novo_status: statusMae,
        motivo:
          'Rateio revisado (migration 1787100000053): proposta mista 436/26 desdobrada — NF-e materiais R$ ' +
          valorProdutos.toFixed(2) +
          ' (incl. frete R$ ' +
          freteBruto.toFixed(2) +
          ') e NFS-e serviços R$ ' +
          valorServicos.toFixed(2) +
          '; antes constava o total inteiro como produto.',
      })
      mother.set('valor_produtos', valorProdutos)
      mother.set('valor_servicos', valorServicos)
      mother.set('valor_frete', freteBruto)
      if (!mother.getString('status_servico')) mother.set('status_servico', 'Pendente')
      mother.set('status_produto', mother.getString('status_produto') || 'Pendente')
      mother.set('financeiro_status_detalhe', 'Aguardando emissão de nota para gerar vencimentos')
      mother.set('historico_status', histMae.slice(0, 30))
      app.save(mother)
      dblog(
        'mãe atualizada: produtos=' +
          valorProdutos.toFixed(2) +
          ' serviços=' +
          valorServicos.toFixed(2),
      )
    }

    // ---- 2) filha NFS-e de serviços ----
    if (filhasSrv.length === 0) {
      var colInvoices = app.findCollectionByNameOrId('invoices')
      var filha = new Record(colInvoices)
      filha.set('fatura_pai', mother.id)
      filha.set('numero', 'REC-0147-SRV')
      filha.set('cliente', mother.getString('cliente'))
      filha.set('tipo', 'servico')
      filha.set('data_emissao', mother.getString('data_emissao') || hoje)
      filha.set('status', 'Rascunho')
      filha.set('valor', valorServicos)
      filha.set('valor_produtos', 0)
      filha.set('valor_servicos', valorServicos)
      filha.set('status_servico', 'Pendente')
      filha.set('custo_total', 0)
      filha.set('margem', 100)
      filha.set('provedor', 'manual')
      filha.set('link_proposta', mother.getString('link_proposta') || PROPOSAL_ID)
      if (QUOTE_ID) filha.set('link_orcamento', mother.getString('link_orcamento') || QUOTE_ID)
      filha.set('nota_divisao', 'desdobrada_servico')
      filha.set('endereco_execucao', mother.getString('endereco_execucao') || '')
      filha.set('financeiro_status_detalhe', 'Aguardando emissão de nota para gerar vencimentos')
      filha.set(
        'observacoes',
        'Faturamento da Proposta 436/26 — bloco de SERVIÇOS (NFS-e) de R$ ' +
          valorServicos.toFixed(2) +
          ', desdobramento da fatura-mãe REC-0147 (padrão CON-023). Criada pela migration 1787100000053.',
      )
      filha.set('historico_status', [
        {
          data: nowIso,
          status_anterior: '',
          novo_status: 'Rascunho',
          motivo:
            'Fatura-filha NFS-e de serviços criada pela migration 1787100000053 (desdobramento padrão CON-023 da fatura-mãe REC-0147, Proposta 436/26)',
        },
      ])
      app.save(filha)
      dblog('filha criada: REC-0147-SRV R$ ' + valorServicos.toFixed(2))

      // itens de serviço na filha (mesma disciplina fiscal do gerador)
      try {
        var colInvItems = app.findCollectionByNameOrId('invoice_items')
        for (var s = 0; s < itensServico.length; s++) {
          var rawS = itensServico[s]
          var itS = new Record(colInvItems)
          itS.set('fatura', filha.id)
          itS.set('produto', rawS.produto || '')
          itS.set('nome_item', rawS.nome)
          itS.set('quantidade', rawS.qtd)
          itS.set('preco_unitario', rawS.preco)
          itS.set('subtotal', rawS.sub)
          itS.set('custo_unitario', 0)
          itS.set('ncm', '')
          itS.set('cfop', '')
          itS.set('codigo_emissao', rawS.codigo_emissao)
          itS.set('codigo_municipal', rawS.codigo_municipal)
          itS.set('cnae', rawS.cnae)
          itS.set('lc116', rawS.lc116)
          itS.set('lc116_codigo6', rawS.lc116_codigo6)
          app.save(itS)
        }
        dblog('itens de serviço copiados para a filha = ' + itensServico.length)
      } catch (eItens) {
        dblog('aviso: falha ao copiar itens de serviço: ' + String(eItens))
      }
    } else {
      dblog('idempotência: filha REC-0147-SRV já existe — não recriada')
    }

    dblog(
      'OK — REC-0147 rateada (produtos ' +
        valorProdutos.toFixed(2) +
        ' / serviços ' +
        valorServicos.toFixed(2) +
        ') e filha NFS-e garantida',
    )
  },
  (app) => {
    // down: no-op — revisão de dados não é reversível sem apagar fatura legítima
  },
)
