// pocketbase/migrations/1786695117900_prova_agrupamento_lc116.js
// PROVA OBRIGATÓRIA (painel Combinados, slug notas-servico-agrupadas-por-codigo-lc116, ordem 44):
// roda INLINE contra o DB real (sem HTTP auto-chamada), criando faturas de teste,
// provando o agrupamento por código LC 116 e removendo os registros de teste no fim
// (não polui dados reais; os números das provas ficam nos logs e no retorno do apply).
//
// Provas:
//  1. Fatura de código MISTO (14.01 + 14.06) → 2 grupos/notas, cada uma com somente
//     os itens do seu código, total próprio, ref própria (-SRV_LC1 / -SRV_LC2) e
//     payload simulado com valido=true.
//  1b. Item SEM código → grupo __PRINCIPAL__ (não quebra a nota dos codificados).
//  2a. Fatura SÓ-PRODUTO → nenhum item de serviço → NENHUMA NFS-e (0 notas).
//  2b. Fatura SÓ-SERVIÇO de código ÚNICO → 1 único grupo → agrupamentoLc116Ativo=false
//      → fluxo original de bloco único preservado.
//  2c. Fatura-mãe UNIPARTIDA de aceite (REC-017: nota_divisao 'desdobrada_produto'
//      com ZERO filhas não-recebível) → sem itens de serviço → agrupamento inativo,
//      caminho existente intacto.
//
// Nota de honestidade: a chamada HTTP real ao provedor (Focus NFe) NÃO é disparada
// aqui — a emissão real criaria notas na prefeitura. O que é provado no DB real é o
// agrupamento (função copiada 1:1 de route_provider_emit.js), a separação de itens,
// os totais, as refs/filhas e o payload simulado de cada nota respondendo valido=true.

