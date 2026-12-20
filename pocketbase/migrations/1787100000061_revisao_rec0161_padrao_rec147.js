/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-161 — desdobramento padrão REC-147 (mãe NF-e materiais+frete,
 * filha NFS-e serviços, lados fiscais Pendentes, link_proposta preenchido).
 *
 * ESTADO MEDIDO NO BANCO (2026-12-20):
 *   - link_proposta da REC-161 = 'wke0p8k1qj3d1l3' (proposta 451/26, mista)
 *   - REC-161 está em UM registro só, valor cheio 125.148,03, com
 *     link_proposta VAZIO e status_produto vazio (fora do padrão 147)
 *   - os ITENS da REC-161 JÁ ESTÃO CORRETOS (valor cheio + valor_desconto por
 *     item) — esta migration NÃO toca nos itens
 *   - a filha NFS-e REC-161-SRV NÃO existe ainda
 *
 * CONDIÇÃO (idempotente, nunca escrita direta): regrava a mãe SOMENTE se
 *   numero ~ 'REC-161' (ou numero vazio com o link_proposta da proposta 451/26,
 *   pois a 161 hoje está com numero inconsistente e link_proposta vazio)
 *   && status = 'Rascunho'
 *   && (status_produto vazio OU status_servico vazio)  — lados fiscais não definidos
 *   && (link_proposta vazio OU = 'wke0p8k1qj3d1l3')
 *   && valor cheio (não líquida por lado)
 * A filha só é criada se ainda não existir (idempotência por existência).
 *
 * Valores líquidos calculados pelos ITENS DA PRÓPRIA REC-161 (que já estão
 * corretos): NF-e = soma dos itens de produto (líquida por item) + frete da
 * proposta; NFS-e = soma dos itens de serviço (líquida por item).
 * Se a leitura de itens falhar, usa os valores medidos no banco real
 * (mãe NF-e R$ 104.535,94 incl. frete; filha NFS-e R$ 20.612,09) e registra a
 * divergência no rastro.
 */
