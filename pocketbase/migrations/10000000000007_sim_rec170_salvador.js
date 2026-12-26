/// <reference path="../pb_data/types.d.ts" />
// PROVA EM SIMULAÇÃO — REC-170-SRV (id m5o0xdhx6ugguy4), prestação em Salvador.
// MIGRAÇÃO SOMENTE LEITURA (idempotente; no-op em banco vazio). NÃO grava nada em
// invoices/invoice_items/products/fiscal_settings, NÃO chama o provedor Focus NFe,
// NÃO altera códigos fiscais, NÃO toca na REC-171 (um7q96mrgrb9tb0).
//
// Replica em memória as decisões EXATAS do caminho de emissão MANUAL real
// (route_provider_emit.js → emitirNfseFocus, o caminho do botão do usuário,
// v0.0.1195) sobre os dados REAIS da fatura REC-170-SRV e registra a prova em
// [SIM_REC170]. dhEmi é HIPOTÉTICA (depende do instante da emissão real) — a
// fórmula replicada é a mesma de lib_data_brasilia.js (agora − 5min, −3h, offset
// -03:00, margem v0.0.1191). Guarda E0312 (cTribNac) replicada: sem código oficial
// de 6 dígitos a transmissão real é BLOQUEADA antes do provedor.
//
// Regras replicadas (fontes no código real):
//   • cTribNac: lc116_codigo6 do ITEM, senão do PRODUTO. NUNCA derivado do grupo
//     LC 116 (NFS-047); vazio → elemento presente e vazio → guarda E0312 bloqueia.
//   • cIndOp POR GRUPO LC 116 (REGRA 44): 3.05→010103, 14.01→140101, 1.05→010501,
//     demais→100301 (14.06 cai em "demais").
//   • regApTribSN = 2 (decisão fiscal 21/12: ISS de Salvador fora do DAS — LC 116
//     art. 3º + LC 123 art. 21 §4º).
//   • Desconto: FONTE PRIMÁRIA = cabeçalho (invoices.valor_desconto); ISS sobre o
//     LÍQUIDO (valor_servico cheio − desconto_incondicionado).
//   • RPS: proximo_numero_nfse é a REFERÊNCIA (última DPS); emissão transmite ref+1.

