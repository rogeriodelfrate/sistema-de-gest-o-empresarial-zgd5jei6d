// =====================================================================
// lib_simulacao_emissao.js — BATERIA DE SIMULAÇÃO PERMANENTE (Peça 2)
// =====================================================================
// Prova executável, a qualquer momento e pré-deploy, de que a emissão de
// contratos recorrentes compõe as notas corretamente. Regras materializadas:
//   1) O VALOR TOTAL do contrato manda — componentes (manutenção, locação)
//      compõem esse total (negociação vence regra de cálculo);
//   2) Caso-mestre CON-006: NFS-e manutenção R$ 1.090 (LC 116 14.01) +
//      NF-e locação R$ 110 (CFOP 5949/6949) = R$ 1.200;
//   3) Trava fail-fast: soma != valor_mensal ⇒ BLOQUEADO_SOMA_DIVERGENTE,
//      nada criado, nada transmitido.
//
// A simulação é PURA: recebe objetos contrato/item EM MEMÓRIA, chama as
// funções da LIB UNIFICADA (lib_emissao_contratos_rec — rescale,
// resolverCfop, travarSoma; deref por require `${__hooks}` inline com
// fallback globalThis, v0.0.942) e valida o resultado. NÃO grava records,
// NÃO chama Focus, NÃO transmite.
//
// A COMPOSIÇÃO aqui é espelho estrito (leitura, não cópia executável) da
// rotina manual run-routine (caminho real — cron agendado segue PAUSADO):
// cron_invoices.js branch else L6142+ (itens → grupos, bloco
// incluir_servicos_locacao com rescale + NF-e -PRD + trava) e branch
// isLocacao L6071+ (locação pura / mista -SRV + -PRD).
//
// Cada cenário retorna { nome, ok, esperado, obtido, detalhe }. Toda execução
// loga [SIM_EMISSAO] por cenário (stream de hooks).
// JSVM: funções top-level aqui são ok (padrão lib_rateio_frete); dentro de
// callbacks routerAdd/cronAdd não há declaração top-level.
// =====================================================================

function simRound2(v) {
  return Math.round((Number(v) || 0) * 100) / 100
}

// Cliente "mock" só com o que resolverCfopLocacao lê (getString('uf')).
function simMockCliente(uf) {
  return {
    getString: function (campo) {
      return campo === 'uf' ? String(uf || 'SP') : ''
    },
  }
}

function simFmtMoeda(v) {
  return simRound2(v).toFixed(2)
}

