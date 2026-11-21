/// <reference path="../pb_data/types.d.ts" />
// PROVA OBRIGATÓRIA (rodada 5, fila de contratos — RODADA 4 v0.0.737: agrupamento LC 116 +
// CFOP de locação na ORIGEM no cron). Padrão das provas 1786695117900 (LC 116) e
// 1786695118003/004 (CON-007): roda INLINE contra o DB real (sem HTTP auto-chamada),
// cria faturas de teste, executa o espelho 1:1 do fluxo de geração do cron
// (cron_invoices.js L644–L696 helpers, L1241–L1322 grupos, L1325–L1401 criação) e do
// tratamento do item de locação na emissão (route_provider_emit.js L2714–L2768),
// validando cada payload simulado, e REMOVE todos os registros de teste na MESMA
// execução (zero lixo). O resultado é persistido como STRING JSON em
// company_settings.texto_padrao_observacoes, chave 'prova_cron_lc116_locacao'
// (objeto não serializa; console.log não fica nos logs; migration applied não re-executa).
// RODADA 5 (v0.0.738): resultado COMPACTADO para caber no max 5000 do campo
// (< 4500 chars) e campo real invoice_tipo_locacao (invoices NÃO tem is_locacao).
//
// Cenários: A) fatura-mãe de contrato com serviços 14.01 + 14.06 + item sem código +
// locação (padrão CON-006) → NFS-e SEPARADAS por código + NF-e de locação com CFOP na
// origem; B) mesma locação com cliente interestadual (UF MG) → CFOP 6558; C) código
// LC 116 único → agrupamento inativo, 1 NFS-e pelo caminho original; D) não-regressão:
// fatura-mãe unipartida real REC-063 localizada, snapshottada e confirmada INTOCADA.
// Nada é transmitido à SEFAZ/Focus NFe; nenhum código de produção é alterado aqui.

