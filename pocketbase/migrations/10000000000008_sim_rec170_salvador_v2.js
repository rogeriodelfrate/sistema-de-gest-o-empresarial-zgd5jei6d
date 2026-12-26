/// <reference path="../pb_data/types.d.ts" />
// PROVA EM SIMULAÇÃO v2 — REC-170-SRV (id m5o0xdhx6ugguy4), prestação em Salvador.
// MIGRAÇÃO SOMENTE LEITURA (idempotente; no-op em banco vazio). NÃO grava nada em
// invoices/invoice_items/products/fiscal_settings, NÃO chama o provedor Focus NFe,
// NÃO altera códigos fiscais, NÃO toca na REC-171 (um7q96mrgrb9tb0).
//
// v0.0.1198 — replica a guarda E0312 NOVA (com a EXCEÇÃO SALVADOR espelhada do
// caminho manual, route_provider_emit.js v0.0.1197): quando o município de
// prestação é Salvador (IBGE 2927408) e os itens têm codigo_municipal presente,
// cTribNac vazio é OMITIDO do payload (padrão da REC-0125 AUTORIZADA por Salvador
// em 04/12 com lc116_codigo6 vazio + codigo_municipal 02798). Com a exceção, os
// 7 itens da REC-170-SRV (cTribNac vazio, codigo_municipal 07285, lc116 14.06)
// PASSAM → veredito PASSA. Sem derivação de código (NFS-047 preservado).
// A migração 10000000000007 (ANTERIOR, travada) termina com veredito BLOQUEADO
// porque replicava a guarda rígida sem a exceção — esta v2 corrige o veredito.
//
// Regras replicadas (fontes no código real):
//   • cTribNac: lc116_codigo6 do ITEM, senão do PRODUTO. NUNCA derivado do grupo
//     LC 116 (NFS-047); vazio + Salvador + codigo_municipal presente → OMITIDO
//     (exceção Salvador); vazio fora disso → guarda E0312 bloqueia.
//   • cIndOp POR GRUPO LC 116 (REGRA 44): 3.05→010103, 14.01→140101, 1.05→010501,
//     demais→100301 (14.06 cai em "demais" → 100301).
//   • regApTribSN = 2 (decisão fiscal 21/12: ISS de Salvador fora do DAS — LC 116
//     art. 3º + LC 123 art. 21 §4º).
//   • Desconto: FONTE PRIMÁRIA = cabeçalho (invoices.valor_desconto); ISS sobre o
//     LÍQUIDO (valor_servico cheio − desconto_incondicionado).
//   • RPS: proximo_numero_nfse é a REFERÊNCIA (última DPS); emissão transmite ref+1.

migrate(
  (app) => {
    const TAG = '[SIM_REC170_V2]'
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
      const municPrestacaoInt = parseInt(codMunIncidencia, 10) || 0
      const isSalvador = municPrestacaoInt === 2927408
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
          ' | Salvador (2927408)? ' +
          (isSalvador ? 'SIM — exceção cTribNac aplicável' : 'NÃO'),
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
      let algumMunicipalPresente = false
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
        if (cmItem) {
          codigosMunicipais[cmItem] = (codigosMunicipais[cmItem] || 0) + 1
          algumMunicipalPresente = true
        }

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
            ')' +
            (trib6
              ? ' origem=' + origem
              : isSalvador && cmItem
                ? ' → cTribNac OMITIDO do payload (EXCEÇÃO SALVADOR: município 2927408 + codigo_municipal presente — padrão da REC-0125 autorizada; SEM derivação, NFS-047)'
                : ' VAZIO e SEM exceção — guarda E0312 bloquearia (NFS-047: derivação proibida)'),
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
            ' PRODUTOS ORIGEM SEM lc116_codigo6 (informativo — com a exceção Salvador a emissão PASSA): ' +
            produtosVazios.join('; '),
        )
      }

      // ===== 4. Guarda E0312 replicada — AGORA COM A EXCEÇÃO SALVADOR (v0.0.1197/1198) =====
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
      const cTribNacVazio = !/^\d{6}$/.test((algumVazio ? '' : cTribNacFinal).replace(/\./g, ''))
      // EXCEÇÃO SALVADOR: município 2927408 + codigo_municipal presente em pelo menos
      // um item → cTribNac OMITIDO do payload (delete payload.codigo_tributacao_nacional_iss)
      // — idêntico aos 3 caminhos reais (MANUAL v0.0.1197, CRON e SUBSTITUTIVA v0.0.1198).
      const excecaoSalvadorAplica = isSalvador && algumMunicipalPresente && cTribNacVazio
      const cTribNacEnviado = excecaoSalvadorAplica ? 'OMITIDO do payload' : cTribNacFinal
      const guardaE0312Passa = !cTribNacVazio || excecaoSalvadorAplica
      console.log(
        TAG +
          ' GUARDA E0312 (replicada COM a exceção Salvador, v0.0.1197/1198): grupo LC 116=' +
          (grupoLc116 || '(principal)') +
          ' → cIndOp=' +
          cIndOp +
          ' (derivação de cIndOp É permitida — REGRA 44; derivação de cTribNac NÃO — NFS-047) | município prestação=' +
          (codMunIncidencia || '(vazio)') +
          ' | codigo_municipal presente nos itens: ' +
          (algumMunicipalPresente ? 'SIM' : 'NÃO') +
          ' | cTribNac final a transmitir: ' +
          cTribNacEnviado +
          ' | guarda: ' +
          (guardaE0312Passa ? 'PASSA (liberada)' : 'BLOQUEADA'),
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
          ' ISS/SIMPLES: regApTribSN=2 (DECISÃO FINAL 21/12 — NFS-e serviço, ISS de Salvador FORA do DAS, LC 116 art.3º + LC 123 art.21 §4º) | ISS NÃO retido (tpRetISSQN=1 — prestador Simples, tomador PJ privado, sem art.3º/6º §2º II) | município de incidência do ISS=' +
          (codMunIncidencia || '(vazio)') +
          ' (Salvador/BA quando 2927408).',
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
            ? 'PASSA — EMISSÃO LIBERADA: com a EXCEÇÃO SALVADOR (IBGE 2927408 + codigo_municipal presente nos itens, padrão da REC-0125 autorizada) o cTribNac vazio é OMITIDO do payload nos 3 caminhos (MANUAL/CRON/SUBSTITUTIVA), SEM derivação (NFS-047). Valores: cheio R$ ' +
              somaCheia.toFixed(2) +
              ' − desconto R$ ' +
              descontoIncond.toFixed(2) +
              ' = base líquida R$ ' +
              baseLiquidaIss.toFixed(2) +
              ' | regApTribSN=2 | ISS não retido | município incidência ' +
              (codMunIncidencia || '(vazio)') +
              '. Antes de transmitir de fato: aprovação dos valores pelo USUÁRIO (regra permanente pós-incidente 21/12).'
            : 'EMISSÃO SERÁ BLOQUEADA pela guarda cTribNac E0312: fora de Salvador OU sem codigo_municipal nos itens. Nada foi gravado nem transmitido nesta prova.') +
          ' | PROVA SOMENTE LEITURA: nenhum registro criado/alterado, nenhuma chamada HTTP, contador intocado.',
      )
    } catch (errSim) {
      console.error('[SIM_REC170_V2] falha na simulação (não bloqueante): ' + String(errSim))
    }
  },
  (app) => {
    // rollback no-op: a migração não altera dado algum
  },
)