// ---- COMPOSIÇÃO PURA (espelho da rotina manual run-routine) ----
// Retorna { groups: [...], bloqueio: null|{bloqueado,...} }.
function simComporGrupos(contrato, lib) {
  const c = contrato || {}
  const vMensal = simRound2(c.valor_mensal)
  const itens = Array.isArray(c.itens) ? c.itens : []
  const contractItems = itens.filter(function (it) {
    return it && it.cobrar_mensalmente !== false && it.informativo !== true
  })
  let serviceItems = contractItems.filter(function (it) {
    return it && (it.tipo_item === 'servico' || it.tipo === 'servico')
  })
  let productItems = contractItems.filter(function (it) {
    return it && (it.tipo_item === 'produto' || it.tipo === 'produto')
  })
  if (serviceItems.length === 0 && productItems.length === 0 && contractItems.length > 0) {
    if (c.documento_fiscal_tipo === 'nfe') {
      productItems = contractItems
    } else {
      serviceItems = contractItems
    }
  }

  const isLocacao = c.is_locacao === true
  const groups = []
  const cfopLoc = lib.resolverCfopLocacao
    ? lib.resolverCfopLocacao(simMockCliente(c.uf_cliente))
    : '5949'

  // ---- branch isLocacao (cron_invoices.js L6071+, cópia run-routine) ----
  if (isLocacao) {
    const vLocacao = simRound2(c.valor_locacao_mensal)
    const vBase = vLocacao > 0 ? vLocacao : vMensal
    const temManutencao = serviceItems.length > 0
    if (temManutencao && vBase > 0) {
      const vServManut = simRound2(Math.max(vMensal - vLocacao, 0))
      if (vServManut > 0) {
        const itSrvRef = serviceItems[0] || {}
        groups.push({
          tipo: 'servico',
          tipoDoc: 'NFS-e',
          sufixo: '-SRV',
          items: [
            {
              nome: String(itSrvRef.nome || 'Serviços de manutenção'),
              quantidade: 1,
              preco: vServManut,
              subtotal: vServManut,
              lc116: String(itSrvRef.lc116 || '').trim(),
              codigo_municipal: String(itSrvRef.codigo_municipal || '').trim(),
              cnae: String(itSrvRef.cnae || '').trim(),
            },
          ],
          valor: vServManut,
        })
      }
      // Espelho estrito: nesta sub-branch da cópia viva o item -PRD nasce SEM
      // cfop na origem (isLocacaoPura=true a isenta da trava NCM/CFOP).
      groups.push({
        tipo: 'produto',
        tipoDoc: 'NF-e',
        sufixo: '-PRD',
        items: [
          {
            nome: 'Locação de equipamentos',
            quantidade: 1,
            preco: vLocacao,
            subtotal: vLocacao,
          },
        ],
        valor: vLocacao,
        isLocacaoPura: true,
      })
    } else {
      groups.push({
        tipo: 'produto',
        tipoDoc: 'NF-e',
        sufixo: vLocacao > 0 ? '-PRD' : undefined,
        items: [
          {
            nome: 'Locação de equipamentos',
            quantidade: 1,
            preco: vBase,
            subtotal: vBase,
            cfop: cfopLoc,
          },
        ],
        valor: vBase,
        isLocacaoPura: true,
      })
    }
    return { groups: groups, bloqueio: null, vServAlvo: 0, vLocExtra: 0 }
  }

  // ---- branch else (caminho real do CON-006): itens → grupos ----
  if (serviceItems.length > 0) {
    const valServ = serviceItems.reduce(function (acc, it) {
      return acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
    }, 0)
    groups.push({
      tipo: 'servico',
      tipoDoc: 'NFS-e',
      items: serviceItems,
      valor: simRound2(valServ),
    })
  }
  if (productItems.length > 0) {
    const valProd = productItems.reduce(function (acc, it) {
      return acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
    }, 0)
    groups.push({
      tipo: 'produto',
      tipoDoc: 'NF-e',
      items: productItems,
      valor: simRound2(valProd),
    })
  }

  // ---- bloco incluir_servicos_locacao (rescale + NF-e -PRD + TRAVA) ----
  // Chamadas à LIB UNIFICADA — exatamente as mesmas funções que o cron e a
  // rotina manual deref de globalThis.__libEmissaoContratosRec.
  const incluirLocExtra = c.incluir_servicos_locacao === true
  const vLocExtra = incluirLocExtra ? simRound2(c.valor_locacao_mensal) : 0
  if (incluirLocExtra && vLocExtra > 0) {
    let vServAlvo = 0
    if (!lib.rescaleServicosParaLocacao) {
      return {
        groups: groups,
        bloqueio: null,
        erro: 'rescaleServicosParaLocacao ausente na lib unificada',
      }
    }
    const rRescale = lib.rescaleServicosParaLocacao(groups, vMensal, vLocExtra)
    vServAlvo = rRescale && rRescale.vServAlvo ? rRescale.vServAlvo : 0
    groups.push({
      tipo: 'produto',
      tipoDoc: 'NF-e',
      sufixo: '-PRD',
      items: [
        {
          nome: 'Locação de equipamentos',
          quantidade: 1,
          preco: vLocExtra,
          subtotal: vLocExtra,
          cfop: cfopLoc,
          is_locacao: true,
        },
      ],
      valor: vLocExtra,
      isLocacaoPura: true,
    })
    if (!lib.travarSoma) {
      return { groups: groups, bloqueio: null, erro: 'travarSoma ausente na lib unificada' }
    }
    const rTrava = lib.travarSoma(groups, vMensal, {
      contrato_id: String(c.id || ''),
      numero: String(c.numero || ''),
      nome: String(c.nome || ''),
      vServAlvo: vServAlvo,
      vLocExtra: vLocExtra,
    })
    if (rTrava && rTrava.bloqueado) {
      return { groups: groups, bloqueio: rTrava, vServAlvo: vServAlvo, vLocExtra: vLocExtra }
    }
    return { groups: groups, bloqueio: null, vServAlvo: vServAlvo, vLocExtra: vLocExtra }
  }

  return { groups: groups, bloqueio: null, vServAlvo: 0, vLocExtra: 0 }
}