migrate(
  (app) => {
    const CHAVE = 'prova_cron_lc116_locacao'
    const NUMEROS_TESTE = [
      'PROVA-CRON-A-MAE',
      'PROVA-CRON-A-G1',
      'PROVA-CRON-A-G2',
      'PROVA-CRON-A-GP',
      'PROVA-CRON-A-PRD',
      'PROVA-CRON-B-PRD',
      'PROVA-CRON-C-NFSE',
    ]

    // ====== ALGORITMO SOB PROVA — cópia 1:1 de cron_invoices.js L644–L696 ======
    const cronChaveLc116Servico = function (it) {
      if (!it) return ''
      const raw = String(it.lc116 || '').trim()
      if (!raw) return ''
      return raw
        .replace(/\s+/g, '')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
    }
    const cronAgruparServicosPorLc116 = function (itensSrv) {
      const itens = Array.isArray(itensSrv) ? itensSrv : []
      if (itens.length === 0) {
        return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: 0 }]
      }
      const ordemChaves = []
      const porChave = {}
      for (let iA = 0; iA < itens.length; iA++) {
        const chaveA = cronChaveLc116Servico(itens[iA]) || '__PRINCIPAL__'
        if (!porChave[chaveA]) {
          porChave[chaveA] = {
            chave: chaveA,
            lc116: chaveA === '__PRINCIPAL__' ? '' : chaveA,
            itens: [],
            total: 0,
          }
          ordemChaves.push(chaveA)
        }
        porChave[chaveA].itens.push(itens[iA])
        porChave[chaveA].total += Number(itens[iA] && itens[iA].subtotal) || 0
      }
      const gruposA = []
      for (let gA = 0; gA < ordemChaves.length; gA++) {
        const grupoA = porChave[ordemChaves[gA]]
        grupoA.total = Math.round(grupoA.total * 100) / 100
        gruposA.push(grupoA)
      }
      return gruposA
    }
    const cronResolverCfopLocacao = function (cliente) {
      let ufCli = ''
      try {
        ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
      } catch (_) {}
      ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
      return ufCli && ufCli !== 'SP' ? '6558' : '5658'
    }
    // ==========================================================================

    // ===== Espelho do tratamento do item de locação na emissão
    // ===== (route_provider_emit.js L2714–L2768) — payload NF-e do item =====
    function itemNfeLocacaoEmit(it, isInterestadual, ufDestinatario, tipoContribuinteIcms) {
      const cleanDigits = function (s) {
        return String(s || '').replace(/\D/g, '')
      }
      const cfopBrutoItemEmit = cleanDigits(it.cfop)
      const ehItemLocacaoEmit =
        it.invoice_tipo_locacao === true ||
        cfopBrutoItemEmit === '5658' ||
        cfopBrutoItemEmit === '6558'
      let finalCfop = cfopBrutoItemEmit || '5102'
      if (ehItemLocacaoEmit) {
        // locação NUNCA passa pelo resolvedor de venda (5658 viraria 6658)
        finalCfop = isInterestadual ? '6558' : '5658'
      }
      if (isInterestadual && !finalCfop.startsWith('6')) {
        throw new Error('Operação interestadual exige CFOP 6xxx (item ' + finalCfop + ')')
      }
      if (!isInterestadual && !finalCfop.startsWith('5')) {
        throw new Error('Operação interna exige CFOP 5xxx (item ' + finalCfop + ')')
      }
      const itemObj = {
        numero_item: 1,
        cfop: finalCfop,
        valor_bruto: it.subtotal,
        // locação SEM NCM (não é mercadoria) e CST 40 (ICMS não incidente)
        codigo_ncm: ehItemLocacaoEmit ? '' : cleanDigits(it.ncm) || '85258019',
        icms_situacao_tributaria: ehItemLocacaoEmit ? '40' : '102',
      }
      // alíquota interestadual NUNCA incide sobre item de locação (CST 40)
      if (isInterestadual && tipoContribuinteIcms === 'contribuinte' && !ehItemLocacaoEmit) {
        itemObj.aliquota_icms = ufDestinatario === 'MG' ? 12 : 7
      }
      return itemObj
    }

    // ===== Helpers de execução da prova =====
    const FALSOS = []
    const provas = []
    function checar(nome, cond, detalhe) {
      provas.push({ prova: nome, valido: !!cond, detalhe: detalhe || '' })
      if (!cond) FALSOS.push(nome)
    }
    function limparTestes() {
      for (let i = 0; i < NUMEROS_TESTE.length; i++) {
        try {
          const t = app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])
          if (t) {
            const its = app.findRecordsByFilter(
              'invoice_items',
              `fatura = "${t.id}"`,
              'created',
              50,
              0,
            )
            for (let v = 0; v < its.length; v++) app.delete(its[v])
            app.delete(t)
          }
        } catch (_) {}
      }
    }
    limparTestes() // idempotência

    // clientes REAIS: SP (intra) e UF≠SP (interestadual). invoices.cliente é REQUIRED.
    function clienteIntraSp() {
      const cli = app.findRecordsByFilter('customers', "uf = 'SP'", '-created', 1, 0)
      if (!cli || cli.length === 0) throw new Error('nenhum cliente UF=SP no DB para a prova')
      return cli[0]
    }
    function clienteInterestadual() {
      const cli = app.findRecordsByFilter('customers', "uf != '' && uf != 'SP'", '-created', 1, 0)
      if (!cli || cli.length === 0)
        throw new Error('nenhum cliente interestadual no DB para a prova')
      return cli[0]
    }

    // Espelho da criação de fatura+itens do cron (cron_invoices.js L1325–L1401)
    function criarFaturaDoGrupo(grupo, clienteRec, numero, isLocacaoPura) {
      const col = app.findCollectionByNameOrId('invoices')
      const inv = new Record(col)
      if (isLocacaoPura) inv.set('invoice_tipo_locacao', true)
      inv.set('numero', numero)
      inv.set('cliente', clienteRec.id)
      inv.set('tipo', grupo.tipo)
      inv.set('data_emissao', new Date().toISOString().slice(0, 10))
      inv.set('status', 'Rascunho')
      inv.set('valor', grupo.valor)
      if (grupo.tipo === 'servico') {
        inv.set('valor_servicos', grupo.valor)
        inv.set('valor_produtos', 0)
      } else {
        inv.set('valor_produtos', grupo.valor)
        inv.set('valor_servicos', 0)
      }
      inv.set('custo_total', 0)
      inv.set('margem', 100)
      inv.set('provedor', 'focus_nfe')
      inv.set('contrato_id', '')
      inv.set('observacoes', 'PROVA: fatura de teste do cron de contratos')
      app.save(inv)
      const itCol = app.findCollectionByNameOrId('invoice_items')
      for (let k = 0; k < grupo.items.length; k++) {
        const it = grupo.items[k]
        const qtd = Number(it.quantidade) || 1
        const precoUnit = Number(it.preco) || 0
        const subtotal = Number(it.subtotal) || qtd * precoUnit
        const invItem = new Record(itCol)
        invItem.set('fatura', inv.id)
        invItem.set('nome_item', it.nome || 'Item prova')
        invItem.set('quantidade', qtd)
        invItem.set('preco_unitario', precoUnit)
        invItem.set('subtotal', subtotal)
        // espelho L1393–L1397: só grava se presente — item de locação NÃO tem NCM
        if (it.ncm) invItem.set('ncm', it.ncm)
        if (it.cfop) invItem.set('cfop', it.cfop)
        if (it.lc116) invItem.set('lc116', it.lc116)
        if (it.codigo_municipal) invItem.set('codigo_municipal', it.codigo_municipal)
        invItem.set('aliquota_imposto', 0)
        invItem.set('valor_imposto', 0)
        app.save(invItem)
      }
      return inv
    }
    function itensDaFatura(invId) {
      return app
        .findRecordsByFilter('invoice_items', `fatura = "${invId}"`, 'created', 50, 0)
        .map(function (r) {
          return {
            nome_item: r.getString('nome_item'),
            ncm: r.getString('ncm'),
            cfop: r.getString('cfop'),
            lc116: r.getString('lc116'),
            subtotal: r.getFloat('subtotal'),
          }
        })
    }

    let snapshotRec063 = null
    try {
      const rec = app.findFirstRecordByData('invoices', 'numero', 'REC-063')
      if (rec) {
        snapshotRec063 = {
          id: rec.id,
          numero: rec.getString('numero'),
          status: rec.getString('status'),
          tipo: rec.getString('tipo'),
          nota_divisao: rec.getString('nota_divisao'),
          valor: Math.round((rec.getFloat('valor') || 0) * 100) / 100,
          numero_nfe_oficial: rec.getString('numero_nfe_oficial'),
        }
      }
    } catch (_) {}

    // ================= CENÁRIO A — AGRUPAMENTO + LOCAÇÃO (padrão CON-006) =================
    try {
      const cliSp = clienteIntraSp()
      const cfopLocSp = cronResolverCfopLocacao(cliSp)
      // itens do contrato (itens_json-style), como o cron recebe de validation.items
      const contractItems = [
        {
          tipo_item: 'servico',
          nome: 'Instalação de câmera (14.01)',
          lc116: '14.01',
          codigo_municipal: '010103',
          quantidade: 1,
          preco: 1000.0,
          subtotal: 1000.0,
        },
        {
          tipo_item: 'servico',
          nome: 'Remanejamento de leitor facial (14.06)',
          lc116: '14.06',
          codigo_municipal: '010103',
          quantidade: 1,
          preco: 250.5,
          subtotal: 250.5,
        },
        {
          tipo_item: 'servico',
          nome: 'Serviço sem código LC 116',
          lc116: '',
          quantidade: 1,
          preco: 120.0,
          subtotal: 120.0,
        },
      ]
      const vLocExtra = 800.0 // valor_locacao_mensal > 0 + incluir_servicos_locacao=true
      const serviceItems = contractItems.filter(
        (it) => it && (it.tipo_item === 'servico' || it.tipo === 'servico'),
      )
      // === cron L1245–L1276: agrupamento LC 116 ===
      const gruposSrvCron = cronAgruparServicosPorLc116(serviceItems)
      checar(
        'A.grupos=3',
        gruposSrvCron.length === 3,
        'chaves: ' +
          gruposSrvCron
            .map(function (g) {
              return g.chave
            })
            .join('|'),
      )
      const g1401 = gruposSrvCron.filter(function (g) {
        return g.chave === '14.01'
      })[0]
      const g1406 = gruposSrvCron.filter(function (g) {
        return g.chave === '14.06'
      })[0]
      const gPrinc = gruposSrvCron.filter(function (g) {
        return g.chave === '__PRINCIPAL__'
      })[0]
      checar(
        'A.14.01-so-seus-itens',
        !!g1401 && g1401.itens.length === 1 && g1401.total === 1000.0,
        '',
      )
      checar(
        'A.14.06-so-seus-itens',
        !!g1406 && g1406.itens.length === 1 && g1406.total === 250.5,
        '',
      )
      checar(
        'A.sem-codigo-vai-principal',
        !!gPrinc && gPrinc.itens.length === 1 && gPrinc.total === 120.0,
        'item sem código NÃO quebra grupo: grupo próprio __PRINCIPAL__',
      )
      // groupsToCreate do cron: uma fatura POR grupo de serviço + grupo de locação NF-e
      const groupsToCreate = gruposSrvCron.map(function (g) {
        return { tipo: 'servico', tipoDoc: 'NFS-e', items: g.itens, valor: g.total }
      })
      if (vLocExtra > 0) {
        groupsToCreate.push({
          tipo: 'produto',
          tipoDoc: 'NF-e',
          sufixo: '-PRD',
          items: [
            {
              nome: 'Locação de equipamentos - Ref. prova',
              quantidade: 1,
              preco: vLocExtra,
              subtotal: vLocExtra,
              cfop: cfopLocSp, // CFOP de locação NASCE na origem (RODADA 4)
              invoice_tipo_locacao: true,
            },
          ],
          valor: vLocExtra,
          isLocacaoPura: true,
        })
      }
      checar(
        'A.groupsToCreate=4',
        groupsToCreate.length === 4,
        '2 NFS-e (14.01/14.06) + principal + 1 NF-e locação',
      )
      // === criação real no DB (espelho L1325–L1401) ===
      const invsA = []
      for (let gi = 0; gi < groupsToCreate.length; gi++) {
        const grp = groupsToCreate[gi]
        const numero =
          grp.tipoDoc === 'NF-e'
            ? 'PROVA-CRON-A-PRD'
            : 'PROVA-CRON-A-G' + (gi === 0 ? '1' : gi === 1 ? '2' : 'P')
        invsA.push({
          numero: numero,
          inv: criarFaturaDoGrupo(grp, cliSp, numero, grp.isLocacaoPura === true),
        })
      }
      // mãe de teste referenciando as geradas (cenário de contrato)
      const colInv = app.findCollectionByNameOrId('invoices')
      // (tipoDocumentoFinanceiro 'fatura_mae' vale para produto OU serviço — memória
      // v0.0.730: REC-017 'mista' era mãe mista de aceite; o cron real nunca cria
      // fatura com tipo 'mista' — a mãe é o documento gerador e as filhas têm o tipo)
      const mae = new Record(colInv)
      mae.set('numero', 'PROVA-CRON-A-MAE')
      mae.set('cliente', cliSp.id)
      mae.set('tipo', 'servico')
      mae.set('tipo_documento_financeiro', 'fatura_mae')
      mae.set('status', 'Rascunho')
      mae.set('valor', 2170.5)
      mae.set('margem', 100)
      mae.set('provedor', 'manual')
      mae.set('observacoes', 'PROVA: fatura-mãe de contrato (cenário A)')
      app.save(mae)
      // === leitura de volta do DB e validação ===
      let nfsECount = 0
      let prdFound = null
      for (let ia = 0; ia < invsA.length; ia++) {
        const rec = invsA[ia].inv
        const tipoRec = rec.getString('tipo')
        if (tipoRec === 'servico') {
          nfsECount++
          const itensLidos = itensDaFatura(rec.id)
          const codigos = itensLidos.map(function (it) {
            return cronChaveLc116Servico(it) || '__PRINCIPAL__'
          })
          const chaveGrupo = invsA[ia].numero.endsWith('G1')
            ? '14.01'
            : invsA[ia].numero.endsWith('G2')
              ? '14.06'
              : '__PRINCIPAL__'
          const todosMesmoCodigo = codigos.every(function (c) {
            return c === chaveGrupo
          })
          checar(
            'A.' + invsA[ia].numero + '.itens-so-do-codigo',
            todosMesmoCodigo && itensLidos.length === 1,
            'códigos: ' + codigos.join('|'),
          )
        } else {
          prdFound = rec
        }
      }
      checar('A.tres-grupos-servico', nfsECount === 3, 'NFS-e geradas: ' + nfsECount)
      checar(
        'A.locacao-e-produto-flag-db',
        !!prdFound &&
          prdFound.getString('tipo') === 'produto' &&
          prdFound.getBool('invoice_tipo_locacao') === true &&
          prdFound.getString('numero') === 'PROVA-CRON-A-PRD',
        'flag invoice_tipo_locacao gravado E relido do DB (rodada 5: campo real)',
      )
      // payload NF-e do item de locação pelo espelho da emissão (route_provider_emit)
      const itemLocacaoOrigem = {
        cfop: cfopLocSp,
        invoice_tipo_locacao: true,
        subtotal: vLocExtra,
      }
      const payloadLocSp = itemNfeLocacaoEmit(itemLocacaoOrigem, false, 'SP', 'nao_contribuinte')
      checar(
        'A.payload-locacao-cfop-5658',
        payloadLocSp.cfop === '5658',
        'cfop emitido: ' + payloadLocSp.cfop,
      )
      checar(
        'A.payload-locacao-sem-ncm-cst40',
        payloadLocSp.codigo_ncm === '' && payloadLocSp.icms_situacao_tributaria === '40',
        'NCM vazio + CST 40 (ICMS não incidente) — não mercadoria (SV 31/STF)',
      )
    } catch (errA) {
      checar('A.execucao', false, String(errA))
    }

    // ============ CENÁRIO B — LOCAÇÃO INTERESTADUAL (cliente UF≠SP → 6558) ============
    try {
      const cliMg = clienteInterestadual()
      const ufMg = String(cliMg.getString('uf') || '').toUpperCase()
      const cfopLocMg = cronResolverCfopLocacao(cliMg)
      checar(
        'B.cfop-origem-6558',
        cfopLocMg === '6558',
        'cliente UF=' + ufMg + ' → CFOP de locação na origem: ' + cfopLocMg,
      )
      const grupoB = {
        tipo: 'produto',
        tipoDoc: 'NF-e',
        items: [
          {
            nome: 'Locação de equipamentos - Ref. prova',
            quantidade: 1,
            preco: 800.0,
            subtotal: 800.0,
            cfop: cfopLocMg,
            invoice_tipo_locacao: true,
          },
        ],
        valor: 800.0,
        isLocacaoPura: true,
      }
      const invB = criarFaturaDoGrupo(grupoB, cliMg, 'PROVA-CRON-B-PRD', true)
      checar(
        'B.fatura-flag-db',
        invB.getBool('invoice_tipo_locacao') === true,
        'invoice_tipo_locacao=true gravado e relido (UF=' + ufMg + ')',
      )
      const itensB = itensDaFatura(invB.id)
      checar(
        'B.item-sem-ncm-no-banco',
        itensB.length === 1 && (itensB[0].ncm || '') === '' && (itensB[0].cfop || '') === '6558',
        'item gravado: cfop=' +
          (itensB[0] && itensB[0].cfop) +
          ' ncm="' +
          (itensB[0] && itensB[0].ncm) +
          '"',
      )
      const payloadB = itemNfeLocacaoEmit(
        { cfop: '6558', invoice_tipo_locacao: true, subtotal: 800.0 },
        true,
        ufMg,
        'nao_contribuinte',
      )
      checar(
        'B.payload-6558-cst40-sem-ncm',
        payloadB.cfop === '6558' &&
          payloadB.codigo_ncm === '' &&
          payloadB.icms_situacao_tributaria === '40' &&
          payloadB.aliquota_icms === undefined,
        'interestadual: 6558, sem NCM, CST 40, sem alíquota (locação nunca incide)',
      )
    } catch (errB) {
      checar('B.execucao', false, String(errB))
    }

    // ========== CENÁRIO C — CÓDIGO ÚNICO: AGRUPAMENTO INATIVO (regressão) ==========
    try {
      const cliSp2 = clienteIntraSp()
      const serviceItemsC = [
        {
          tipo_item: 'servico',
          nome: 'Instalação de câmera única',
          lc116: '14.01',
          quantidade: 1,
          preco: 700.0,
          subtotal: 700.0,
        },
      ]
      const gruposC = cronAgruparServicosPorLc116(serviceItemsC)
      checar(
        'C.agrupamento-inativo-1-grupo',
        gruposC.length === 1 && gruposC[0].chave === '14.01' && gruposC[0].total === 700.0,
        'código único → 1 grupo → caminho original de bloco único (1 NFS-e)',
      )
      const invC = criarFaturaDoGrupo(
        { tipo: 'servico', tipoDoc: 'NFS-e', items: gruposC[0].itens, valor: gruposC[0].total },
        cliSp2,
        'PROVA-CRON-C-NFSE',
        false,
      )
      const itensC = itensDaFatura(invC.id)
      checar(
        'C.1-nfse-itens-e-total-preservados',
        itensC.length === 1 && itensC[0].lc116 === '14.01' && itensC[0].subtotal === 700.0,
        '',
      )
      // payload simulado da NFS-e única (validador das provas LC 116)
      const payloadC = {
        documento: 'nfse',
        simulado: true,
        numero_filha: 'PROVA-CRON-C-NFSE',
        codigo_lc116: gruposC[0].chave,
        valor_total: gruposC[0].total.toFixed(2),
      }
      checar(
        'C.payload-valido',
        payloadC.documento === 'nfse' &&
          payloadC.codigo_lc116 === '14.01' &&
          payloadC.valor_total === '700.00',
        JSON.stringify(payloadC),
      )
    } catch (errC) {
      checar('C.execucao', false, String(errC))
    }

    // ==== CENÁRIO D — NÃO-REGRESSÃO: MÃE UNIPARTIDA REAL REC-063 INTOCADA ====
    try {
      if (!snapshotRec063) {
        checar('D.rec063-localizada', false, 'REC-063 não encontrada no banco real')
      } else {
        checar(
          'D.rec063-perfil-unipartida-aceite',
          snapshotRec063.tipo === 'produto' &&
            Number(snapshotRec063.valor.toFixed ? snapshotRec063.valor : snapshotRec063.valor) > 0,
          'numero=' +
            snapshotRec063.numero +
            ' tipo=' +
            snapshotRec063.tipo +
            ' divisao=' +
            snapshotRec063.nota_divisao +
            ' status=' +
            snapshotRec063.status +
            ' valor=' +
            snapshotRec063.valor,
        )
        // (rodada 5: REC-063 TEM uma filha REAL — REC-067, recebível de carteira 'Paga'
        // criado 2026-11-18, legítimo. A checagem correta é ZERO FILHAS DE TESTE:
        // nenhuma com numero de teste ou criada pela prova — o banco real fica intacto)
        const filhasRec063 = app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${snapshotRec063.id}"`,
          '-created',
          50,
          0,
        )
        let filhasTeste = 0
        for (let fi = 0; fi < filhasRec063.length; fi++) {
          const numFi = filhasRec063[fi].getString('numero') || ''
          if (numFi.indexOf('PROVA') === 0) filhasTeste++
        }
        checar(
          'D.rec063-sem-filhas-teste',
          filhasTeste === 0,
          'filhas reais de REC-063: ' +
            filhasRec063.length +
            ' (REC-067 etc.) — filhas de teste: ' +
            filhasTeste,
        )
        const recDepois = app.findFirstRecordByData('invoices', 'numero', 'REC-063')
        // MESMOS campos do snapshot (snapshot tem 'numero' — sem ele a comparação
        // JSON.stringify nunca bate e a prova falha sempre)
        const depois = {
          id: recDepois.id,
          numero: recDepois.getString('numero'),
          status: recDepois.getString('status'),
          tipo: recDepois.getString('tipo'),
          nota_divisao: recDepois.getString('nota_divisao'),
          valor: Math.round((recDepois.getFloat('valor') || 0) * 100) / 100,
          numero_nfe_oficial: recDepois.getString('numero_nfe_oficial'),
        }
        checar(
          'D.rec063-intocada',
          JSON.stringify(depois) === JSON.stringify(snapshotRec063),
          'snapshot antes/fim idêntico',
        )
      }
    } catch (errD) {
      checar('D.execucao', false, String(errD))
    }

    // ============================ LIMPEZA FINAL (zero lixo) ============================
    limparTestes()
    let residuos = 0
    for (let i = 0; i < NUMEROS_TESTE.length; i++) {
      try {
        if (app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])) residuos++
      } catch (_) {}
    }
    checar('zero-lixo', residuos === 0, 'faturas/itens de teste remanescentes: ' + residuos)

    const valido = FALSOS.length === 0
    // ===== Resultado COMPACTADO (rodada 5): < 4500 chars para caber no max 5000 =====
    // Só o essencial por prova: nome + pass/fail; detalhe completo APENAS em falha
    // (o apply falha com o erro exato quando valido=false, então a falha nunca se perde).
    const provasCompactas = []
    for (let p = 0; p < provas.length; p++) {
      const pr = provas[p]
      if (pr.valido) {
        provasCompactas.push(pr.prova)
      } else {
        provasCompactas.push(pr.prova + ' [FALHA: ' + pr.detalhe + ']')
      }
    }
    const resultado = {
      valido: valido,
      quando: new Date().toISOString(),
      mig: '1786695118011 r5 v0.0.738',
      escopo:
        'cron v0.0.737: agrupamento LC116 (cron_invoices L644-681/L1241-1276) + CFOP locação origem (L689-696/L1112-1116) + item locação na emissão (route_provider_emit L2714-2768) + flag real invoice_tipo_locacao (r5)',
      cenarios: {
        A: '14.01 e 14.06 em NFS-e separadas (1 por código, itens/total próprios); item sem código → grupo __PRINCIPAL__ próprio; locação CON-006 nasce como fatura PRODUTO NF-e com CFOP na origem e flag invoice_tipo_locacao=true gravado+relido do DB',
        B: 'cliente UF≠SP → CFOP 6558 na origem; NF-e modelo 55, SEM NCM, CST 40, sem alíquota interestadual',
        C: 'código único → agrupamento inativo → 1 NFS-e pelo caminho original (itens e total preservados)',
        D: 'mãe unipartida de aceite REC-063 (produto) INTOCADA (snapshot antes/fim idêntico, zero filhas de teste)',
      },
      provas: provasCompactas,
      falhas: FALSOS,
      residuos_finais: residuos,
      escrita_perm: 'company_settings.texto_padrao_observacoes.' + CHAVE,
    }

    // ===== Persistência do resultado — única escrita permanente, idempotente =====
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!cs) throw new Error('PROVA FALHOU: company_settings singleton não encontrado')
    let obs = {}
    try {
      const raw = cs.getString('texto_padrao_observacoes')
      if (raw && raw.trim() !== '') {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obs = parsed
      }
    } catch (_) {}
    obs[CHAVE] = JSON.stringify(resultado)
    const serializado = JSON.stringify(obs)
    if (serializado.length > 4900) {
      // Defesa do max 5000 do campo: descarta provas antigas (mais recentes têm prioridade)
      const chavesProva = Object.keys(obs).filter(function (k) {
        return k.indexOf('prova') === 0 && k !== CHAVE
      })
      for (let c = 0; c < chavesProva.length && serializado.length > 4900; c++) {
        delete obs[chavesProva[c]]
        obs[CHAVE] = JSON.stringify(resultado)
      }
    }
    cs.set('texto_padrao_observacoes', JSON.stringify(obs))
    app.save(cs)

    if (!valido) {
      let detalhesFalhas = ''
      for (let f = 0; f < FALSOS.length; f++) {
        let det = ''
        for (let t = 0; t < provas.length; t++) {
          if (provas[t].prova === FALSOS[f] && provas[t].detalhe) det = provas[t].detalhe
        }
        detalhesFalhas += (f > 0 ? ', ' : '') + FALSOS[f] + (det ? ' [' + det + ']' : '')
      }
      throw new Error('[PROVA_CRON_LC116_LOCACAO] FALHOU: ' + detalhesFalhas)
    }
  },
  (app) => {
    // down: idempotente — garante limpeza dos registros de teste; a chave de prova permanece
    const NUMEROS_TESTE = [
      'PROVA-CRON-A-MAE',
      'PROVA-CRON-A-G1',
      'PROVA-CRON-A-G2',
      'PROVA-CRON-A-GP',
      'PROVA-CRON-A-PRD',
      'PROVA-CRON-B-PRD',
      'PROVA-CRON-C-NFSE',
    ]
    for (let i = 0; i < NUMEROS_TESTE.length; i++) {
      try {
        const t = app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])
        if (t) {
          const its = app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${t.id}"`,
            'created',
            50,
            0,
          )
          for (let v = 0; v < its.length; v++) app.delete(its[v])
          app.delete(t)
        }
      } catch (_) {}
    }
  },
)