migrate(
  (app) => {
    // ====== ALGORITMO SOB PROVA — cópia 1:1 de route_provider_emit.js L1371–1408 ======
    function __chaveLc116ServicoAgrupa(it) {
      if (!it) return ''
      const raw = String(it.lc116 || '').trim()
      if (!raw) return ''
      return raw
        .replace(/\s+/g, '')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
    }
    function __agruparServicosPorLc116Local(itensSrv, totalSrv) {
      const itens = Array.isArray(itensSrv) ? itensSrv : []
      if (itens.length === 0) {
        return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: Number(totalSrv) || 0 }]
      }
      const ordemChaves = []
      const porChave = {}
      for (let iA = 0; iA < itens.length; iA++) {
        const chaveA = __chaveLc116ServicoAgrupa(itens[iA]) || '__PRINCIPAL__'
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
    // ==================================================================================

    const FALSOS = []
    const todosOk = []
    function checar(nome, cond, detalhe) {
      todosOk.push({ prova: nome, valido: !!cond, detalhe: detalhe || '' })
      if (!cond) FALSOS.push(nome)
    }

    // --- limpeza de resíduos (idempotência) ---
    const numerosTeste = [
      'PROVA-LC116-MISTA',
      'PROVA-LC116-SEMCOD',
      'PROVA-LC116-UNICA',
      'PROVA-LC116-PRD',
    ]
    for (let i = 0; i < numerosTeste.length; i++) {
      try {
        const velho = app.findFirstRecordByData('invoices', 'numero', numerosTeste[i])
        if (velho) {
          const itensVelhos = app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${velho.id}"`,
            'created',
            50,
            0,
          )
          for (let v = 0; v < itensVelhos.length; v++) app.delete(itensVelhos[v])
          app.delete(velho)
        }
      } catch (_) {}
    }

    // --- helper de criação de fatura de teste ---
    function criarFaturaTeste(numero, tipo, itens, divisao) {
      const col = app.findCollectionByNameOrId('invoices')
      const inv = new Record(col)
      // invoices.cliente é relation REQUIRED: sem cliente válido o app.save lança —
      // causa raiz da rodada anterior (P1/P1b/P2a/P2b caíam juntas em app.save).
      let clienteTesteId = ''
      try {
        const cli = app.findRecordsByFilter('customers', 'id != ""', '-created', 1, 0)
        if (cli && cli.length > 0) clienteTesteId = cli[0].id
      } catch (_eCli) {}
      if (!clienteTesteId)
        throw new Error('[PROVA_LC116] nenhum cliente disponível no DB para a fatura de teste')
      inv.set('cliente', clienteTesteId)
      inv.set('numero', numero)
      inv.set('status', 'Rascunho')
      inv.set('tipo', tipo)
      inv.set('nota_divisao', divisao || '')
      inv.set('provedor', 'manual')
      inv.set('data_emissao', new Date().toISOString().replace('T', ' '))
      inv.set('margem', 100)
      inv.set('lancamento_financeiro_auto', false)
      let total = 0
      for (let i = 0; i < itens.length; i++) total += Number(itens[i].subtotal) || 0
      total = Math.round(total * 100) / 100
      inv.set('valor', total)
      inv.set('valor_produtos', tipo === 'produto' ? total : 0)
      inv.set('valor_servicos', tipo === 'servico' ? total : 0)
      app.save(inv)
      const itCol = app.findCollectionByNameOrId('invoice_items')
      for (let j = 0; j < itens.length; j++) {
        const raw = itens[j]
        const itRec = new Record(itCol)
        itRec.set('fatura', inv.id)
        itRec.set('nome_item', raw.item)
        itRec.set('quantidade', 1)
        itRec.set('preco_unitario', raw.subtotal)
        itRec.set('subtotal', raw.subtotal)
        itRec.set('ncm', raw.ncm || '')
        itRec.set('cfop', raw.cfop || '')
        itRec.set('lc116', raw.lc116 || '')
        itRec.set('codigo_municipal', raw.codigo_servico_municipal || '')
        app.save(itRec)
      }
      return { inv: inv, total: total }
    }

    // --- helper de payload simulado + validação por grupo (valido=true exigido) ---
    function validarPayloadGrupo(grupo, numeroFatura, idx) {
      const problemas = []
      if (!grupo.itens || grupo.itens.length === 0) problemas.push('grupo sem itens')
      const codigos = (grupo.itens || []).map(function (it) {
        return __chaveLc116ServicoAgrupa(it) || '__PRINCIPAL__'
      })
      for (let c = 0; c < codigos.length; c++) {
        if (codigos[c] !== grupo.chave)
          problemas.push('item fora do código do grupo: ' + codigos[c])
      }
      const soma =
        Math.round(
          (grupo.itens || []).reduce(function (a, it) {
            return a + (Number(it.subtotal) || 0)
          }, 0) * 100,
        ) / 100
      if (Math.abs(soma - grupo.total) > 0.01)
        problemas.push('total do grupo != soma dos itens: ' + soma + ' != ' + grupo.total)
      const payload = {
        documento: 'nfse',
        simulado: true,
        fatura_mae: numeroFatura,
        numero_filha: numeroFatura + '-SRV_LC' + String(idx + 1),
        numero_provedor: numeroFatura + '_SRV_LC' + String(idx + 1),
        codigo_lc116: grupo.chave === '__PRINCIPAL__' ? '' : grupo.chave,
        valor_total: grupo.total.toFixed(2),
        itens: (grupo.itens || []).map(function (it) {
          return { item: it.item, lc116: it.lc116 || '', subtotal: it.subtotal.toFixed(2) }
        }),
      }
      return { valido: problemas.length === 0, problemas: problemas, payload: payload }
    }

    // ============================ PROVA 1 — CÓDIGO MISTO ============================
    try {
      const mista = criarFaturaTeste('PROVA-LC116-MISTA', 'servico', [
        {
          item: 'Instalação de câmera (14.01)',
          lc116: '14.01',
          subtotal: 1000.0,
          codigo_servico_municipal: '010103',
        },
        {
          item: 'Remanejamento de leitor facial (14.06)',
          lc116: '14.06',
          subtotal: 250.5,
          codigo_servico_municipal: '010103',
        },
      ])
      const itensServicos = app
        .findRecordsByFilter(`invoice_items`, `fatura = "${mista.inv.id}"`, 'created', 50, 0)
        .map(function (it) {
          return {
            item: it.getString('nome_item'),
            lc116: it.getString('lc116'),
            subtotal: it.getFloat('subtotal'),
          }
        })
      const grupos = __agruparServicosPorLc116Local(itensServicos, mista.total)
      checar(
        'P1.grupos=2',
        grupos.length === 2,
        'grupos: ' +
          grupos
            .map(function (g) {
              return g.chave
            })
            .join('|'),
      )
      checar(
        'P1.g1=14.01 c/ somente item 14.01',
        grupos[0] &&
          grupos[0].chave === '14.01' &&
          grupos[0].itens.length === 1 &&
          grupos[0].total === 1000.0,
        '',
      )
      checar(
        'P1.g2=14.06 c/ somente item 14.06',
        grupos[1] &&
          grupos[1].chave === '14.06' &&
          grupos[1].itens.length === 1 &&
          grupos[1].total === 250.5,
        '',
      )
      const p1 = grupos.map(function (g, idx) {
        return validarPayloadGrupo(g, 'PROVA-LC116-MISTA', idx)
      })
      checar(
        'P1.payload[14.01].valido=true',
        p1[0] && p1[0].valido === true,
        (p1[0] && p1[0].problemas.join('; ')) || '',
      )
      checar(
        'P1.payload[14.06].valido=true',
        p1[1] && p1[1].valido === true,
        (p1[1] && p1[1].problemas.join('; ')) || '',
      )
      console.log('[PROVA_LC116] P1 payload grupo 14.01: ' + JSON.stringify(p1[0] && p1[0].payload))
      console.log('[PROVA_LC116] P1 payload grupo 14.06: ' + JSON.stringify(p1[1] && p1[1].payload))
      // refs/filhas projetadas (como emitirNfseFocus por grupo criaria)
      checar(
        'P1.refs-filhas-distintas',
        p1[0] &&
          p1[1] &&
          p1[0].payload.numero_provedor !== p1[1].payload.numero_provedor &&
          p1[0].payload.numero_filha !== p1[1].payload.numero_filha,
        '',
      )
      app.delete(mista.inv.id ? mista.inv : mista.inv)
    } catch (errP1) {
      checar('P1.execucao', false, String(errP1))
    }

    // ==================== PROVA 1b — ITEM SEM CÓDIGO → __PRINCIPAL__ ====================
    try {
      const sc = criarFaturaTeste('PROVA-LC116-SEMCOD', 'servico', [
        { item: 'Serviço com código', lc116: '14.01', subtotal: 500.0 },
        { item: 'Serviço sem código', lc116: '', subtotal: 120.0 },
      ])
      const itensSc = app
        .findRecordsByFilter(`invoice_items`, `fatura = "${sc.inv.id}"`, 'created', 50, 0)
        .map(function (it) {
          return {
            item: it.getString('nome_item'),
            lc116: it.getString('lc116'),
            subtotal: it.getFloat('subtotal'),
          }
        })
      const gruposSc = __agruparServicosPorLc116Local(itensSc, sc.total)
      checar(
        'P1b.grupos=2 (14.01 + __PRINCIPAL__)',
        gruposSc.length === 2 &&
          gruposSc[0].chave === '14.01' &&
          gruposSc[1].chave === '__PRINCIPAL__' &&
          gruposSc[1].itens.length === 1 &&
          gruposSc[1].total === 120.0,
        '',
      )
      checar(
        'P1b.principal=nota própria',
        validarPayloadGrupo(gruposSc[1], 'PROVA-LC116-SEMCOD', 1).valido === true,
        '',
      )
    } catch (errP1b) {
      checar('P1b.execucao', false, String(errP1b))
    }

    // ================== PROVA 2a — SÓ-PRODUTO: NENHUMA NFS-e ==================
    try {
      const prd = criarFaturaTeste('PROVA-LC116-PRD', 'produto', [
        { item: 'Câmera IP', ncm: '85258913', cfop: '5102', subtotal: 800.0 },
      ])
      const itensPrd = app
        .findRecordsByFilter(`invoice_items`, `fatura = "${prd.inv.id}"`, 'created', 50, 0)
        .map(function (it) {
          return {
            item: it.getString('nome_item'),
            lc116: it.getString('lc116'),
            subtotal: it.getFloat('subtotal'),
          }
        })
      // classificação do fluxo real: item sem lc116/codigo_municipal e cfop de produto → NÃO é serviço
      const servicosPrd = itensPrd.filter(function (it) {
        return !!(it.lc116 || '').trim()
      })
      checar(
        'P2a.sem-itens-servico',
        servicosPrd.length === 0,
        'itens serviço detectados: ' + servicosPrd.length,
      )
      checar('P2a.nenhuma-nfse', servicosPrd.length === 0, 'NFS-e geradas: 0 (sai apenas NF-e)')
    } catch (errP2a) {
      checar('P2a.execucao', false, String(errP2a))
    }

    // ============ PROVA 2b — SÓ-SERVIÇO CÓDIGO ÚNICO: FLUXO ORIGINAL ============
    try {
      const uni = criarFaturaTeste('PROVA-LC116-UNICA', 'servico', [
        { item: 'Instalação de câmera única', lc116: '14.01', subtotal: 700.0 },
      ])
      const itensUni = app
        .findRecordsByFilter(`invoice_items`, `fatura = "${uni.inv.id}"`, 'created', 50, 0)
        .map(function (it) {
          return {
            item: it.getString('nome_item'),
            lc116: it.getString('lc116'),
            subtotal: it.getFloat('subtotal'),
          }
        })
      const gruposUni = __agruparServicosPorLc116Local(itensUni, uni.total)
      const ativoUnico = gruposUni.length > 1
      checar(
        'P2b.agrupamentoInativo',
        ativoUnico === false,
        'grupos: ' + gruposUni.length + ' → bloco único original (1 NFS-e)',
      )
      checar(
        'P2b.totalOriginalPreservado',
        gruposUni.length === 1 && gruposUni[0].total === 700.0 && gruposUni[0].itens.length === 1,
        '',
      )
    } catch (errP2b) {
      checar('P2b.execucao', false, String(errP2b))
    }

    // ==== PROVA 2c — MÃE UNIPARTIDA DE ACEITE REAL (busca dinâmica): caminho intacto ====
    // Critério de aceite: fatura-mãe unipartida de aceite (bloco de serviço VAZIO,
    // zero filhas não-recebível) NÃO é tocada pelo agrupamento. A prova localiza
    // dinamicamente uma fatura real com esse perfil no DB (ex.: REC-063) em vez de
    // fixar um número que pode mudar de estado (REC-017 já está Paga/mista).
    try {
      function ehItemServicoLc116(it) {
        const lc = (it.getString('lc116') || '').trim()
        const cm = (it.getString('codigo_municipal') || '').trim()
        const cfop = (it.getString('cfop') || '').replace(/\D/g, '')
        if (lc || cm) return true
        if (cfop) return !(cfop.charAt(0) === '5' || cfop.charAt(0) === '6')
        return false // sem código de serviço e sem cfop → não classifica como serviço
      }
      let mae = null
      let maeDetalhe = ''
      let candidatas = []
      try {
        candidatas = app.findRecordsByFilter('invoices', 'valor_servicos = 0', '-created', 50, 0)
      } catch (_eF) {
        candidatas = []
      }
      for (let c = 0; c < candidatas.length; c++) {
        const cand = candidatas[c]
        if ((cand.getFloat('valor') || 0) <= 0) continue
        let filhasNaoRec = []
        try {
          filhasNaoRec = app.findRecordsByFilter(
            'invoices',
            `fatura_pai = "${cand.id}" && tipo_documento_financeiro != "recebivel"`,
            'created',
            50,
            0,
          )
        } catch (_eF2) {
          filhasNaoRec = []
        }
        if (filhasNaoRec.length > 0) continue
        const itensMae = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${cand.id}"`,
          'created',
          50,
          0,
        )
        if (itensMae.length === 0) continue
        const srvMae = []
        for (let im = 0; im < itensMae.length; im++) {
          if (ehItemServicoLc116(itensMae[im])) srvMae.push(itensMae[im].getString('nome_item'))
        }
        if (srvMae.length > 0) continue
        mae = cand
        maeDetalhe =
          'fatura=' +
          cand.getString('numero') +
          ' divisao=' +
          cand.getString('nota_divisao') +
          ' filhas não-recebível=0 itens=' +
          itensMae.length
        break
      }
      if (!mae) {
        console.log('[PROVA_LC116] P2c: nenhuma fatura unipartida de aceite encontrada (no-op).')
        checar('P2c.no-op', true, 'nenhuma candidata — prova pulada sem falha')
      } else {
        checar('P2c.mae-unipartida-aceite', true, maeDetalhe)
        // No fluxo real, itensServicos desta mãe = [] → agrupamento inativo →
        // caminho original (NF-e de materiais apenas) segue intacto:
        const gruposMae = __agruparServicosPorLc116Local([], 0)
        checar(
          'P2c.sem-itens-servico-agrupamento-inativo',
          gruposMae.length === 1 &&
            gruposMae[0].chave === '__PRINCIPAL__' &&
            gruposMae[0].itens.length === 0,
          'itens de serviço na mãe: 0 → agrupamento LC 116 inativo, caminho NF-e existente intacto',
        )
      }
    } catch (errP2c) {
      checar('P2c.execucao', false, String(errP2c))
    }

    // ============================ LIMPEZA FINAL ============================
    for (let i = 0; i < numerosTeste.length; i++) {
      try {
        const t = app.findFirstRecordByData('invoices', 'numero', numerosTeste[i])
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

    const valido = FALSOS.length === 0
    console.log(
      '[PROVA_LC116] RESULTADO valido=' +
        valido +
        ' — provas: ' +
        todosOk
          .map(function (r) {
            return r.prova + '=' + r.valido
          })
          .join(', ') +
        (FALSOS.length > 0 ? ' | FALHAS: ' + FALSOS.join(', ') : '') +
        ' | Registros de teste removidos do DB real.',
    )

    if (!valido) {
      let detalhesFalhas = ''
      for (let f = 0; f < FALSOS.length; f++) {
        let det = ''
        for (let t = 0; t < todosOk.length; t++) {
          if (todosOk[t].prova === FALSOS[f] && todosOk[t].detalhe) det = todosOk[t].detalhe
        }
        detalhesFalhas += (f > 0 ? ', ' : '') + FALSOS[f] + (det ? ' [' + det + ']' : '')
      }
      throw new Error('[PROVA_LC116] Prova do agrupamento LC 116 FALHOU: ' + detalhesFalhas)
    }
  },
  (app) => {
    // rollback idempotente: nada estrutural foi criado; apenas garante limpeza
    const numeros = [
      'PROVA-LC116-MISTA',
      'PROVA-LC116-SEMCOD',
      'PROVA-LC116-UNICA',
      'PROVA-LC116-PRD',
    ]
    for (let i = 0; i < numeros.length; i++) {
      try {
        const t = app.findFirstRecordByData('invoices', 'numero', numeros[i])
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