// ---- SIMULAÇÃO DE UM CONTRATO (pura) ----
// v0.0.942: deref da lib de emissão com require inline + fallback globalThis
// (JSVM: handler isolado não enxerga globais top-level de outros arquivos —
// dentro do cron, o fallback globalThis puro falhava aqui também).
function simularEmissaoContrato(contrato, libEmissao) {
  let lib = libEmissao || null
  if (!lib) {
    try {
      if (typeof require === 'function' && typeof __hooks === 'string' && __hooks) {
        const modSim = require(__hooks + '/lib_emissao_contratos_rec.js')
        if (modSim) lib = modSim
      }
    } catch (errSimLib) {
      console.warn('[SIM_EMISSAO][LIB] require lib_emissao indisponível: ' + String(errSimLib))
    }
  }
  if (!lib && typeof globalThis !== 'undefined' && globalThis.__libEmissaoContratosRec) {
    lib = globalThis.__libEmissaoContratosRec
  }
  if (!lib) {
    return { erro: 'lib unificada __libEmissaoContratosRec não carregada' }
  }
  const comp = simComporGrupos(contrato, lib)
  if (comp.erro) {
    return { erro: comp.erro }
  }
  if (comp.bloqueio) {
    // Trava disparou ANTES da etapa de criação — nada criado, nada transmitido.
    return {
      bloqueado: true,
      status: 'BLOQUEADO_SOMA_DIVERGENTE',
      notas_criadas: [],
      soma_notas: comp.bloqueio.soma_notas,
      motivo: comp.bloqueio.motivo || '',
      resultado_bloqueio: comp.bloqueio.resultado || null,
    }
  }
  const notas = []
  const groups = Array.isArray(comp.groups) ? comp.groups : []
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]
    const itens = Array.isArray(g.items) ? g.items : []
    const itensResumo = []
    for (let j = 0; j < itens.length; j++) {
      const it = itens[j] || {}
      itensResumo.push({
        nome: String(it.nome || ''),
        subtotal: simRound2(it.subtotal),
        cfop: String(it.cfop || ''),
        lc116: String(it.lc116 || ''),
        ncm: String(it.ncm || ''),
      })
    }
    notas.push({
      tipo_doc: String(g.tipoDoc || ''),
      tipo: String(g.tipo || ''),
      sufixo: String(g.sufixo || ''),
      valor: simRound2(g.valor),
      itens: itensResumo,
    })
  }
  let soma = 0
  for (let n = 0; n < notas.length; n++) {
    soma = simRound2(soma + notas[n].valor)
  }
  return {
    bloqueado: false,
    status: 'OK',
    notas_criadas: notas,
    soma_notas: soma,
    motivo: '',
    resultado_bloqueio: null,
  }
}

// ---- CENÁRIOS ----

// (a) Caso-mestre CON-006 — contrato misto manutenção + locação.
function simCenarioCon006Misto(lib) {
  const nome = '(a) misto CON-006 manutenção+locação (NFS-e 1090 + NF-e 110 = 1200)'
  const contrato = {
    id: 'sim-con006',
    numero: 'CON-006',
    nome: 'Cond. Toulouse (simulação pura)',
    valor_mensal: 1200,
    valor_locacao_mensal: 110,
    incluir_servicos_locacao: true,
    documento_fiscal_tipo: 'nfse',
    uf_cliente: 'SP',
    itens: [
      {
        nome: 'Manutenção preventiva condominial',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 1090,
        subtotal: 1090,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '4321-5/00',
      },
    ],
  }
  const r = simularEmissaoContrato(contrato, lib)
  const esperado =
    'NFS-e R$ 1090.00 (LC 116 14.01) + NF-e R$ 110.00 (CFOP 5949/6949) | soma 1200.00 = valor_mensal | sem bloqueio'
  if (r.erro) {
    return {
      nome: nome,
      ok: false,
      esperado: esperado,
      obtido: 'erro: ' + r.erro,
      detalhe: 'Simulação abortada.',
    }
  }
  const nfs = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NFS-e'
  })
  const nfe = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NF-e'
  })
  const obtido =
    r.notas_criadas
      .map(function (n) {
        return n.tipo_doc + ' R$ ' + simFmtMoeda(n.valor)
      })
      .join(' + ') +
    ' | soma ' +
    simFmtMoeda(r.soma_notas) +
    ' | bloqueado=' +
    String(r.bloqueado)
  const detalhes = []
  let ok = true
  if (r.bloqueado) {
    ok = false
    detalhes.push('bloqueio inesperado: ' + r.motivo)
  }
  if (nfs.length !== 1 || simRound2(nfs[0] && nfs[0].valor) !== 1090) {
    ok = false
    detalhes.push('esperava exatamente 1 NFS-e de 1090.00')
  }
  if (nfs.length === 1 && String(nfs[0].itens[0].lc116) !== '14.01') {
    ok = false
    detalhes.push('item da NFS-e sem LC 116 14.01 (recebido "' + nfs[0].itens[0].lc116 + '")')
  }
  if (nfe.length !== 1 || simRound2(nfe[0] && nfe[0].valor) !== 110) {
    ok = false
    detalhes.push('esperava exatamente 1 NF-e de 110.00')
  }
  if (nfe.length === 1) {
    const cfopNfe = String(nfe[0].itens[0].cfop || '')
    if (cfopNfe !== '5949' && cfopNfe !== '6949') {
      ok = false
      detalhes.push('NF-e de locação sem CFOP 5949/6949 (recebido "' + cfopNfe + '")')
    }
  }
  if (simRound2(r.soma_notas) !== 1200) {
    ok = false
    detalhes.push(
      'soma das notas != valor_mensal 1200.00 (recebido ' + simFmtMoeda(r.soma_notas) + ')',
    )
  }
  if (ok)
    detalhes.push(
      'Valor total do contrato (1200) composto por NFS-e 1090 + NF-e 110 — negociação manda.',
    )
  return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
}