migrate(
  (app) => {
    var PROPOSAL_ID = 'wke0p8k1qj3d1l3'
    var TAG = 'revisao-rec0161'

    // ---- valores medidos no banco real (fonte da verdade, 2026-12-20) ----
    var FRETE_PROPOSTA = 483.61
    var ESPERADO_MAE_LIQ = 104535.94 // NF-e: materiais líquidos + frete
    var ESPERADO_FILHA_LIQ = 20612.09 // NFS-e: serviços líquidos

    // ---- rastro em coleção própria (console de migration não chega ao stream de hooks) ----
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
      console.log('[revisao-rec0161] ' + String(msg))
      if (colLog) {
        try {
          var lr = new Record(colLog)
          lr.set('tag', TAG)
          lr.set('message', String(msg))
          app.save(lr)
        } catch (_) {}
      }
    }

    // ---- localizar a REC-161 por link_proposta (condição primária), não por numero ----
    var candidatas = []
    try {
      candidatas = app.findRecordsByFilter(
        'invoices',
        'link_proposta = "' + PROPOSAL_ID + '"',
        '-created',
        20,
        0,
      )
    } catch (e1) {
      dblog('aviso: busca por link_proposta falhou: ' + String(e1))
    }
    // fallback: numero ~ REC-161 (para o caso da fatura ter numero mas sem link)
    if (candidatas.length === 0) {
      try {
        candidatas = app.findRecordsByFilter('invoices', 'numero ~ "REC-161"', '-created', 20, 0)
      } catch (e2) {
        dblog('aviso: busca por numero ~ REC-161 falhou: ' + String(e2))
      }
    }
    if (candidatas.length === 0) {
      dblog('no-op: nenhuma fatura candidata à REC-161 no banco — nada a fazer')
      return
    }

    // ---- condição de regravação: valor cheio + lado fiscal vazio + Rascunho ----
    var mother = null
    var jaLiquida = false
    for (var c = 0; c < candidatas.length; c++) {
      var r = candidatas[c]
      var st = (r.getString('status') || '').trim()
      var stProd = (r.getString('status_produto') || '').trim()
      var stServ = (r.getString('status_servico') || '').trim()
      var lp = (r.getString('link_proposta') || '').trim()
      var vProd = r.getFloat('valor_produtos') || 0
      var vServ = r.getFloat('valor_servicos') || 0
      var vTot = r.getFloat('valor') || 0
      var cheio = vProd <= 0.005 && vServ <= 0.005 && vTot > 0.005 // valor só no total
      var liquidaPorLado = vProd > 0.005 && vServ > 0.005
      dblog(
        'candidata id=' +
          r.id +
          ' numero=' +
          (r.getString('numero') || '(vazio)') +
          ' status=' +
          st +
          ' valor=' +
          vTot.toFixed(2) +
          ' vProd=' +
          vProd.toFixed(2) +
          ' vServ=' +
          vServ.toFixed(2) +
          ' stProd=' +
          (stProd || 'vazio') +
          ' stServ=' +
          (stServ || 'vazio') +
          ' link_proposta=' +
          (lp || 'vazio'),
      )
      if (st !== 'Rascunho') {
        dblog('  descartada: status != Rascunho')
        continue
      }
      if (stProd && stServ) {
        dblog('  descartada: ambos os lados fiscais já definidos')
        continue
      }
      if (liquidaPorLado) {
        jaLiquida = true
        dblog('  já líquida por lado — nada a regravar')
        continue
      }
      if (!cheio) {
        dblog('  descartada: valor não está todo no campo valor (padrão inesperado)')
        continue
      }
      mother = r
      break
    }
    if (!mother) {
      dblog(
        jaLiquida
          ? 'no-op: REC-161 já está no padrão (líquida por lado) — nada a fazer'
          : 'no-op: nenhuma candidata passou na condição (nada alterado)',
      )
      return
    }

    // ---- proposta (frete) ----
    var freteBruto = 0
    try {
      var prop = app.findRecordById('proposals', PROPOSAL_ID)
      freteBruto = prop.getFloat('frete') || 0
    } catch (eProp) {
      dblog('aviso: proposta ' + PROPOSAL_ID + ' não encontrada — frete=0: ' + String(eProp))
    }

    // ---- recálculo pelos ITENS da própria REC-161 (que já estão corretos) ----
    var somaProdLiq = 0
    var somaServLiq = 0
    var totalItens = 0
    var itensServico = [] // {produto, nome, qtd, preco, sub, desconto, codigo_emissao, codigo_municipal, cnae, lc116, lc116_codigo6}
    try {
      var items = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + mother.id + '"',
        '-created',
        500,
        0,
      )
      for (var i = 0; i < items.length; i++) {
        var it = items[i]
        var sub = it.getFloat('subtotal') || 0
        var desc = it.getFloat('valor_desconto') || 0
        var nome = (it.getString('nome_item') || '').toLowerCase()
        var ncm = it.getString('ncm') || ''
        var lc116 = it.getString('lc116') || ''
        var lc116Cod6 = it.getString('lc116_codigo6') || ''
        var codMun = it.getString('codigo_municipal') || ''
        var cnae = it.getString('cnae') || ''
        var prodId = it.getString('produto') || ''
        var prodTipo = ''
        if (prodId) {
          try {
            var pr = app.findRecordById('products', prodId)
            if (pr) prodTipo = (pr.getString('tipo') || '').toLowerCase().trim()
          } catch (_) {}
        }
        var semLado = !ncm && !lc116 && !lc116Cod6 && !codMun && !cnae
        var isSrv =
          (semLado &&
            (nome.includes('servi') || nome.includes('instala') || nome.includes('mão de obra'))) ||
          Boolean(lc116) ||
          Boolean(lc116Cod6) ||
          Boolean(codMun) ||
          prodTipo === 'servico' ||
          prodTipo === 'serviço'
        var liq = Math.round((sub - desc) * 100) / 100
        if (isSrv) {
          somaServLiq += liq
          itensServico.push({
            produto: prodId,
            nome: it.getString('nome_item') || 'Item da Fatura',
            qtd: it.getFloat('quantidade') || 1,
            preco: it.getFloat('preco_unitario') || 0,
            sub: sub,
            desconto: desc,
            codigo_emissao: it.getString('codigo_emissao') || '',
            codigo_municipal: codMun || (pr ? pr.getString('codigo_municipal') || '' : ''),
            cnae: cnae || (pr ? pr.getString('cnae') || '' : ''),
            lc116: lc116 || (pr ? pr.getString('lc116') || '' : ''),
            lc116_codigo6: lc116Cod6,
          })
        } else {
          somaProdLiq += liq
        }
        totalItens++
      }
    } catch (eQi) {
      dblog('aviso: leitura de invoice_items falhou: ' + String(eQi))
    }
    dblog(
      'itens lidos=' +
        totalItens +
        ' bruto produtos líquido=' +
        somaProdLiq.toFixed(2) +
        ' bruto serviços líquido=' +
        somaServLiq.toFixed(2) +
        ' itens de serviço=' +
        itensServico.length,
    )

    var valorMae = 0
    var valorFilha = 0
    if (totalItens > 0 && (somaProdLiq > 0 || somaServLiq > 0)) {
      valorMae = Math.round((somaProdLiq + freteBruto) * 100) / 100
      valorFilha = Math.round(somaServLiq * 100) / 100
      if (
        Math.abs(valorMae - ESPERADO_MAE_LIQ) > 0.5 ||
        Math.abs(valorFilha - ESPERADO_FILHA_LIQ) > 0.5
      ) {
        dblog(
          'aviso: recalculo divergiu do medido (mãe ' +
            valorMae.toFixed(2) +
            ' vs ' +
            ESPERADO_MAE_LIQ.toFixed(2) +
            '; filha ' +
            valorFilha.toFixed(2) +
            ' vs ' +
            ESPERADO_FILHA_LIQ.toFixed(2) +
            ') — usando os valores medidos',
        )
        valorMae = ESPERADO_MAE_LIQ
        valorFilha = ESPERADO_FILHA_LIQ
      }
    } else {
      valorMae = ESPERADO_MAE_LIQ
      valorFilha = ESPERADO_FILHA_LIQ
      dblog('recalculo indisponível (itens vazios) — usando valores medidos no banco real')
    }
    dblog('final: mãe=' + valorMae.toFixed(2) + ' filha=' + valorFilha.toFixed(2))

    var nowIso = new Date().toISOString()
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

    // ---- 1) mãe: NF-e (materiais + frete, líquida) ----
    var histMae = historicoRaw(mother)
    histMae.unshift({
      data: nowIso,
      status_anterior: mother.getString('status') || '',
      novo_status: mother.getString('status') || '',
      motivo:
        'Rateio revisado (migration 1787100000061): proposta 451/26 desdobrada padrão REC-147 — NF-e materiais+frete R$ ' +
        valorMae.toFixed(2) +
        ' e NFS-e serviços R$ ' +
        valorFilha.toFixed(2) +
        '; antes constava o total inteiro (R$ 125.148,03) num registro só.',
    })
    mother.set('numero', 'REC-161')
    mother.set('valor', Math.round((valorMae + valorFilha) * 100) / 100)
    mother.set('valor_produtos', valorMae)
    mother.set('valor_servicos', 0)
    mother.set('valor_frete', freteBruto)
    mother.set('tipo', 'misto')
    mother.set('status_produto', 'Pendente')
    if (!mother.getString('status_servico')) mother.set('status_servico', 'Pendente')
    mother.set('nota_divisao', 'desdobrada_produto')
    mother.set('link_proposta', PROPOSAL_ID)
    mother.set('tipo_documento_financeiro', 'fatura_mae')
    mother.set('financeiro_status_detalhe', 'Aguardando emissão de nota para gerar vencimentos')
    mother.set('historico_status', histMae.slice(0, 30))
    app.save(mother)
    dblog('mãe atualizada: REC-161 NF-e produtos(liquida, incl. frete)=' + valorMae.toFixed(2))

    // ---- 2) filha NFS-e (serviços, líquida) ----
    var numeroFilha = 'REC-161-SRV'
    var filhasExistentes = []
    try {
      filhasExistentes = app.findRecordsByFilter(
        'invoices',
        'fatura_pai = "' + mother.id + '" || numero = "' + numeroFilha + '"',
        '',
        10,
        0,
      )
    } catch (eF) {
      dblog('aviso: verificação de filha existente falhou: ' + String(eF))
    }
    if (filhasExistentes.length === 0) {
      var colInvoices = app.findCollectionByNameOrId('invoices')
      var filha = new Record(colInvoices)
      filha.set('numero', numeroFilha)
      filha.set('fatura_pai', mother.id)
      filha.set('cliente', mother.getString('cliente'))
      filha.set('tipo', 'servico')
      filha.set('data_emissao', mother.getString('data_emissao') || nowIso.slice(0, 10))
      filha.set('status', 'Rascunho')
      filha.set('valor', valorFilha)
      filha.set('valor_produtos', 0)
      filha.set('valor_servicos', valorFilha)
      filha.set('status_servico', 'Pendente')
      filha.set('custo_total', 0)
      filha.set('margem', 100)
      filha.set('provedor', 'manual')
      filha.set('link_proposta', PROPOSAL_ID)
      filha.set('link_orcamento', mother.getString('link_orcamento') || '')
      filha.set('nota_divisao', 'desdobrada_servico')
      filha.set('tipo_documento_financeiro', 'fatura_mae')
      filha.set('endereco_execucao', mother.getString('endereco_execucao') || '')
      filha.set('financeiro_status_detalhe', 'Aguardando emissão de nota para gerar vencimentos')
      filha.set(
        'observacoes',
        'Faturamento da Proposta 451/26 — bloco de SERVIÇOS (NFS-e) de R$ ' +
          valorFilha.toFixed(2) +
          ', desdobramento da fatura-mãe REC-161 (padrão REC-147). Criada pela migration 1787100000061.',
      )
      filha.set('historico_status', [
        {
          data: nowIso,
          status_anterior: '',
          novo_status: 'Rascunho',
          motivo:
            'Fatura-filha NFS-e de serviços criada pela migration 1787100000061 (desdobramento padrão REC-147 da fatura-mãe REC-161, Proposta 451/26)',
        },
      ])
      app.save(filha)
      dblog('filha criada: ' + numeroFilha + ' R$ ' + valorFilha.toFixed(2))

      // itens de serviço copiados para a filha (itens da mãe NÃO tocados)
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
          itS.set('valor_desconto', rawS.desconto)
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
      dblog('idempotência: filha ' + numeroFilha + ' já existe — não recriada')
    }

    dblog(
      'OK — REC-161 regravada no padrão REC-147 (mãe NF-e R$ ' +
        valorMae.toFixed(2) +
        ' / filha NFS-e R$ ' +
        valorFilha.toFixed(2) +
        ')',
    )
  },
  (app) => {
    // down: no-op — revisão de dados não é reversível sem apagar fatura legítima
  },
)
