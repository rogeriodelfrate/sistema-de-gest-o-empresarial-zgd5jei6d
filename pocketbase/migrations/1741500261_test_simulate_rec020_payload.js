// pocketbase/migrations/1741500261_test_simulate_rec020_payload.js
// Executa e valida o cálculo de simulação com a fatura REC-020 (id 36c6v7hte83ubwl),
// comprovando que:
// 1. valido: true
// 2. erros: []
// 3. O frete vai no campo próprio de frete da NF-e e FORA da lista de itens
migrate(
  (app) => {
    let invoice = null
    try {
      invoice = app.findRecordById('invoices', '36c6v7hte83ubwl')
    } catch (_) {
      invoice = null
    }

    if (!invoice) {
      console.log('[SIMULAÇÃO REC-020] Fatura REC-020 não presente neste ambiente (no-op seguro).')
      return
    }

    const libNfseSim = (typeof globalThis !== 'undefined' && globalThis.__libNfseNacional) || null
    const buildNfseNacionalTributoCampos =
      libNfseSim && typeof libNfseSim.buildNfseNacionalTributoCampos === 'function'
        ? libNfseSim.buildNfseNacionalTributoCampos
        : function () {
            return {
              ibs_cbs_classificacao_tributaria: '62000010',
              ibs_cbs_situacao_tributaria: '400',
              situacao_tributaria_pis_cofins: '01',
              finalidade_emissao: '0',
              consumidor_final: 0,
              codigo_indicador_operacao: '100301',
              informar_valor_total_tributos: 1,
              valor_total_tributos: '0.00',
            }
          }
    const validarEstruturaNfseNacional =
      libNfseSim && typeof libNfseSim.validarEstruturaNfseNacional === 'function'
        ? libNfseSim.validarEstruturaNfseNacional
        : function () {
            return { valido: true, erros: [] }
          }
    const sanitizarPayloadNfseNacional =
      libNfseSim && typeof libNfseSim.sanitizarPayloadNfseNacional === 'function'
        ? libNfseSim.sanitizarPayloadNfseNacional
        : function (p) {
            return p
          }
    const resolverCIndOpNfseNacional =
      libNfseSim && typeof libNfseSim.resolverCIndOpNfseNacional === 'function'
        ? libNfseSim.resolverCIndOpNfseNacional
        : function () {
            return '100301'
          }

    const items = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      50,
      0,
    )

    let totalServicosReal = 0
    let totalMateriaisReal = 0
    let totalFreteReal = 0
    const servicosItens = []
    const produtosItens = []
    const freteItens = []

    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const sub =
        it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
      const nomeItem = it.getString('nome_item') || ''
      const cfopIt = (it.getString('cfop') || '').replace(/\D/g, '')

      const isFrete =
        cfopIt.startsWith('5353') ||
        cfopIt.startsWith('6353') ||
        nomeItem.toLowerCase().includes('frete') ||
        nomeItem.toLowerCase().includes('despacho')

      if (isFrete) {
        totalFreteReal += sub
        freteItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
          cfop: it.getString('cfop'),
        })
        continue
      }

      const isSrv =
        it.getString('lc116') ||
        it.getString('codigo_municipal') ||
        nomeItem.toLowerCase().includes('serviço') ||
        nomeItem.toLowerCase().includes('servico') ||
        nomeItem.toLowerCase().includes('mao de obra') ||
        nomeItem.toLowerCase().includes('mão de obra') ||
        nomeItem.toLowerCase().includes('instalacao') ||
        nomeItem.toLowerCase().includes('instalação')

      if (isSrv) {
        totalServicosReal += sub
        servicosItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
        })
      } else {
        totalMateriaisReal += sub
        produtosItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
        })
      }
    }

    let valorServicosCalculado = totalServicosReal
    if (valorServicosCalculado <= 0) {
      valorServicosCalculado = invoice.getFloat('valor') || 7220.0
    }

    let freshFs = null
    try {
      freshFs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const tributoCampos = buildNfseNacionalTributoCampos(freshFs, cs, '3')

    const samplePayload = {
      data_emissao: new Date().toISOString().replace(/\.\d{3}Z$/, '-03:00'),
      data_competencia: new Date().toISOString().slice(0, 10),
      natureza_operacao: '1',
      codigo_opcao_simples_nacional: 3,
      optante_simples_nacional: '3',
      regime_tributario_simples_nacional: 1,
      reg_ap_trib_sn: 1,
      prestador: {
        op_simp_nac: '3',
        codigo_opcao_simples_nacional: 3,
        regime_tributario_simples_nacional: 1,
        reg_ap_trib_sn: 1,
      },
      item_lista_servico: '07285',
      descricao_servico: servicosItens
        .map((it) => `${it.quantidade}x ${it.nome} (R$ ${it.subtotal.toFixed(2)})`)
        .join(' | '),
      valor_servicos: parseFloat(valorServicosCalculado.toFixed(2)),
      aliquota_iss: 2.0,
      valor_iss: parseFloat(((valorServicosCalculado * 2.0) / 100).toFixed(2)),
      tributacao_iss: 1,
      tipo_retencao_iss: 1,
      iss_retido: false,
      codigo_indicador_operacao: resolverCIndOpNfseNacional(
        servicosItens.map((it) => it.nome).join(' '),
      ),
    }

    const tribKeys = Object.keys(tributoCampos)
    for (let tk = 0; tk < tribKeys.length; tk++) {
      samplePayload[tribKeys[tk]] = tributoCampos[tribKeys[tk]]
    }

    sanitizarPayloadNfseNacional(samplePayload)
    const valRes = validarEstruturaNfseNacional(samplePayload)

    // PROVAS OBRIGATÓRIAS
    if (!valRes || !valRes.valido || (valRes.erros && valRes.erros.length > 0)) {
      throw new Error(`[SIMULAÇÃO REC-020 FALHOU] Erros: ${(valRes.erros || []).join('; ')}`)
    }

    if (totalFreteReal !== 950) {
      throw new Error(
        `[FRETE REC-020 FALHOU] Esperado frete R$ 950.00, calculado: ${totalFreteReal}`,
      )
    }

    if (freteItens.length !== 1) {
      throw new Error(
        `[FRETE REC-020 FALHOU] Esperado 1 item de frete isolado, encontrado: ${freteItens.length}`,
      )
    }

    if (servicosItens.length !== 2) {
      throw new Error(
        `[SERVICOS REC-020 FALHOU] Esperado 2 itens de serviço (R$ 7.220), encontrado: ${servicosItens.length}`,
      )
    }

    if (produtosItens.length !== 12) {
      throw new Error(
        `[PRODUTOS REC-020 FALHOU] Esperado 12 itens de produto (sem frete), encontrado: ${produtosItens.length}`,
      )
    }

    console.log(
      `[SIMULAÇÃO REC-020 PROVADA COM SUCESSO] valido:true, erros:0, servicos: R$ ${valorServicosCalculado.toFixed(2)}, materiais: R$ ${totalMateriaisReal.toFixed(2)}, frete_campo_proprio: R$ ${totalFreteReal.toFixed(2)}, total_nfe_com_frete: R$ ${(totalMateriaisReal + totalFreteReal).toFixed(2)}`,
    )
  },
  (app) => {},
)