// (b) Contrato só de serviço.
function simCenarioSoServico(lib) {
  const nome = '(b) só serviço (NFS-e única 800 = valor_mensal)'
  const contrato = {
    id: 'sim-srv',
    numero: 'SIM-SRV',
    nome: 'Contrato só de serviço (simulação)',
    valor_mensal: 800,
    valor_locacao_mensal: 0,
    incluir_servicos_locacao: false,
    documento_fiscal_tipo: 'nfse',
    uf_cliente: 'SP',
    itens: [
      {
        nome: 'Manutenção A',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '4321-5/00',
      },
      {
        nome: 'Manutenção B',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 300,
        subtotal: 300,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '4321-5/00',
      },
    ],
  }
  const r = simularEmissaoContrato(contrato, lib)
  const esperado = '1 NFS-e R$ 800.00 | soma 800.00 = valor_mensal | nenhuma NF-e | sem bloqueio'
  if (r.erro) {
    return {
      nome: nome,
      ok: false,
      esperado: esperado,
      obtido: 'erro: ' + r.erro,
      detalhe: 'Simulação abortada.',
    }
  }
  const nfs = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NFS-e'
  })
  const nfe = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NF-e'
  })
  const obtido =
    r.notas_criadas
      .map(function (n) {
        return n.tipo_doc + ' R$ ' + simFmtMoeda(n.valor)
      })
      .join(' + ') +
    ' | soma ' +
    simFmtMoeda(r.soma_notas) +
    ' | bloqueado=' +
    String(r.bloqueado)
  let ok = true
  const detalhes = []
  if (r.bloqueado) {
    ok = false
    detalhes.push('bloqueio inesperado: ' + r.motivo)
  }
  if (nfs.length !== 1) {
    ok = false
    detalhes.push('esperava 1 NFS-e, recebi ' + nfs.length)
  }
  if (nfs.length === 1 && simRound2(nfs[0].valor) !== 800) {
    ok = false
    detalhes.push('NFS-e deveria somar os itens (800.00), recebido ' + simFmtMoeda(nfs[0].valor))
  }
  if (nfe.length !== 0) {
    ok = false
    detalhes.push('contrato só de serviço não deveria gerar NF-e')
  }
  if (simRound2(r.soma_notas) !== 800) {
    ok = false
    detalhes.push('soma != 800.00')
  }
  if (ok)
    detalhes.push('NFS-e única com os itens somados, soma fecha com o valor total do contrato.')
  return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
}

