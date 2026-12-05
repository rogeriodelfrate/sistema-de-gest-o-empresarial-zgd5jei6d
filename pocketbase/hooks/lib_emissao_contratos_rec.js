// =====================================================================
// lib_emissao_contratos_rec.js — FONTE CANÔNICA (blindagem, peça 1)
// =====================================================================
// Unificação da lógica de composição/emissão de faturas de contratos
// recorrentes que hoje vive DUPLICADA em pocketbase/hooks/cron_invoices.js:
//   1) callback do cron 'contract_recurring_invoices' (cronAdd, PAUSADO
//      por decisão do usuário — não reativar);
//   2) rotina manual POST /backend/v1/contracts/run-routine (caminho real).
// Correções passadas (EDOC141, bloco da locação, trava de soma) já caíram
// duas vezes por serem aplicadas em uma cópia e esquecidas na outra.
//
// MECANISMO DE CARREGAMENTO (v0.0.942 — corrigido em cima de prova real):
// O log [SIM_EMISSAO][PROVA] provou que o deref de globalThis NÃO resolve
// dentro do callback do cron (handler JSVM é serializado/executado em
// contexto isolado — docs PocketBase js-overview). Mecanismo em vigor:
//   1) PRIMÁRIO: require(`${__hooks}/lib_emissao_contratos_rec.js`) INLINE
//      dentro do handler consumidor (requireRegistry roda em TODAS as VMs,
//      inclusive cron — plugins/jsvm/jsvm.go sharedBinds; módulos com
//      module.exports no padrão CJS);
//   2) FALLBACK: globalThis.__libEmissaoContratosRec (precedente
//      lib_rateio_frete — cobre o pool de hooks onde globalThis funciona).
// A lib publica AMBOS: globalThis + module.exports (abaixo). Cada
// consumidor derefa no momento da execução — nunca um deref "naked".
// =====================================================================

function unificadaResolverCfopLocacao(cliente) {
  let ufCli = ''
  try {
    ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
  } catch (_) {}
  ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
  // v0.0.878: 5658/6558 são do grupo de COMBUSTÍVEIS (erro SEFAZ 660 na
  // locação) — RC 3848/2014 Sefaz-SP manda usar 5949/6949 para remessa de
  // bem do ativo para locação.
  return ufCli && ufCli !== 'SP' ? '6949' : '5949'
}

// Agrupamento de serviços por LC 116 (cópia estrita dos helpers RR do
// cron_invoices.js — cronChaveLc116Servico / cronAgruparServicosPorLc116).
function unificadaChaveLc116Servico(it) {
  if (!it) return ''
  const raw = String(it.lc116 || '').trim()
  if (!raw) return ''
  return raw
    .replace(/\s+/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '')
}

function unificadaAgruparServicosPorLc116(itensSrv) {
  const itens = Array.isArray(itensSrv) ? itensSrv : []
  if (itens.length === 0) {
    return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: 0 }]
  }
  const ordemChaves = []
  const porChave = {}
  for (let iA = 0; iA < itens.length; iA++) {
    const chaveA = unificadaChaveLc116Servico(itens[iA]) || '__PRINCIPAL__'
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

// Rescale dos grupos de SERVIÇO (NFS-e) para (valor_mensal − locação) quando
// incluir_servicos_locacao = true — rateio proporcional, último fecha centavo,
// itens do grupo re-rateados na mesma proporção. Mutável por design: altera
// groupsToCreate in place (mesma semântica do bloco RR v0.0.934).
function unificadaRescaleServicosParaLocacao(groupsToCreate, vMensal, vLocExtra) {
  const idxServ = []
  let somaServ = 0
  for (let gs = 0; gs < groupsToCreate.length; gs++) {
    const gsGrp = groupsToCreate[gs]
    if (gsGrp && gsGrp.tipo === 'servico') {
      idxServ.push(gs)
      somaServ = Math.round((somaServ + (gsGrp.valor || 0)) * 100) / 100
    }
  }
  const vServAlvo = Math.round(Math.max(vMensal - vLocExtra, 0) * 100) / 100
  if (idxServ.length > 0 && somaServ > 0 && somaServ !== vServAlvo) {
    let acum = 0
    for (let gi = 0; gi < idxServ.length; gi++) {
      const grpS = groupsToCreate[idxServ[gi]]
      let novoV = Math.round((grpS.valor / somaServ) * vServAlvo * 100) / 100
      if (gi === idxServ.length - 1) {
        novoV = Math.round((vServAlvo - acum) * 100) / 100
      }
      acum = Math.round((acum + novoV) * 100) / 100
      const itensS = Array.isArray(grpS.items) ? grpS.items : []
      let somaItensS = 0
      for (let ii = 0; ii < itensS.length; ii++) {
        const it = itensS[ii] || {}
        somaItensS += Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)
      }
      let acumItens = 0
      for (let ij = 0; ij < itensS.length; ij++) {
        const it2 = itensS[ij] || {}
        const base =
          Number(it2.subtotal) || (Number(it2.quantidade) || 1) * (Number(it2.preco) || 0)
        let vI = somaItensS > 0 ? Math.round((base / somaItensS) * novoV * 100) / 100 : 0
        if (ij === itensS.length - 1 || somaItensS <= 0) {
          vI = Math.round((novoV - acumItens) * 100) / 100
        }
        acumItens = Math.round((acumItens + vI) * 100) / 100
        it2.subtotal = vI
        it2.preco = Math.round((vI / (Number(it2.quantidade) || 1)) * 100) / 100
      }
      grpS.valor = novoV
    }
  }
  return { vServAlvo: vServAlvo, somaServ: somaServ }
}

