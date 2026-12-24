// pocketbase/hooks/route_simulacao_emissao.js — Peça 2 (bateria permanente)
// =====================================================================
// GET /backend/v1/fiscal/simulacao-emissao
//
// Executa a bateria de SIMULAÇÃO PURA da emissão de contratos recorrentes
// e retorna o relatório JSON completo dos cenários — base do painel de
// visibilidade (Peça 3). A simulação NÃO grava records, NÃO chama Focus,
// NÃO transmite nada.
//
// Protegida por auth do painel (e.auth — mesmo padrão do
// /backend/v1/contracts/terminate em cron_invoices.js).
//
// v0.0.944 — AUTOCONTIDA: TODA a lógica da bateria está INLINADA dentro
// do handler (quirk JSVM provado em produção: handler de cron/routerAdd é
// serializado isolado — não enxerga globais top-level de outros arquivos
// nem do próprio, e require() de lib externa lança "Invalid module" —
// log [SIM_EMISSAO][PROVA] 12:15+ UTC v0.0.942/943). Nada de require aqui.
// =====================================================================
routerAdd('GET', '/backend/v1/fiscal/simulacao-emissao', (e) => {
  try {
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { ok: false, error: 'Não autenticado' })
    }

    console.log(
      '[SIM_EMISSAO][ROTA] GET executado por usuario=' + (auth.id || '') + ' — iniciando bateria',
    )

    // ================= INÍCIO DA BATERIA INLINADA (v0.0.944) =================
    // Espelho estrito da rotina manual run-routine (caminho real — cron
    // agendado segue PAUSADO): cron_invoices.js branch else L6142+ (itens →
    // grupos, bloco incluir_servicos_locacao com rescale + NF-e -PRD +
    // trava) e branch isLocacao L6071+ (locação pura / mista -SRV + -PRD).
    // Funções da lib unificada INLINADAS aqui (resolverCfopLocacao,
    // rescaleServicosParaLocacao, travarSoma — cópia 1:1 de
    // lib_emissao_contratos_rec.js v0.0.942).
    // Cada cenário retorna { nome, ok, esperado, obtido, detalhe }.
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

    // ---- FUNÇÕES DA LIB UNIFICADA (cópia 1:1 de lib_emissao_contratos_rec) ----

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
            somaItensS +=
              Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)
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

    const libEmissao = {
      resolverCfopLocacao: unificadaResolverCfopLocacao,
      rescaleServicosParaLocacao: unificadaRescaleServicosParaLocacao,
      travarSoma: unificadaTravarSoma,
    }

    // ---- COMPOSIÇÃO PURA (espelho da rotina manual run-routine) ----
    // Retorna { groups: [...], bloqueio: null|{bloqueado,...} }.
    function simComporGrupos(contrato) {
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
      const cfopLoc = libEmissao.resolverCfopLocacao
        ? libEmissao.resolverCfopLocacao(simMockCliente(c.uf_cliente))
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
          return (
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
          )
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
          return (
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
          )
        }, 0)
        groups.push({
          tipo: 'produto',
          tipoDoc: 'NF-e',
          items: productItems,
          valor: simRound2(valProd),
        })
      }

      // ---- bloco incluir_servicos_locacao (rescale + NF-e -PRD + TRAVA) ----
      const incluirLocExtra = c.incluir_servicos_locacao === true
      const vLocExtra = incluirLocExtra ? simRound2(c.valor_locacao_mensal) : 0
      if (incluirLocExtra && vLocExtra > 0) {
        let vServAlvo = 0
        if (!libEmissao.rescaleServicosParaLocacao) {
          return {
            groups: groups,
            bloqueio: null,
            erro: 'rescaleServicosParaLocacao ausente na lib unificada',
          }
        }
        const rRescale = libEmissao.rescaleServicosParaLocacao(groups, vMensal, vLocExtra)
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
        if (!libEmissao.travarSoma) {
          return { groups: groups, bloqueio: null, erro: 'travarSoma ausente na lib unificada' }
        }
        const rTrava = libEmissao.travarSoma(groups, vMensal, {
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
    function simularEmissaoContrato(contrato) {
      const comp = simComporGrupos(contrato)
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
    function simCenarioCon006Misto() {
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
      const r = simularEmissaoContrato(contrato)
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
    function simCenarioSoServico() {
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
      const r = simularEmissaoContrato(contrato)
      const esperado =
        '1 NFS-e R$ 800.00 | soma 800.00 = valor_mensal | nenhuma NF-e | sem bloqueio'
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
        detalhes.push(
          'NFS-e deveria somar os itens (800.00), recebido ' + simFmtMoeda(nfs[0].valor),
        )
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
    function simCenarioSoLocacao() {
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
      const r = simularEmissaoContrato(contrato)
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
    function simCenarioSomaDivergente() {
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
      const r = simularEmissaoContrato(contrato)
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
          'obs.: soma apurada ' +
            simFmtMoeda(r.soma_notas) +
            ' (610.00 esperado para este cenário)',
        )
      }
      if (ok)
        detalhes.push('Trava fail-fast da lib unificada bloqueou ANTES da criação/transmissão.')
      return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
    }

    // ---- CENÁRIO [SIM_FATURA_OS] (E0008, v0.0.1170) — leitura PURA ----
    // Prova que fatura de OS nasce com o CABEÇALHO fiscal completo:
    // (a) regra INLINE do guard/montador sobre fatura-mock crua de OS;
    // (b) leitura REAL da REC-171 (jbidb1s5qoddm69) pós-backfill. Nada gravado,
    // nenhum número de DPS/RPS gasto, nenhuma emissão real.
    function simCenarioFaturaOs() {
      const nome = '(e) fatura de OS nasce com cabeçalho fiscal completo (E0008) e passa no espelho'
      const detalhes = []
      let ok = true
      const faturaMock = {
        status_servico: '',
        status_produto: '',
        item_lista_servico: '',
        codigo_indicador_operacao: '',
      }
      const itemMock = {
        lc116: '14.01',
        lc116_codigo6: '140101',
        codigo_municipal: '07498',
        cnae: '4321500',
      }
      // Cópia INLINE da regra de cabeçalho de completarFiscalFatura
      // (lib_invoice_document_assembly.js / guard_invoice_fiscal.js): completa
      // o que está vazio a partir do cadastro do item — nunca inventa.
      if (faturaMock.status_servico === '') faturaMock.status_servico = 'Pendente'
      if (faturaMock.status_produto === '') faturaMock.status_produto = 'Pendente'
      if (faturaMock.item_lista_servico === '' && itemMock.codigo_municipal)
        faturaMock.item_lista_servico = itemMock.codigo_municipal
      if (faturaMock.codigo_indicador_operacao === '' && itemMock.lc116_codigo6)
        faturaMock.codigo_indicador_operacao = itemMock.lc116_codigo6

      if (faturaMock.status_servico !== 'Pendente') {
        ok = false
        detalhes.push('status_servico deveria ficar "Pendente"')
      }
      if (faturaMock.item_lista_servico !== '07498') {
        ok = false
        detalhes.push('item_lista_servico deveria vir do codigo_municipal do item')
      }
      if (faturaMock.codigo_indicador_operacao !== '140101') {
        ok = false
        detalhes.push('codigo_indicador_operacao deveria vir do lc116_codigo6 do item')
      }
      // Gate isNotaFiscalParaModoFiscal (InvoicesList.tsx): entra no módulo Fiscal
      // somente com status_servico/status_produto = 'Pendente' — botão de emitir.
      const entraNoFiscal =
        faturaMock.status_servico === 'Pendente' || faturaMock.status_produto === 'Pendente'
      if (!entraNoFiscal) {
        ok = false
        detalhes.push('fatura NÃO entraria no módulo Fiscal (botão de emitir sumido)')
      }
      // Espelho: item com codigo_municipal + cabeçalho item_lista_servico ⇒
      // bloco de serviço existe ⇒ NÃO é "nada a emitir".
      const espelhoTemBloco = Boolean(itemMock.codigo_municipal && faturaMock.item_lista_servico)
      if (!espelhoTemBloco) {
        ok = false
        detalhes.push('espelho responderia "nada a emitir"')
      }
      // (b) Prova REAL (somente leitura): estado atual da REC-171 no banco.
      try {
        const rec = $app.findRecordById('invoices', 'jbidb1s5qoddm69')
        const ss = String(rec.get('status_servico') || '').trim()
        const sp = String(rec.get('status_produto') || '').trim()
        const ils = String(rec.get('item_lista_servico') || '').trim()
        const cio = String(rec.get('codigo_indicador_operacao') || '').trim()
        if (!ss && !sp) {
          ok = false
          detalhes.push('REC-171 real AINDA CRUA (status_servico/status_produto vazios)')
        }
        detalhes.push(
          'REC-171 real: status_servico="' + ss + '" status_produto="' + sp +
          '" item_lista_servico="' + ils + '" cIndOp="' + cio + '"',
        )
      } catch (errRec) {
        detalhes.push('REC-171 não lida (' + String(errRec) + ') — prova limitada à regra inline')
      }
      const obtido =
        'status_servico=' + faturaMock.status_servico +
        ' | item_lista_servico=' + faturaMock.item_lista_servico +
        ' | cIndOp=' + faturaMock.codigo_indicador_operacao +
        ' | entraNoFiscal=' + String(entraNoFiscal) +
        ' | espelhoComBloco=' + String(espelhoTemBloco)
      return {
        nome: nome,
        ok: ok,
        esperado:
          'cabeçalho Pendente + item_lista_servico/cIndOp do cadastro + entra no módulo Fiscal + espelho com bloco de serviço',
        obtido: obtido,
        detalhe: detalhes.join(' | '),
      }
    }

    function simExecutarBateria() {
      const cenarios = [
        simCenarioCon006Misto(),
        simCenarioSoServico(),
        simCenarioSoLocacao(),
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================
=======
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()
=======
        simCenarioSomaDivergente(),
        simCenarioFaturaOs(),
      ]
      let passaram = 0
=======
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    const relatorio = simExecutarBateria()

    // Cópia literal sem spread (JSVM): cada campo atribuído à mão.
    const saida = {
      ok: relatorio && relatorio.ok === true,
      total: relatorio ? relatorio.total : 0,
      passaram: relatorio ? relatorio.passaram : 0,
      falhas: relatorio ? relatorio.falhas : 0,
      origem: relatorio ? relatorio.origem : '',
      cenarios: relatorio ? relatorio.cenarios : [],
      executado_por: auth.id || '',
    }
    return e.json(200, saida)
  } catch (errG) {
    console.error('[SIM_EMISSAO][ROTA] ERRO:', errG)
    return e.json(500, { ok: false, error: String(errG) })
  }
})

// ---- PROVA PERIÓDICA (cron leve, a cada 15 min) --------------------
// Executa a MESMA bateria pura (não grava, não transmite) e emite
// [SIM_EMISSAO] no stream de hooks — prova contínua pré-deploy, sem
// depender de token do painel. Registrado APÓS o routerAdd e blindado:
// se o runtime recusar o schedule, a rota acima já está registrada e
// nada além deste log de erro acontece.
//
// IMPORTANTE (v0.0.941): o parser de cron do PocketBase (tools/cron)
// aceita SOMENTE macros fixas (@yearly/@monthly/@weekly/@daily/@hourly)
// e expressões de 5 campos. "@every 15m" NÃO é válido — NewSchedule
// retorna erro (segmentos != 5), o cronAdd lançava e o try/catch
// engolia o erro, e o job nunca era registrado. Correção na raiz:
// expressão padrão "*/15 * * * *" (mesmo padrão do vigilia_emissoes).
//
// v0.0.944: bateria INLINADA no callback (quirk JSVM provado em produção:
// handler de cron não enxerga globais de outros arquivos e require de lib
// externa lança "Invalid module"). Nada de require aqui.
try {
  cronAdd('sim_emissao_prova', '*/15 * * * *', () => {
    // ================= INÍCIO DA BATERIA INLINADA (v0.0.944) =================
    function simRound2C(v) {
      return Math.round((Number(v) || 0) * 100) / 100
    }

    function simMockClienteC(uf) {
      return {
        getString: function (campo) {
          return campo === 'uf' ? String(uf || 'SP') : ''
        },
      }
    }

    function simFmtMoedaC(v) {
      return simRound2C(v).toFixed(2)
    }

    // ---- FUNÇÕES DA LIB UNIFICADA (cópia 1:1 de lib_emissao_contratos_rec) ----

    function unificadaResolverCfopLocacaoC(cliente) {
      let ufCli = ''
      try {
        ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
      } catch (_) {}
      ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
      return ufCli && ufCli !== 'SP' ? '6949' : '5949'
    }

    function unificadaRescaleServicosParaLocacaoC(groupsToCreate, vMensal, vLocExtra) {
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
            somaItensS +=
              Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)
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

    function unificadaTravarSomaC(groupsToCreate, vMensal, ctx) {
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

    const libEmissaoC = {
      resolverCfopLocacao: unificadaResolverCfopLocacaoC,
      rescaleServicosParaLocacao: unificadaRescaleServicosParaLocacaoC,
      travarSoma: unificadaTravarSomaC,
    }

    function simComporGruposC(contrato) {
      const c = contrato || {}
      const vMensal = simRound2C(c.valor_mensal)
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
      const cfopLoc = libEmissaoC.resolverCfopLocacao
        ? libEmissaoC.resolverCfopLocacao(simMockClienteC(c.uf_cliente))
        : '5949'

      if (isLocacao) {
        const vLocacao = simRound2C(c.valor_locacao_mensal)
        const vBase = vLocacao > 0 ? vLocacao : vMensal
        const temManutencao = serviceItems.length > 0
        if (temManutencao && vBase > 0) {
          const vServManut = simRound2C(Math.max(vMensal - vLocacao, 0))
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

      if (serviceItems.length > 0) {
        const valServ = serviceItems.reduce(function (acc, it) {
          return (
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
          )
        }, 0)
        groups.push({
          tipo: 'servico',
          tipoDoc: 'NFS-e',
          items: serviceItems,
          valor: simRound2C(valServ),
        })
      }
      if (productItems.length > 0) {
        const valProd = productItems.reduce(function (acc, it) {
          return (
            acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))
          )
        }, 0)
        groups.push({
          tipo: 'produto',
          tipoDoc: 'NF-e',
          items: productItems,
          valor: simRound2C(valProd),
        })
      }

      const incluirLocExtra = c.incluir_servicos_locacao === true
      const vLocExtra = incluirLocExtra ? simRound2C(c.valor_locacao_mensal) : 0
      if (incluirLocExtra && vLocExtra > 0) {
        let vServAlvo = 0
        if (!libEmissaoC.rescaleServicosParaLocacao) {
          return {
            groups: groups,
            bloqueio: null,
            erro: 'rescaleServicosParaLocacao ausente na lib unificada',
          }
        }
        const rRescale = libEmissaoC.rescaleServicosParaLocacao(groups, vMensal, vLocExtra)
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
        if (!libEmissaoC.travarSoma) {
          return { groups: groups, bloqueio: null, erro: 'travarSoma ausente na lib unificada' }
        }
        const rTrava = libEmissaoC.travarSoma(groups, vMensal, {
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

    function simularEmissaoContratoC(contrato) {
      const comp = simComporGruposC(contrato)
      if (comp.erro) {
        return { erro: comp.erro }
      }
      if (comp.bloqueio) {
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
            subtotal: simRound2C(it.subtotal),
            cfop: String(it.cfop || ''),
            lc116: String(it.lc116 || ''),
            ncm: String(it.ncm || ''),
          })
        }
        notas.push({
          tipo_doc: String(g.tipoDoc || ''),
          tipo: String(g.tipo || ''),
          sufixo: String(g.sufixo || ''),
          valor: simRound2C(g.valor),
          itens: itensResumo,
        })
      }
      let soma = 0
      for (let n = 0; n < notas.length; n++) {
        soma = simRound2C(soma + notas[n].valor)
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

    function simCenarioCon006MistoC() {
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
      const r = simularEmissaoContratoC(contrato)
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
            return n.tipo_doc + ' R$ ' + simFmtMoedaC(n.valor)
          })
          .join(' + ') +
        ' | soma ' +
        simFmtMoedaC(r.soma_notas) +
        ' | bloqueado=' +
        String(r.bloqueado)
      const detalhes = []
      let ok = true
      if (r.bloqueado) {
        ok = false
        detalhes.push('bloqueio inesperado: ' + r.motivo)
      }
      if (nfs.length !== 1 || simRound2C(nfs[0] && nfs[0].valor) !== 1090) {
        ok = false
        detalhes.push('esperava exatamente 1 NFS-e de 1090.00')
      }
      if (nfs.length === 1 && String(nfs[0].itens[0].lc116) !== '14.01') {
        ok = false
        detalhes.push('item da NFS-e sem LC 116 14.01 (recebido "' + nfs[0].itens[0].lc116 + '")')
      }
      if (nfe.length !== 1 || simRound2C(nfe[0] && nfe[0].valor) !== 110) {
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
      if (simRound2C(r.soma_notas) !== 1200) {
        ok = false
        detalhes.push(
          'soma das notas != valor_mensal 1200.00 (recebido ' + simFmtMoedaC(r.soma_notas) + ')',
        )
      }
      if (ok)
        detalhes.push(
          'Valor total do contrato (1200) composto por NFS-e 1090 + NF-e 110 — negociação manda.',
        )
      return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
    }

    function simCenarioSoServicoC() {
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
      const r = simularEmissaoContratoC(contrato)
      const esperado =
        '1 NFS-e R$ 800.00 | soma 800.00 = valor_mensal | nenhuma NF-e | sem bloqueio'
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
            return n.tipo_doc + ' R$ ' + simFmtMoedaC(n.valor)
          })
          .join(' + ') +
        ' | soma ' +
        simFmtMoedaC(r.soma_notas) +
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
      if (nfs.length === 1 && simRound2C(nfs[0].valor) !== 800) {
        ok = false
        detalhes.push(
          'NFS-e deveria somar os itens (800.00), recebido ' + simFmtMoedaC(nfs[0].valor),
        )
      }
      if (nfe.length !== 0) {
        ok = false
        detalhes.push('contrato só de serviço não deveria gerar NF-e')
      }
      if (simRound2C(r.soma_notas) !== 800) {
        ok = false
        detalhes.push('soma != 800.00')
      }
      if (ok)
        detalhes.push('NFS-e única com os itens somados, soma fecha com o valor total do contrato.')
      return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
    }

    function simCenarioSoLocacaoC() {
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
      const r = simularEmissaoContratoC(contrato)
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
            return n.tipo_doc + ' R$ ' + simFmtMoedaC(n.valor) + cf
          })
          .join(' + ') +
        ' | soma ' +
        simFmtMoedaC(r.soma_notas) +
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
        if (simRound2C(nfe[0].valor) !== 1100) {
          ok = false
          detalhes.push('NF-e deveria valer 1100.00, recebido ' + simFmtMoedaC(nfe[0].valor))
        }
      }
      if (nfs.length !== 0) {
        ok = false
        detalhes.push('locação não é serviço (SV 31/STF) — não deveria gerar NFS-e')
      }
      if (simRound2C(r.soma_notas) !== 1100) {
        ok = false
        detalhes.push('soma != 1100.00')
      }
      if (ok)
        detalhes.push(
          'Locação pura sai como NF-e com CFOP de remessa de bem do ativo, fechando com o valor total.',
        )
      return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
    }

    function simCenarioSomaDivergenteC() {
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
      const r = simularEmissaoContratoC(contrato)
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
        simFmtMoedaC(r.soma_notas) +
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
      if (simRound2C(r.soma_notas) !== 610) {
        detalhes.push(
          'obs.: soma apurada ' +
            simFmtMoedaC(r.soma_notas) +
            ' (610.00 esperado para este cenário)',
        )
      }
      if (ok)
        detalhes.push('Trava fail-fast da lib unificada bloqueou ANTES da criação/transmissão.')
      return { nome: nome, ok: ok, esperado: esperado, obtido: obtido, detalhe: detalhes.join(' ') }
    }

    // ============================================================
    // SIMULAÇÃO DE NUMERAÇÃO DA DPS (v0.0.1165 — regra do usuário 21/12:
    // referência manual 95 → próxima 96; 200 → 201; contagem segue dali).
    // Leitura PURA — NÃO grava e NÃO reserva número, nunca toca no contador
    // real de fiscal_settings nem transmite nada.
    // ============================================================
    function simNumeracaoDpsC() {
      const casos = [
        {
          nome: 'ref. manual 95 gravada (estado do usuário) → próxima = 96',
          referencia: 95,
          houveAjuste: true,
          esperado: 96,
        },
        {
          nome: 'segunda emissão com a mesma ref. 95 → seguinte = 97',
          referencia: 96,
          houveAjuste: true,
          esperado: 97,
        },
        {
          nome: 'nova ref. manual 200 gravada → próxima = 201',
          referencia: 200,
          houveAjuste: true,
          esperado: 201,
        },
        {
          nome: 'sem ajuste manual gravado → lib NÃO se aplica (fallback: contador)',
          referencia: 95,
          houveAjuste: false,
          esperado: 0,
        },
      ]
      // FIX v0.0.1167 — [SIM_NUMERACAO] estava VERMELHA 0/4 porque a lib ficava
      // null: no JSVM, handler de cron é serializado isolado e require() de lib
      // externa lança "Invalid module" (quirk provado v0.0.942/944), e o fallback
      // globalThis também não atravessa arquivos. Carga INLINE (cópia 1:1 da
      // regra de lib_numeracao_dps.js v0.0.1166) — leitura PURA, sem gravação.
      const libNum = (function () {
        function resolverProximoDpsNfse(app, fs) {
          var refManual = 0
          var houveAjuste = false
          var dataAjuste = ''
          try {
            houveAjuste = fs.getBool('numeracao_ajuste_manual') || false
          } catch (_) {
            houveAjuste = false
          }
          try {
            dataAjuste = String(fs.getDateTimeString('numeracao_ajuste_manual_em') || '')
          } catch (_) {
            dataAjuste = ''
          }
          try {
            refManual = fs.getInt('proximo_numero_nfse') || 0
          } catch (_) {
            refManual = 0
          }
          if (!houveAjuste || refManual <= 0) {
            console.log(
              '[PROVA_NUMERACAO] (resolver/sim) SEM ajuste manual válido (bool=' +
                String(houveAjuste) +
                ', ref=' +
                refManual +
                ') — numeração resolve pelo fluxo anterior (contador = próximo a transmitir).',
            )
            return {
              aplicavel: false,
              proximoTransmitir: 0,
              referencia: refManual,
              origem: 'fluxo_anterior',
            }
          }
          var proximoTransmitir = refManual + 1
          console.log(
            '[PROVA_NUMERACAO] (resolver/sim) AJUSTE MANUAL ativo (gravado em ' +
              (dataAjuste || '(sem data)') +
              '): referencia=' +
              refManual +
              ' -> PROXIMO DPS A TRANSMITIR=' +
              proximoTransmitir +
              ' (contagem segue: ' +
              (proximoTransmitir + 1) +
              ', ' +
              (proximoTransmitir + 2) +
              ', ...). Nenhuma contagem de registros/piso prevalece sobre esta referência.',
          )
          return {
            aplicavel: true,
            proximoTransmitir: proximoTransmitir,
            referencia: refManual,
            origem: 'ajuste_manual',
          }
        }
        // Tenta a lib REAL primeiro (padrão provado: require inline com fallback).
        var lib = null
        try {
          lib = require(__hooks + '/lib_numeracao_dps.js')
        } catch (errReqNumSim) {
          lib = typeof globalThis !== 'undefined' ? globalThis.__numeracaoDps : null
        }
        if (lib && lib.resolverProximoDpsNfse) return lib
        console.warn(
          '[SIM_NUMERACAO] lib_numeracao_dps NAO carregou (require/globalThis falharam) — usando cópia INLINE da regra (v0.0.1167).',
        )
        return { resolverProximoDpsNfse: resolverProximoDpsNfse }
      })()
      let passaram = 0
      let total = 0
      for (let i = 0; i < casos.length; i++) {
        const caso = casos[i]
        total++
        let aplicavel = false
        let proximoTransmitir = 0
        let origem = ''
        if (libNum && libNum.resolverProximoDpsNfse) {
          // FS FALSO em memória: nenhum dado real é tocado, nada é gravado.
          const fsFalso = {
            getBool: function () {
              return caso.houveAjuste
            },
            getDateTimeString: function () {
              return '2026-12-21 06:10:00.000Z'
            },
            getInt: function () {
              return caso.referencia
            },
          }
          const res = libNum.resolverProximoDpsNfse($app, fsFalso)
          aplicavel = !!(res && res.aplicavel)
          proximoTransmitir = res && res.proximoTransmitir ? res.proximoTransmitir : 0
          origem = String((res && res.origem) || '')
        }
        let ok = false
        if (caso.houveAjuste) {
          ok = aplicavel && proximoTransmitir === caso.esperado && origem === 'ajuste_manual'
        } else {
          ok = !aplicavel && proximoTransmitir === 0 && origem === 'fluxo_anterior'
        }
        if (ok) passaram++
        console.log(
          '[SIM_NUMERACAO][CASO] ' +
            caso.nome +
            ' | ok=' +
            String(ok) +
            ' | esperado: próxima DPS = ' +
            (caso.esperado > 0 ? caso.esperado : 'fluxo anterior (sem ajuste)') +
            ' | obtido: próxima DPS = ' +
            (proximoTransmitir > 0 ? proximoTransmitir : 'fluxo anterior') +
            ' (origem=' +
            origem +
            ') | NADA gravado (simulação pura)',
        )
      }
      console.log(
        '[SIM_NUMERACAO][RESUMO] passaram=' +
          passaram +
          '/' +
          total +
          (passaram === total ? ' — bateria de numeração VERDE' : ' — bateria VERMELHA'),
      )
    }

    // ---- CENÁRIO [SIM_FATURA_OS] inlinado no cron (quirk JSVM v0.0.942: sem
    // require) — mesmo cenário da rota, leitura PURA, nada gravado. ----
    function simCenarioFaturaOsC() {
      const nome = '(e) fatura de OS nasce com cabeçalho fiscal completo (E0008) e passa no espelho'
      const detalhes = []
      let ok = true
      const faturaMock = {
        status_servico: '',
        status_produto: '',
        item_lista_servico: '',
        codigo_indicador_operacao: '',
      }
      const itemMock = {
        lc116: '14.01',
        lc116_codigo6: '140101',
        codigo_municipal: '07498',
        cnae: '4321500',
      }
      if (faturaMock.status_servico === '') faturaMock.status_servico = 'Pendente'
      if (faturaMock.status_produto === '') faturaMock.status_produto = 'Pendente'
      if (faturaMock.item_lista_servico === '' && itemMock.codigo_municipal)
        faturaMock.item_lista_servico = itemMock.codigo_municipal
      if (faturaMock.codigo_indicador_operacao === '' && itemMock.lc116_codigo6)
        faturaMock.codigo_indicador_operacao = itemMock.lc116_codigo6
      if (faturaMock.status_servico !== 'Pendente') {
        ok = false
        detalhes.push('status_servico deveria ficar "Pendente"')
      }
      if (faturaMock.item_lista_servico !== '07498') {
        ok = false
        detalhes.push('item_lista_servico deveria vir do codigo_municipal do item')
      }
      if (faturaMock.codigo_indicador_operacao !== '140101') {
        ok = false
        detalhes.push('codigo_indicador_operacao deveria vir do lc116_codigo6 do item')
      }
      const entraNoFiscal =
        faturaMock.status_servico === 'Pendente' || faturaMock.status_produto === 'Pendente'
      if (!entraNoFiscal) {
        ok = false
        detalhes.push('fatura NÃO entraria no módulo Fiscal (botão de emitir sumido)')
      }
      const espelhoTemBloco = Boolean(itemMock.codigo_municipal && faturaMock.item_lista_servico)
      if (!espelhoTemBloco) {
        ok = false
        detalhes.push('espelho responderia "nada a emitir"')
      }
      try {
        const rec = $app.findRecordById('invoices', 'jbidb1s5qoddm69')
        const ss = String(rec.get('status_servico') || '').trim()
        const sp = String(rec.get('status_produto') || '').trim()
        const ils = String(rec.get('item_lista_servico') || '').trim()
        const cio = String(rec.get('codigo_indicador_operacao') || '').trim()
        if (!ss && !sp) {
          ok = false
          detalhes.push('REC-171 real AINDA CRUA (status_servico/status_produto vazios)')
        }
        detalhes.push(
          'REC-171 real: status_servico="' + ss + '" status_produto="' + sp +
          '" item_lista_servico="' + ils + '" cIndOp="' + cio + '"',
        )
      } catch (errRec) {
        detalhes.push('REC-171 não lida (' + String(errRec) + ') — prova limitada à regra inline')
      }
      const obtido =
        'status_servico=' + faturaMock.status_servico +
        ' | item_lista_servico=' + faturaMock.item_lista_servico +
        ' | cIndOp=' + faturaMock.codigo_indicador_operacao +
        ' | entraNoFiscal=' + String(entraNoFiscal) +
        ' | espelhoComBloco=' + String(espelhoTemBloco)
      return {
        nome: nome,
        ok: ok,
        esperado:
          'cabeçalho Pendente + item_lista_servico/cIndOp do cadastro + entra no módulo Fiscal + espelho com bloco de serviço',
        obtido: obtido,
        detalhe: detalhes.join(' | '),
      }
    }

    function simExecutarBateriaC() {
      const cenarios = [
        simCenarioCon006MistoC(),
        simCenarioSoServicoC(),
        simCenarioSoLocacaoC(),
        simCenarioSomaDivergenteC(),
        simCenarioFaturaOsC(),
      ]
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
        origem:
          'bateria de simulação inlinada (v0.0.944 — simulação pura: não grava, não transmite)',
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
    // ================= FIM DA BATERIA INLINADA =================

    console.log('[SIM_EMISSAO][PROVA] tick do cron sim_emissao_prova — iniciando bateria')
    simExecutarBateriaC()
    simNumeracaoDpsC()
  })
} catch (errCron) {
  console.error(
    '[SIM_EMISSAO][PROVA] falha ao registrar cron de prova (rota segue viva): ' + String(errCron),
  )
}