// (c) Contrato só de locação.
function simCenarioSoLocacao(lib) {
  const nome = '(c) só locação (NF-e -PRD 1100 CFOP 5949 = valor_mensal)'
  const contrato = {
    id: 'sim-loc',
    numero: 'SIM-LOC',
    nome: 'Contrato só de locação (simulação)',
    valor_mensal: 1100,
    valor_locacao_mensal: 1100,
    incluir_servicos_locacao: false,
    documento_fiscal_tipo: 'nfe',
    is_locacao: true,
    uf_cliente: 'SP',
    itens: [],
  }
  const r = simularEmissaoContrato(contrato, lib)
  const esperado =
    '1 NF-e R$ 1100.00 (CFOP 5949/6949) | soma 1100.00 = valor_mensal | nenhuma NFS-e | sem bloqueio'
  if (r.erro) {
    return {
      nome: nome,
      ok: false,
      esperado: esperado,
      obtido: 'erro: ' + r.erro,
      detalhe: 'Simulação abortada.',
    }
  }
  const nfs = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NFS-e'
  })
  const nfe = r.notas_criadas.filter(function (n) {
    return n.tipo_doc === 'NF-e'
  })
  const obtido =
    r.notas_criadas
      .map(function (n) {
        const cf = n.itens.length ? ' CFOP ' + (n.itens[0].cfop || '(vazio)') : ''
        return n.tipo_doc + ' R$ ' + simFmtMoeda(n.valor) + cf
      })
      .join(' + ') +
    ' | soma ' +
    simFmtMoeda(r.soma_notas) +
    ' | bloqueado=' +
    String(r.bloqueado)
  let ok = true
  const detalhes = []
  if (r.bloqueado) {
    ok = false
    detalhes.push('bloqueio inesperado: ' + r.motivo)
  }
  if (nfe.length !== 1) {
    ok = false
    detalhes.push('esperava 1 NF-e, recebi ' + nfe.length)
  }
  if (nfe.length === 1) {
    const cfopNfe = String(nfe[0].itens[0].cfop || '')
    if (cfopNfe !== '5949' && cfopNfe !== '6949') {
      ok = false
      detalhes.push('NF-e de locação pura sem CFOP 5949/6949 (recebido "' + cfopNfe + '")')
    }
    if (simRound2(nfe[0].valor) !== 1100) {
      ok = false
      detalhes.push('NF-e deveria valer 1100.00, recebido ' + simFmtMoeda(nfe[0].valor))
    }
  }
  if (nfs.length !== 0) {
    ok = false
    detalhes.push('locação não é serviço (SV 31/STF) — não deveria gerar NFS-e')
  }
  if (simRound2(r.soma_notas) !== 1100) {
    ok = false
    detalhes.push('soma != 1100.00')
  }
  if (ok)
    detalhes.push(
      'Locação pura sai como NF-e com CFOP de remessa de bem do ativo, fechando com o valor total.',
    )
  return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
}

// (d) Soma divergente — trava fail-fast, nada criado, nada transmitido.
function simCenarioSomaDivergente(lib) {
  const nome = '(d) soma divergente → BLOQUEADO_SOMA_DIVERGENTE sem criar nada'
  const contrato = {
    id: 'sim-div',
    numero: 'SIM-DIV',
    nome: 'Contrato com soma divergente (simulação)',
    valor_mensal: 1200,
    valor_locacao_mensal: 110,
    incluir_servicos_locacao: true,
    documento_fiscal_tipo: 'nfe',
    uf_cliente: 'SP',
    itens: [
      {
        nome: 'Item de produto',
        tipo_item: 'produto',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        ncm: '85444900',
        cfop: '5949',
      },
    ],
  }
  const r = simularEmissaoContrato(contrato, lib)
  const esperado =
    'bloqueio BLOQUEADO_SOMA_DIVERGENTE (soma 610.00 != 1200.00) | notas_criadas vazio | nada transmitido'
  if (r.erro) {
    return {
      nome: nome,
      ok: false,
      esperado: esperado,
      obtido: 'erro: ' + r.erro,
      detalhe: 'Simulação abortada.',
    }
  }
  const obtido =
    'bloqueado=' +
    String(r.bloqueado) +
    ' | status=' +
    String(r.status || '') +
    ' | soma_notas ' +
    simFmtMoeda(r.soma_notas) +
    ' | notas_criadas=' +
    String(r.notas_criadas.length)
  let ok = true
  const detalhes = []
  if (!r.bloqueado) {
    ok = false
    detalhes.push('trava NÃO disparou — emissão seguiria com soma divergente')
  }
  if (r.status !== 'BLOQUEADO_SOMA_DIVERGENTE') {
    ok = false
    detalhes.push(
      'status esperado BLOQUEADO_SOMA_DIVERGENTE, recebido "' + String(r.status || '') + '"',
    )
  }
  if (r.notas_criadas.length !== 0) {
    ok = false
    detalhes.push('nada deveria ser criado após o bloqueio')
  }
  if (simRound2(r.soma_notas) !== 610) {
    detalhes.push(
      'obs.: soma apurada ' + simFmtMoeda(r.soma_notas) + ' (610.00 esperado para este cenário)',
    )
  }
  if (ok) detalhes.push('Trava fail-fast da lib unificada bloqueou ANTES da criação/transmissão.')
  return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
}

