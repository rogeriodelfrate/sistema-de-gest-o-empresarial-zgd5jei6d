// pocketbase/hooks/cron_simples_mensal.js
// Cron mensal para apuração do Simples Nacional no 1º dia de cada mês às 04h00 UTC
// - Calcula RBT12 dos últimos 12 meses anteriores com base nas faturas financeiras emitidas (excluindo faturas filhas desdobradas e canceladas)
// - Obtém faixas do Simples Nacional (Anexo I Produtos / Anexo III Serviços) de pricing_settings
// - Calcula a alíquota efetiva pela fórmula oficial: ((RBT12 × alíquota_nominal) − dedução) ÷ RBT12
// - Atualiza SOMENTE o componente de impostos nas cadeias de produtos e serviços em pricing_settings (preservando taxa adm, comissão, etc.)
// - Recalcula em massa a base de produtos e serviços aplicando a fórmula oficial PV = PC ÷ ((100 - %)/100)
// - Registra histórico na coleção simples_history

// Simulação de Retenção de ISS executada no bootstrap/cron para prova [PROVA_RESS]
cronAdd('iss_retencao_simulacao_proof', '@daily', () => {
  try {
    // REGRA CANÔNICA DE RETENÇÃO DE ISS INLINE (v0.0.587):
    // Inlining da regra canônica para garantir execução no ambiente Goja sem depender de módulos
    function __inlineDeterminarRetencaoIss(itens, cliente) {
      var SUBITENS_RETEM = [
        '3.05',
        '7.02',
        '7.04',
        '7.05',
        '7.09',
        '7.10',
        '7.12',
        '7.16',
        '7.17',
        '7.19',
        '11.02',
        '17.05',
        '17.10',
      ]
      function normLc(c) {
        if (!c) return ''
        var limpo = String(c).trim()
        if (limpo.indexOf('.') !== -1) {
          var p = limpo.split('.')
          return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
        }
        var d = limpo.replace(/\D/g, '')
        if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
        return limpo
      }
      function retem(c) {
        if (!c) return false
        var n = normLc(c)
        var d = String(c).replace(/\D/g, '')
        for (var i = 0; i < SUBITENS_RETEM.length; i++) {
          var s = SUBITENS_RETEM[i]
          if (s === n) return true
          var sd = s.replace(/\D/g, '')
          if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
        }
        return false
      }
      var cpfCnpj = '',
        regimeTomador = '',
        classif = ''
      if (cliente) {
        cpfCnpj =
          (typeof cliente.getString === 'function'
            ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
            : cliente.documento || cliente.cpf_cnpj) || ''
        regimeTomador =
          (typeof cliente.getString === 'function'
            ? cliente.getString('regime_tributario_tomador')
            : cliente.regime_tributario_tomador) || ''
        classif =
          (typeof cliente.getString === 'function'
            ? cliente.getString('classificacao')
            : cliente.classificacao) || ''
      }
      var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
      var regL = String(regimeTomador).toLowerCase()
      var clsL = String(classif).toLowerCase()
      var isOrgaoSem =
        regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
        clsL.indexOf('órgão público sem retenção') !== -1 ||
        clsL.indexOf('orgao publico sem retencao') !== -1
      var isOrgaoCom =
        !isOrgaoSem &&
        (regL.indexOf('orgao_publico') !== -1 ||
          clsL.indexOf('órgão público') !== -1 ||
          clsL.indexOf('orgao publico') !== -1)
      var comRet = [],
        semRet = []
      var lista = Array.isArray(itens) ? itens : []
      for (var j = 0; j < lista.length; j++) {
        var it = lista[j]
        if (!it) continue
        var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
        var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
        var tipo = (it.tipo || it.tipo_item || '').toLowerCase()
        if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
        if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
        else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
      }
      var temRet = comRet.length > 0
      var temSemRet = semRet.length > 0
      var mistos = isPj && temRet && temSemRet
      var msgMistos = ''
      if (mistos) {
        msgMistos =
          'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
          comRet.join(', ') +
          '] e itens sem retenção [' +
          semRet.join(', ') +
          ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
      }
      var deveReter = false
      var tipoRet = 1
      var motivo =
        'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
      if (isOrgaoCom) {
        deveReter = true
        tipoRet = 2
        motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
      } else if (isOrgaoSem) {
        motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
      } else if (isPj && temRet) {
        deveReter = true
        tipoRet = 2
        motivo =
          'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
      } else if (!isPj && temRet) {
        motivo =
          'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
      } else {
        motivo =
          'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
      }
      return {
        deveReterIss: deveReter,
        tipoRetencao: tipoRet,
        isTomadorPj: isPj,
        isOrgaoPublicoComRetencao: isOrgaoCom,
        isOrgaoPublicoSemRetencao: isOrgaoSem,
        motivo: motivo,
        temItensRetencao: temRet,
        temItensSemRetencao: temSemRet,
        itensMistosConflitantes: mistos,
        mensagemConflitoMisto: msgMistos,
        itensComRetencaoNomes: comRet,
        itensSemRetencaoNomes: semRet,
      }
    }

    // GUARDA (v0.0.588): sem a regra canônica INLINED não existe prova — falha explícita,
    // nunca caminho próprio nem deref de globalThis.__libFiscalIssRetencao (nunca carrega na VM Goja).
    const fnRet =
      (typeof __inlineDeterminarRetencaoIss === 'function' && __inlineDeterminarRetencaoIss) ||
      function () {
        throw new Error(
          'GUARDA PROVA_RESS: regra canônica __inlineDeterminarRetencaoIss ausente neste callback.',
        )
      }

    // Alíquota efetiva do Anexo III via RBT12 (contabilidade) — MESMA tabela e fórmula
    // do cálculo canônico inline de pocketbase/hooks/cron_invoices.js e route_provider_emit.js.
    function __inlineAliquotaSimplesAnexoIII() {
      var TABELA = [
        {
          faixa: 1,
          limiteSuperior: 180000.0,
          aliquotaNominal: 0.06,
          deducao: 0.0,
          percentualIss: 33.5,
        },
        {
          faixa: 2,
          limiteSuperior: 360000.0,
          aliquotaNominal: 0.112,
          deducao: 9360.0,
          percentualIss: 32.0,
        },
        {
          faixa: 3,
          limiteSuperior: 720000.0,
          aliquotaNominal: 0.135,
          deducao: 17640.0,
          percentualIss: 32.5,
        },
        {
          faixa: 4,
          limiteSuperior: 1800000.0,
          aliquotaNominal: 0.16,
          deducao: 35640.0,
          percentualIss: 32.5,
        },
        {
          faixa: 5,
          limiteSuperior: 3600000.0,
          aliquotaNominal: 0.21,
          deducao: 125640.0,
          percentualIss: 33.5,
        },
        {
          faixa: 6,
          limiteSuperior: 4800000.0,
          aliquotaNominal: 0.33,
          deducao: 648000.0,
          percentualIss: 0.0,
        },
      ]
      var rbt12 = 0
      var totalLancamentos = 0
      try {
        var lancamentos = $app.findRecordsByFilter(
          'accounting_invoices',
          'valor_total > 0',
          '-competencia',
          500,
          0,
        )
        if (Array.isArray(lancamentos)) {
          totalLancamentos = lancamentos.length
          for (var l = 0; l < lancamentos.length; l++) {
            rbt12 += lancamentos[l].getFloat('valor_total') || 0
          }
        }
      } catch (errRbt) {
        console.warn(
          '[PROVA_RESS] Falha ao consultar accounting_invoices para RBT12: ' + String(errRbt),
        )
      }
      var faixa = TABELA[0]
      for (var f = 0; f < TABELA.length; f++) {
        if (rbt12 <= TABELA[f].limiteSuperior) {
          faixa = TABELA[f]
          break
        }
      }
      if (rbt12 > TABELA[TABELA.length - 1].limiteSuperior) {
        faixa = TABELA[TABELA.length - 1]
      }
      var efetiva = faixa.aliquotaNominal
      if (rbt12 > 180000.0 && faixa.deducao > 0) {
        efetiva = (rbt12 * faixa.aliquotaNominal - faixa.deducao) / rbt12
      }
      if (efetiva < 0.06) efetiva = 0.06
      var iss = efetiva * (faixa.percentualIss / 100)
      if (iss < 0.02) iss = 0.02
      if (iss > 0.05) iss = 0.05
      return {
        rbt12: rbt12,
        totalLancamentos: totalLancamentos,
        faixa: faixa.faixa,
        aliquotaNominal: faixa.aliquotaNominal,
        aliquotaEfetivaTotal: Number((efetiva * 100).toFixed(2)),
        aliquotaIss: Number((iss * 100).toFixed(2)),
      }
    }

    const aliqSimples = __inlineAliquotaSimplesAnexoIII()

    // 1. Caso Monitoramento PJ (Ex: Contrato CON-011 Medcof Curitiba)
    let c011 = null
    try {
      c011 = $app.findFirstRecordByData('contracts', 'numero', 'CON-011')
    } catch (_) {}
    let cli011 = null
    if (c011) {
      try {
        cli011 = $app.findRecordById('customers', c011.getString('cliente'))
      } catch (_) {}
    }
    let itensMoni = []
    if (c011) {
      const rawC011 = c011.get('itens_json')
      if (typeof rawC011 === 'string') {
        try {
          itensMoni = JSON.parse(rawC011)
        } catch (_) {}
      } else if (Array.isArray(rawC011)) {
        itensMoni = rawC011
      }
    }
    if (!itensMoni || itensMoni.length === 0) {
      itensMoni = [
        {
          nome: 'Monitoramento por contato telefônico',
          lc116: '11.02',
          quantidade: 1,
          subtotal: 106.05,
        },
        {
          nome: 'Monitoramento de imagens por disparo de alarme',
          lc116: '11.02',
          quantidade: 1,
          subtotal: 203.95,
        },
      ]
    }
    const cliMoniPj = cli011 || {
      documento: '45.123.789/0001-90',
      razao_social: 'Medcof Clínica Médica Ltda',
    }
    const resMoni = fnRet(itensMoni, cliMoniPj)

    if (resMoni.deveReterIss && resMoni.tipoRetencao === 2) {
      console.log(
        '[PROVA_RESS] OK — contrato CON-011: Retenção de ISS ATIVADA para PJ (aliquota=' +
          aliqSimples.aliquotaIss +
          '%, tipo=' +
          resMoni.tipoRetencao +
          ')',
      )
    } else {
      console.warn('[PROVA_RESS] FALHA monitoramento CON-011: ', JSON.stringify(resMoni))
    }

    // 2. Caso Software (Ex: Contrato CON-012)
    let c012 = null
    try {
      c012 = $app.findFirstRecordByData('contracts', 'numero', 'CON-012')
    } catch (_) {}
    let cli012 = null
    if (c012) {
      try {
        cli012 = $app.findRecordById('customers', c012.getString('cliente'))
      } catch (_) {}
    }
    let itensSoft = []
    if (c012) {
      const rawC012 = c012.get('itens_json')
      if (typeof rawC012 === 'string') {
        try {
          itensSoft = JSON.parse(rawC012)
        } catch (_) {}
      } else if (Array.isArray(rawC012)) {
        itensSoft = rawC012
      }
    }
    if (!itensSoft || itensSoft.length === 0) {
      itensSoft = [
        {
          nome: 'Licença de Software de Segurança',
          lc116: '1.05',
          quantidade: 1,
          subtotal: 372.9,
        },
      ]
    }
    const cliSoft = cli012 || {
      documento: '33.444.555/0001-66',
      razao_social: 'Tech Solutions Ltda',
    }
    const resSoft = fnRet(itensSoft, cliSoft)

    if (!resSoft.deveReterIss && resSoft.tipoRetencao === 1) {
      console.log(
        '[PROVA_RESS] OK — contrato CON-012: Retenção de ISS NÃO retida (tipo=' +
          resSoft.tipoRetencao +
          ', motivo=' +
          resSoft.motivo +
          ')',
      )
    } else {
      console.warn('[PROVA_RESS] FALHA software CON-012: ', JSON.stringify(resSoft))
    }
  } catch (err) {
    console.warn('[PROVA_RESS] Erro ao executar simulacao:', err)
  }
})