migrate(
  (app) => {
    const TAG = '[SIM_REC170]'
    try {
      // ===== 0. Snapshot ANTES (apenas leitura) =====
      let fs = null
      try {
        fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        fs = null
      }
      const proxNfse = fs ? fs.getInt('proximo_numero_nfse') || 0 : 0
      const serieNfse = fs ? String(fs.getString('serie_nfse') || '') : ''
      const ajusteManual = fs ? fs.getBool('numeracao_ajuste_manual') === true : false

      // ===== 1. Fatura =====
      let invoice = null
      try {
        invoice = app.findRecordById('invoices', 'm5o0xdhx6ugguy4')
      } catch (_) {
        invoice = null
      }
      if (!invoice) {
        console.log(TAG + ' fatura m5o0xdhx6ugguy4 não encontrada — simulação não aplica (no-op).')
        return
      }
      const valorTotal = invoice.getFloat('valor') || 0
      const valorDesconto = invoice.getFloat('valor_desconto') || 0
      const valorLiquido = Math.round((valorTotal - valorDesconto) * 100) / 100
      console.log(
        TAG +
          ' FATURA REC-170-SRV | status=' +
          invoice.getString('status') +
          ' | nota_divisao=' +
          invoice.getString('nota_divisao') +
          ' | tipo=' +
          invoice.getString('tipo') +
          ' | valor_total(cheio)=R$ ' +
          valorTotal.toFixed(2) +
          ' | valor_desconto(cabeçalho)=R$ ' +
          valorDesconto.toFixed(2) +
          ' | valor_LIQUIDO=R$ ' +
          valorLiquido.toFixed(2),
      )

      // ===== 2. Tomador / município de prestação =====
      const clienteId = invoice.getString('cliente') || ''
      let cli = null
      try {
        if (clienteId) cli = app.findRecordById('customers', clienteId)
      } catch (_) {
        cli = null
      }
      const docCliente = cli ? String(cli.getString('documento') || '').replace(/\D/g, '') : ''
      const isCnpjTomador = docCliente.length === 14
      const codMunTomador =
        cli && cli.getString('codigo_municipio_ibge') ? cli.getString('codigo_municipio_ibge') : ''
      // endereco_execucao da fatura (fonte do município de incidência quando presente)
      const endExecId = invoice.getString('endereco_execucao') || ''
      let endExec = null
      try {
        if (endExecId) endExec = app.findRecordById('client_addresses', endExecId)
      } catch (_) {
        endExec = null
      }
      const codMunIncidencia = endExec
        ? String(endExec.getString('codigo_municipio_ibge') || '')
        : codMunTomador
      console.log(
        TAG +
          ' TOMADOR: ' +
          (cli ? cli.getString('nome_razao') : '(não encontrado)') +
          ' | doc=' +
          (docCliente
            ? docCliente.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
            : '(vazio)') +
          ' (' +
          (isCnpjTomador ? 'CNPJ' : 'CPF/outra') +
          ')' +
          ' | regime_tributario_tomador=' +
          (cli ? cli.getString('regime_tributario_tomador') || '(vazio)' : '(n/a)') +
          ' | IBGE(endereço do cadastro)=' +
          (codMunTomador || '(vazio)'),
      )
      console.log(
        TAG +
          ' PRESTAÇÃO/INCIDÊNCIA: endereco_execucao=' +
          (endExec
            ? String(endExec.getString('nome_unidade') || '') +
              ' | ' +
              String(endExec.getString('cidade') || '') +
              '/' +
              String(endExec.getString('uf') || '')
            : '(sem endereço na fatura → cai para o cadastro do tomador)') +
          ' | codigo_municipio_prestacao=' +
          (codMunIncidencia || '(VAZIO — [E0240] guardaria emissão)') +
          ' | conferir == 2927408 (Salvador/BA): ' +
          (codMunIncidencia === '2927408' ? 'SIM' : 'NÃO — VERIFICAR'),
      )

      // ===== 3. Itens: cTribNac por item (item → produto; NUNCA derivado) =====
      let itens = []
      try {
        itens = app.findRecordsByFilter(
          'invoice_items',
          "fatura='m5o0xdhx6ugguy4'",
          'created',
          0,
          0,
        )
      } catch (_) {
        itens = []
      }
      // findRecordsByFilter no JSVM: (collection, filter, sort, limit, offset)
      if (!itens || itens.length === 0) {
        try {
          itens = app.findRecordsByFilter('invoice_items', "fatura='m5o0xdhx6ugguy4'", '', 200, 0)
        } catch (e2) {
          console.error(TAG + ' falha ao ler invoice_items: ' + String(e2))
          itens = []
        }
      }
      console.log(TAG + ' ITENS: ' + itens.length + ' invoice_items lidos (leitura pura).')

      let somaCheia = 0
      let codigosMunicipais = {}
      let algumVazio = false
      let produtosVazios = []
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const nome = String(it.getString('nome_item') || '')
        const qtd = it.getFloat('quantidade') || 0
        const sub = it.getFloat('subtotal') || 0
        const lc116Item = String(it.getString('lc116') || '').trim()
        const cmItem = String(it.getString('codigo_municipal') || '').trim()
        const trib6Item = String(it.getString('lc116_codigo6') || '').trim()
        somaCheia = Math.round((somaCheia + sub) * 100) / 100
        if (cmItem) codigosMunicipais[cmItem] = (codigosMunicipais[cmItem] || 0) + 1

        // origem do cTribNac no caminho REAL: item, senão produto — nada além disso
        let trib6 = trib6Item
        let origem = 'item'
        if (!trib6) {
          const prodId = it.getString('produto') || ''
          let prod = null
          try {
            if (prodId) prod = app.findRecordById('products', prodId)
          } catch (_) {
            prod = null
          }
          if (prod) {
            const trib6Prod = String(prod.getString('lc116_codigo6') || '').trim()
            if (trib6Prod) {
              trib6 = trib6Prod
              origem = 'produto (' + String(prod.getString('codigo') || '') + ')'
            } else {
              produtosVazios.push(
                String(prod.getString('codigo') || '') + ' ' + String(prod.getString('nome') || ''),
              )
            }
          }
        }
        if (!trib6) algumVazio = true
        console.log(
          TAG +
            ' ITEM ' +
            (i + 1) +
            ' "' +
            nome +
            '" | qtd=' +
            qtd +
            ' subtotal=R$ ' +
            sub.toFixed(2) +
            ' | lc116=' +
            (lc116Item || '(vazio)') +
            ' | codigo_municipal=' +
            (cmItem || '(VAZIO)') +
            ' | cTribNac="' +
            (trib6 || '') +
            '" (tamanho=' +
            trib6.length +
            ') origem=' +
            (trib6
              ? origem
              : 'VAZIO — nenhum código oficial de 6 dígitos em item NEM produto; DERIVAÇÃO DO GRUPO LC 116 É PROIBIDA (NFS-047)') +
            '',
        )
      }
      console.log(
        TAG +
          ' SOMA DOS ITENS (valor cheio): R$ ' +
          somaCheia.toFixed(2) +
          ' | codigo_municipais distintos: ' +
          JSON.stringify(codigosMunicipais) +
          ' | produtos com lc116_codigo6 vazio: ' +
          produtosVazios.length,
      )
      if (produtosVazios.length > 0) {
        console.log(
          TAG +
            ' PRODUTOS ORIGEM SEM lc116_codigo6 (requerem cadastro oficial ANTES da emissão): ' +
            produtosVazios.join('; '),
        )
      }

      // ===== 4. Guarda E0312 replicada (decisão do caminho real) =====
      const grupoLc116 = itens.length > 0 ? String(itens[0].getString('lc116') || '').trim() : ''
      const lcGrupoClean = grupoLc116.replace(/\D/g, '')
      // REGRA 44: cIndOp por grupo LC 116
      let cIndOp = '100301'
      if (lcGrupoClean.indexOf('0305') === 0 || lcGrupoClean.indexOf('305') === 0) {
        cIndOp = '010103'
      } else if (lcGrupoClean.indexOf('1401') === 0) {
        cIndOp = '140101'
      } else if (lcGrupoClean.indexOf('0105') === 0 || lcGrupoClean.indexOf('105') === 0) {
        cIndOp = '010501'
      }
      const cTribNacFinal = algumVazio
        ? ''
        : String(
            itens.length > 0 ? String(itens[0].getString('lc116_codigo6') || '').trim() || '' : '',
          )
      const guardaE0312Passa = /^\d{6}$/.test((algumVazio ? '' : cTribNacFinal).replace(/\./g, ''))
      console.log(
        TAG +
          ' GUARDA E0312 (replicada, v0.0.1178): grupo LC 116=' +
          (grupoLc116 || '(principal)') +
          ' → cIndOp=' +
          cIndOp +
          ' (derivação de cIndOp É permitida — REGRA 44; derivação de cTribNac NÃO) | cTribNac final: ' +
          (guardaE0312Passa
            ? 'OK (6 dígitos oficiais em todos os itens)'
            : 'BLOQUEADA — emissão real NÃO transmitiria: erro E0312 antes do provedor. Preencha lc116_codigo6 OFICIAL da tabela NFS-e Nacional nos 7 produtos (grupo 14.06: códigos candidatos são os OFICIAIS da tabela p/ manutenção e reparo de veículos — NÃO derivar de "14.06").'),
      )

      // ===== 5. Valores / ISS / desconto =====
      const descCab = valorDesconto > 0 ? Math.round(valorDesconto * 100) / 100 : 0
      const descDiff = Math.round((somaCheia - valorTotal) * 100) / 100
      const descCalc = descCab > 0 ? descCab : descDiff
      const descontoIncond = descCalc > 0.005 ? descCalc : 0
      const baseLiquidaIss = Math.round((somaCheia - descontoIncond) * 100) / 100
      console.log(
        TAG +
          ' DESCONTO: fonte=' +
          (descCab > 0 ? 'CABEÇALHO (valor_desconto)' : 'diferença cheio−líquido') +
          ' | desconto_incondicionado (vDescIncond)=R$ ' +
          descontoIncond.toFixed(2) +
          ' | valor_servico (cheio)=R$ ' +
          somaCheia.toFixed(2) +
          ' | BASE DO ISS (líquida)=R$ ' +
          baseLiquidaIss.toFixed(2),
      )
      console.log(
        TAG +
          ' ISS/SIMPLES: regApTribSN=2 (DECISÃO FINAL 21/12 — NFS-e serviço, ISS de Salvador FORA do DAS, LC 116 art.3º + LC 123 art.21 §4º) | retenção tpRetISSQN: resolvida por __inlineDeterminarRetencaoIss no caminho real — Salvador/prestador Simples NÃO gera retenção para tomador PJ privado (sem art.3º/6º §2º II do tomador órgão público); ISS devido em Salvador pelo prestador fora do DAS (regApTribSN=2). [MARQUE: dependente do regime do tomador — ver linha TOMADOR acima]',
      )

      // ===== 6. dhEmi (HIPOTÉTICA — mesma fórmula de lib_data_brasilia.js) =====
      const p2 = function (n) {
        return String(n).length < 2 ? '0' + String(n) : String(n)
      }
      const d = new Date(Date.now() - 5 * 60 * 1000 - 3 * 60 * 60 * 1000)
      const dhEmiHipotetica =
        d.getUTCFullYear() +
        '-' +
        p2(d.getUTCMonth() + 1) +
        '-' +
        p2(d.getUTCDate()) +
        'T' +
        p2(d.getUTCHours()) +
        ':' +
        p2(d.getUTCMinutes()) +
        ':' +
        p2(d.getUTCSeconds()) +
        '-03:00'
      console.log(
        TAG +
          ' dhEmi HIPOTÉTICA (mudaria no instante da emissão real): fórmula (agora − 5min) − 3h com offset -03:00, margem v0.0.1191 → ' +
          dhEmiHipotetica +
          ' | competência = dia da emissão em Brasília = ' +
          dhEmiHipotetica.slice(0, 10) +
          ' | guarda drift ±6min replicada inline na emissão real (assertDhEmiBrasiliaCaminho).',
      )

      // ===== 7. Numeração =====
      console.log(
        TAG +
          ' NUMERAÇÃO: proximo_numero_nfse (REFERÊNCIA, última DPS)=' +
          proxNfse +
          ' | serie_nfse=' +
          (serieNfse || '(vazio)') +
          ' | ajuste_manual=' +
          ajusteManual +
          ' → RPS transmitido na emissão real = ref+1 = ' +
          (proxNfse + 1) +
          ' (lib_numeracao_dps.js; contador não é alterado por esta prova).',
      )

      // ===== 8. Veredito =====
      console.log(
        TAG +
          ' VEREDITO REC-170-SRV (Salvador): ' +
          (guardaE0312Passa
            ? 'EMISSÃO LIBERADA — todos os itens com cTribNac oficial de 6 dígitos; conferir tomador/município nos logs acima antes de transmitir.'
            : 'EMISSÃO SERÁ BLOQUEADA pela guarda cTribNac E0312 (mesmo padrão da REC-171): os 7 itens (lc116=14.06) e seus 7 produtos estão com lc116_codigo6 VAZIO. AÇÃO NECESSÁRIA: preencher lc116_codigo6 OFICIAL da tabela NFS-e Nacional nos produtos SVC-0087, SVC-0143, SVC-0165, SVC-0170, SVC-0240, SVC-0303 — decisão do USUÁRIO, com aprovação dos valores, antes de qualquer emissão (regra permanente). Nada foi gravado nem transmitido nesta prova.') +
          ' | PROVA SOMENTE LEITURA: nenhum registro criado/alterado, nenhuma chamada HTTP, contador intocado.',
      )
    } catch (errSim) {
      console.error('[SIM_REC170] falha na simulação (não bloqueante): ' + String(errSim))
    }
  },
  (app) => {
    // rollback no-op: a migração não altera dado algum
  },
)