// ---- BATERIA ----
function simExecutarBateria(libEmissao) {
  let lib = libEmissao || null
  if (!lib) {
    try {
      if (typeof require === 'function' && typeof __hooks === 'string' && __hooks) {
        const modBat = require(__hooks + '/lib_emissao_contratos_rec.js')
        if (modBat) lib = modBat
      }
    } catch (errBatLib) {
      console.warn('[SIM_EMISSAO][LIB] require lib_emissao indisponível: ' + String(errBatLib))
    }
  }
  if (!lib && typeof globalThis !== 'undefined' && globalThis.__libEmissaoContratosRec) {
    lib = globalThis.__libEmissaoContratosRec
  }
  const cenarios = []
  if (!lib) {
    const msg =
      'lib unificada __libEmissaoContratosRec NÃO carregada — bateria não pôde exercitar o código real de emissão'
    console.error('[SIM_EMISSAO][ERRO] ' + msg)
    cenarios.push({
      nome: 'carregamento da lib unificada',
      ok: false,
      esperado: '__libEmissaoContratosRec disponível',
      obtido: 'ausente',
      detalhe: msg,
    })
  } else {
    cenarios.push(simCenarioCon006Misto(lib))
    cenarios.push(simCenarioSoServico(lib))
    cenarios.push(simCenarioSoLocacao(lib))
    cenarios.push(simCenarioSomaDivergente(lib))
  }
  let passaram = 0
  for (let i = 0; i < cenarios.length; i++) {
    const c = cenarios[i]
    if (c.ok) passaram++
    console.log(
      '[SIM_EMISSAO][CENARIO] ' +
        c.nome +
        ' | ok=' +
        String(c.ok) +
        ' | esperado: ' +
        c.esperado +
        ' | obtido: ' +
        c.obtido +
        (c.detalhe ? ' | ' + c.detalhe : ''),
    )
  }
  const total = cenarios.length
  const relatorio = {
    ok: passaram === total,
    total: total,
    passaram: passaram,
    falhas: total - passaram,
    origem: 'lib_simulacao_emissao (simulação pura — não grava, não transmite)',
    cenarios: cenarios,
  }
  console.log(
    '[SIM_EMISSAO][RESUMO] passaram=' +
      passaram +
      '/' +
      total +
      (relatorio.ok ? ' — bateria VERDE' : ' — bateria VERMELHA'),
  )
  return relatorio
}

// Exporta globalmente no runtime PocketBase / CJS / ESM (padrão lib_rateio_frete.js).
var __libSimulacaoEmissao = {
  simularEmissaoContrato: simularEmissaoContrato,
  simComporGrupos: simComporGrupos,
  executarBateria: simExecutarBateria,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libSimulacaoEmissao = __libSimulacaoEmissao
}

// ---- PROVA PRÉ-DEPLOY: roda a bateria UMA vez no carregamento dos hooks ----
// (top-level, fora de callbacks — permitido). Espelha a convenção de prova do
// projeto: sem essa execução pós-boot, [SIM_EMISSAO] só apareceria nos logs
// depois de alguém chamar a rota com token do painel. Blindado: qualquer erro
// aqui é logado e NÃO pode quebrar o carregamento dos hooks.
try {
  const __rBoot = __libSimulacaoEmissao.executarBateria(null)
  if (!__rBoot || __rBoot.ok !== true) {
    console.error('[SIM_EMISSAO][BOOT] bateria NÃO VERDE no carregamento')
  }
} catch (errBoot) {
  console.error('[SIM_EMISSAO][BOOT] exceção na bateria de boot (não fatal):', errBoot)
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __libSimulacaoEmissao
} else if (typeof exports !== 'undefined') {
  exports.default = __libSimulacaoEmissao
  exports.__libSimulacaoEmissao = __libSimulacaoEmissao
}