// TRAVA FAIL-FAST DE SOMA (uma só função para os 2 caminhos): soma dos grupos
// != valor_mensal => BLOQUEADO_SOMA_DIVERGENTE, ANTES de criar fatura ou
// chamar o Focus. O chamador faz results.push + notifyRoutineError + continue.
function unificadaTravarSoma(groupsToCreate, vMensal, ctx) {
  let somaNotas = 0
  for (let gsoma = 0; gsoma < groupsToCreate.length; gsoma++) {
    somaNotas = Math.round((somaNotas + (groupsToCreate[gsoma].valor || 0)) * 100) / 100
  }
  if (somaNotas !== vMensal) {
    const motivo =
      'Contrato ' +
      String(ctx && ctx.numero ? ctx.numero : '') +
      ': soma das notas (R$ ' +
      somaNotas.toFixed(2) +
      ') difere do valor_mensal do contrato (R$ ' +
      vMensal.toFixed(2) +
      '). Esperado: serviços R$ ' +
      Number(ctx && ctx.vServAlvo !== undefined ? ctx.vServAlvo : 0).toFixed(2) +
      ' + locação R$ ' +
      Number(ctx && ctx.vLocExtra !== undefined ? ctx.vLocExtra : 0).toFixed(2) +
      '. Emissão travada antes de qualquer transmissão ao Focus — corrija valor_mensal/valor_locacao_mensal ou os itens do contrato e reexecute a rotina.'
    console.warn(
      '[EMISSAO_REC_UNIFICADA][TRAVA_SOMA] ' +
        String(ctx && ctx.numero ? ctx.numero : '') +
        ' soma=' +
        somaNotas.toFixed(2) +
        ' esperado=' +
        vMensal.toFixed(2) +
        (ctx && ctx.vServAlvo !== undefined
          ? ' vServAlvo=' + Number(ctx.vServAlvo).toFixed(2)
          : ''),
    )
    return {
      bloqueado: true,
      soma_notas: somaNotas,
      motivo: motivo,
      resultado: {
        contrato_id: String(ctx && ctx.contrato_id ? ctx.contrato_id : ''),
        numero: String(ctx && ctx.numero ? ctx.numero : ''),
        nome: String(ctx && ctx.nome ? ctx.nome : ''),
        status: 'BLOQUEADO_SOMA_DIVERGENTE',
        motivo: motivo,
        soma_notas: somaNotas,
        valor_mensal: vMensal,
      },
    }
  }
  console.log(
    '[EMISSAO_REC_UNIFICADA][SOMA_OK] ' +
      String(ctx && ctx.numero ? ctx.numero : '') +
      ' soma=' +
      somaNotas.toFixed(2) +
      ' esperado=' +
      vMensal.toFixed(2),
  )
  return { bloqueado: false, soma_notas: somaNotas, motivo: '', resultado: null }
}

// Exporta globalmente no runtime PocketBase / CJS / ESM (padrão lib_rateio_frete.js).
var __libEmissaoContratosRec = {
  resolverCfopLocacao: unificadaResolverCfopLocacao,
  chaveLc116Servico: unificadaChaveLc116Servico,
  agruparServicosPorLc116: unificadaAgruparServicosPorLc116,
  rescaleServicosParaLocacao: unificadaRescaleServicosParaLocacao,
  travarSoma: unificadaTravarSoma,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libEmissaoContratosRec = __libEmissaoContratosRec
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __libEmissaoContratosRec
} else if (typeof exports !== 'undefined') {
  exports.default = __libEmissaoContratosRec
  exports.__libEmissaoContratosRec = __libEmissaoContratosRec
}