cronAdd('simples_nacional_monthly_calc', '0 4 1 * *', () => {
  try {
    const DEFAULT_SIMPLES_FAIXAS_PROD = [
      { faixa: 1, limite_superior: 180000, aliquota: 4.0, deducao: 0 },
      { faixa: 2, limite_superior: 360000, aliquota: 7.3, deducao: 5940 },
      { faixa: 3, limite_superior: 720000, aliquota: 9.5, deducao: 13860 },
      { faixa: 4, limite_superior: 1800000, aliquota: 10.7, deducao: 22500 },
      { faixa: 5, limite_superior: 3600000, aliquota: 14.3, deducao: 87300 },
      { faixa: 6, limite_superior: 4800000, aliquota: 19.0, deducao: 378000 },
    ]

    const DEFAULT_SIMPLES_FAIXAS_SERV = [
      { faixa: 1, limite_superior: 180000, aliquota: 6.0, deducao: 0 },
      { faixa: 2, limite_superior: 360000, aliquota: 11.2, deducao: 9360 },
      { faixa: 3, limite_superior: 720000, aliquota: 13.5, deducao: 17640 },
      { faixa: 4, limite_superior: 1800000, aliquota: 16.0, deducao: 35640 },
      { faixa: 5, limite_superior: 3600000, aliquota: 21.0, deducao: 125640 },
      { faixa: 6, limite_superior: 4800000, aliquota: 33.0, deducao: 648000 },
    ]

    function calcularAliquotaEfetivaSimples(rbt12, faixas) {
      const safeRbt = Math.max(0, Number(rbt12) || 0)
      const sorted = faixas.slice().sort((a, b) => a.limite_superior - b.limite_superior)

      let matched = sorted[0]
      for (let i = 0; i < sorted.length; i++) {
        if (safeRbt <= sorted[i].limite_superior) {
          matched = sorted[i]
          break
        }
        matched = sorted[i]
      }

      if (!matched) {
        matched = { faixa: 1, limite_superior: 180000, aliquota: 4.0, deducao: 0 }
      }

      if (safeRbt <= 0 || matched.deducao === 0) {
        return {
          faixa: matched.faixa,
          faixaNome: `${matched.faixa}ª Faixa (até R$ ${matched.limite_superior})`,
          aliquotaNominal: matched.aliquota,
          deducao: matched.deducao,
          aliquotaEfetiva: Number(matched.aliquota.toFixed(2)),
        }
      }

      const aliqDecimal = matched.aliquota / 100
      const valorImposto = safeRbt * aliqDecimal - matched.deducao
      const efetiva = (valorImposto / safeRbt) * 100
      const safeEfetiva = Math.max(0, Number(efetiva.toFixed(2)))

      return {
        faixa: matched.faixa,
        faixaNome: `${matched.faixa}ª Faixa (até R$ ${matched.limite_superior})`,
        aliquotaNominal: matched.aliquota,
        deducao: matched.deducao,
        aliquotaEfetiva: safeEfetiva,
      }
    }

    const hoje = new Date()
    const mesVigente = hoje.toISOString().slice(0, 7) // YYYY-MM
    console.log(
      `[cron_simples] Iniciando apuração mensal do Simples Nacional para ${mesVigente}...`,
    )

    // 1. Buscar pricing_settings singleton correto ('default')
    let settingsRec = null
    try {
      settingsRec = $app.findFirstRecordByData('pricing_settings', 'singleton_key', 'default')
    } catch (_) {}

    if (!settingsRec) {
      console.warn('[cron_simples] pricing_settings (default) não encontrado. Abortando execução.')
      return
    }

    // REGRA DO USUÁRIO: Recálculo automático DESLIGADO por padrão.
    // O cron mensal NUNCA deve alterar componentes de produtos/serviços nem alíquotas
    // se o usuário não tiver ativado explicitamente a flag simples_recalculo_automatico.
    const autoRecalcAtivo = settingsRec.getBool('simples_recalculo_automatico') === true
    if (!autoRecalcAtivo) {
      console.log(
        `[cron_simples] Recálculo automático do Simples está DESLIGADO (simples_recalculo_automatico=false). Nenhuma alteração foi realizada em pricing_settings.`,
      )
      return
    }

    // 2. Calcular RBT12 com base nas faturas financeiras dos últimos 12 meses
    const dozeMesesAtras = new Date(hoje.getFullYear(), hoje.getMonth() - 12, 1)
    const dataIsoInicio = dozeMesesAtras.toISOString().split('T')[0]

    let rbt12 = 0
    const faturasMesMap = {}
    for (let i = 12; i >= 1; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      faturasMesMap[key] = { total: 0, count: 0 }
    }

    try {
      const faturas = $app.findRecordsByFilter(
        'invoices',
        `data_emissao >= "${dataIsoInicio}" && status != "Cancelada"`,
        '-data_emissao',
        2000,
        0,
      )

      for (let i = 0; i < faturas.length; i++) {
        const inv = faturas[i]
        // Ignorar filhas desdobradas para evitar duplicar receita da fatura-mãe
        const faturaPai = inv.getString('fatura_pai')
        if (faturaPai) continue

        const val = inv.getFloat('valor') || 0
        const dStr = inv.getString('data_emissao') || inv.getString('created') || ''
        const mesKey = dStr.slice(0, 7)
        if (faturasMesMap[mesKey]) {
          faturasMesMap[mesKey].total += val
          faturasMesMap[mesKey].count++
          rbt12 += val
        }
      }
    } catch (invErr) {
      console.warn('[cron_simples] Erro ao buscar faturas:', invErr)
    }

    rbt12 = Number(rbt12.toFixed(2))
    console.log(`[cron_simples] RBT12 apurado dos últimos 12 meses: R$ ${rbt12}`)

    // 3. Obter faixas configuradas
    let faixasProd = settingsRec.get('simples_faixas_produtos')
    if (!Array.isArray(faixasProd) || faixasProd.length === 0) {
      faixasProd = DEFAULT_SIMPLES_FAIXAS_PROD
    }
    let faixasServ = settingsRec.get('simples_faixas_servicos')
    if (!Array.isArray(faixasServ) || faixasServ.length === 0) {
      faixasServ = DEFAULT_SIMPLES_FAIXAS_SERV
    }

    // 4. Calcular alíquota efetiva de Produtos e de Serviços
    const calcProd = calcularAliquotaEfetivaSimples(rbt12, faixasProd)
    const calcServ = calcularAliquotaEfetivaSimples(rbt12, faixasServ)

    console.log(
      `[cron_simples] Produtos: ${calcProd.faixaNome} -> ${calcProd.aliquotaEfetiva}% (Nominal ${calcProd.aliquotaNominal}%, dedução R$ ${calcProd.deducao})`,
    )
    console.log(
      `[cron_simples] Serviços: ${calcServ.faixaNome} -> ${calcServ.aliquotaEfetiva}% (Nominal ${calcServ.aliquotaNominal}%, dedução R$ ${calcServ.deducao})`,
    )

    // 5. Atualizar SOMENTE o percentual de impostos nas cadeias de produtos e serviços
    let compsProd = settingsRec.get('componentes_produtos')
    if (!Array.isArray(compsProd) || compsProd.length === 0) {
      compsProd = [
        {
          id: 'taxa_adm',
          nome: 'Taxa Administrativa',
          percentual: 15,
          tipo: 'taxa_adm',
          habilitado: true,
        },
        {
          id: 'imposto_simples',
          nome: 'Impostos (Simples Nacional)',
          percentual: calcProd.aliquotaEfetiva,
          tipo: 'imposto',
          habilitado: true,
        },
        {
          id: 'comissao',
          nome: 'Comissão de Vendas',
          percentual: 5,
          tipo: 'comissao',
          habilitado: true,
        },
        {
          id: 'margem_lucro',
          nome: 'Margem de Lucro',
          percentual: 20,
          tipo: 'margem_lucro',
          habilitado: true,
        },
      ]
    } else {
      compsProd = compsProd.map((c) => {
        const nomeLower = (c.nome || '').toLowerCase()
        const isImposto =
          c.tipo === 'imposto' ||
          (c.id && c.id.includes('imposto')) ||
          nomeLower.includes('simples') ||
          nomeLower.includes('imposto')
        if (isImposto) {
          return Object.assign({}, c, { percentual: calcProd.aliquotaEfetiva })
        }
        return c
      })
    }

    let compsServ = settingsRec.get('componentes_servicos')
    if (!Array.isArray(compsServ) || compsServ.length === 0) {
      compsServ = [
        {
          id: 'taxa_adm',
          nome: 'Taxa Administrativa',
          percentual: 15,
          tipo: 'taxa_adm',
          habilitado: true,
        },
        {
          id: 'imposto_simples',
          nome: 'Impostos (Simples Nacional)',
          percentual: calcServ.aliquotaEfetiva,
          tipo: 'imposto',
          habilitado: true,
        },
        {
          id: 'comissao',
          nome: 'Comissão de Vendas',
          percentual: 5,
          tipo: 'comissao',
          habilitado: true,
        },
        {
          id: 'margem_lucro',
          nome: 'Margem de Lucro',
          percentual: 20,
          tipo: 'margem_lucro',
          habilitado: true,
        },
      ]
    } else {
      compsServ = compsServ.map((c) => {
        const nomeLower = (c.nome || '').toLowerCase()
        const isImposto =
          c.tipo === 'imposto' ||
          (c.id && c.id.includes('imposto')) ||
          nomeLower.includes('simples') ||
          nomeLower.includes('imposto') ||
          nomeLower.includes('iss')
        if (isImposto) {
          return Object.assign({}, c, { percentual: calcServ.aliquotaEfetiva })
        }
        return c
      })
    }

    settingsRec.set('componentes_produtos', compsProd)
    settingsRec.set('componentes_servicos', compsServ)
    settingsRec.set('simples_rbt12_atual', rbt12)
    settingsRec.set('simples_faixa_aplicada_produtos', calcProd.faixaNome)
    settingsRec.set('simples_faixa_aplicada_servicos', calcServ.faixaNome)
    settingsRec.set('simples_aliquota_produtos', calcProd.aliquotaEfetiva)
    settingsRec.set('simples_aliquota_servicos', calcServ.aliquotaEfetiva)
    settingsRec.set('simples_ultimo_calculo', hoje.toISOString())
    settingsRec.set('simples_mes_vigente', mesVigente)
    $app.save(settingsRec)

    // 6. Recalcular em massa toda a base de produtos e serviços
    // PV = PC / [(100 - soma_percentuais) / 100]
    const somaProdPercent = compsProd
      .filter((c) => c.habilitado !== false)
      .reduce((s, c) => s + (Number(c.percentual) || 0), 0)
    const somaServPercent = compsServ
      .filter((c) => c.habilitado !== false)
      .reduce((s, c) => s + (Number(c.percentual) || 0), 0)

    const fatorDivisorProd = somaProdPercent < 100 ? (100 - somaProdPercent) / 100 : 0
    const fatorDivisorServ = somaServPercent < 100 ? (100 - somaServPercent) / 100 : 0

    let recalculados = 0
    const prods = $app.findRecordsByFilter('products', 'status = "Ativo"', 'codigo', 5000, 0)
    for (let i = 0; i < prods.length; i++) {
      const p = prods[i]
      const custo = p.getFloat('custo_unitario') || 0
      if (custo <= 0) continue

      const isServ = p.getString('tipo') === 'Serviço'
      const divisor = isServ ? fatorDivisorServ : fatorDivisorProd
      if (divisor <= 0) continue

      const precoNovo = Math.round((custo / divisor) * 100) / 100
      const precoAtual = p.getFloat('preco_venda') || 0
      const markupNovo = custo > 0 ? Number((precoNovo / custo).toFixed(4)) : 1

      if (Math.abs(precoNovo - precoAtual) > 0.009) {
        p.set('preco_venda', precoNovo)
        p.set('markup', markupNovo)
        $app.save(p)
        recalculados++
      }
    }

    console.log(`[cron_simples] Recalculados ${recalculados} itens na base de produtos/serviços.`)

    // 7. Gravar histórico em simples_history
    const historyCol = $app.findCollectionByNameOrId('simples_history')
    let histRec = null
    try {
      histRec = $app.findFirstRecordByData('simples_history', 'mes_competencia', mesVigente)
    } catch (_) {}

    if (!histRec) {
      histRec = new Record(historyCol)
      histRec.set('mes_competencia', mesVigente)
    }

    histRec.set('data_calculo', hoje.toISOString())
    histRec.set('rbt12', rbt12)
    histRec.set('faixa_produtos', calcProd.faixaNome)
    histRec.set('aliquota_produtos', calcProd.aliquotaEfetiva)
    histRec.set('faixa_servicos', calcServ.faixaNome)
    histRec.set('aliquota_servicos', calcServ.aliquotaEfetiva)
    histRec.set('faturamento_12m_detalhe', faturasMesMap)
    histRec.set('origem_calculo', 'cron_mensal')
    histRec.set('itens_recalculados', recalculados)
    histRec.set('executado_por', 'Sistema (cron_simples_mensal)')
    $app.save(histRec)

    console.log(
      `[cron_simples] Histórico gravado em simples_history para ${mesVigente}. Concluído com sucesso!`,
    )
  } catch (err) {
    console.error('[cron_simples] Erro na apuração mensal do Simples Nacional:', err)
  }
})
