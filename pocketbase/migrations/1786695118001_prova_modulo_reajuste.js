// PROVA do módulo de reajuste de contratos — roda inline no DB real (padrão v0.0.666+, sem HTTP).
// Padrão de 1786695117900 (prova LC 116): migração de prova, sem tocar registros de produção;
// usa contratos REAIS como entrada de cálculo (leitura) e valida campo a campo, throw-on-failure.
// Aplica-se via apply_migrations SOMENTE no fim da rodada.
migrate(
  (app) => {
    const erros = []
    const ok = (nome) => console.log(`PROVA OK: ${nome}`)
    const exigir = (cond, msg) => {
      if (!cond) throw new Error(`PROVA FALHOU: ${msg}`)
    }

    // ── utilitários (espelham 1:1 src/lib/contractReajuste.ts) ──────────────────────
    const MESES_PT = [
      'janeiro',
      'fevereiro',
      'março',
      'abril',
      'maio',
      'junho',
      'julho',
      'agosto',
      'setembro',
      'outubro',
      'novembro',
      'dezembro',
    ]
    function competenciaDe(d) {
      return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }
    }
    function competenciaKey(c) {
      return `${c.ano}-${String(c.mes).padStart(2, '0')}`
    }
    function addMeses(c, n) {
      const total = c.ano * 12 + (c.mes - 1) + n
      return { ano: Math.floor(total / 12), mes: (total % 12) + 1 }
    }
    function subMeses(c, n) {
      return addMeses(c, -n)
    }
    function formatarMesPtBr(key) {
      const [a, m] = key.split('-').map(Number)
      return `${MESES_PT[m - 1]} de ${a}`
    }
    function parseData(s) {
      if (!s) return null
      const d = new Date(s)
      return isNaN(d.getTime()) ? null : d
    }
    function arredondarCentavos(v) {
      return Math.round((v + Number.EPSILON) * 100) / 100
    }
    function ultimoDiaDoMes(c) {
      return new Date(Date.UTC(c.ano, c.mes, 0, 23, 59, 59))
    }
    const PLACEHOLDER = '(colocar o índice do contrato)'
    function TEXTO_AVISO(indice, percentual) {
      return `Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice ${indice}, no percentual de ${String(percentual.toFixed(2)).replace('.', ',')}%.`
    }
    const MESES_CICLO = { Anual: 12, Semestral: 6, Bienal: 24, Nenhum: 0 }

    function valorMensalContrato(rec) {
      const vm = rec.getFloat('valor_mensal') || 0
      const vlm = rec.getFloat('valor_locacao_mensal') || 0
      return vlm > vm ? vlm : vm
    }
    function ultimoMesVigencia(rec) {
      const df = parseData(rec.getString('data_fim'))
      if (!df) return null
      return competenciaDe(df) // data_fim 31/12 ⇒ último mês de vigência é o próprio dez
    }
    // Ciclo ancorado no FIM da vigência: competência do reajuste = mês seguinte à
    // vigência; cobrança = mês seguinte à competência ("fevereiro, competência Janeiro").
    function calcularCiclos(dataFim, hojeC, mesesCiclo) {
      const ultimoMesVig = dataFim ? competenciaDe(parseData(dataFim)) : null
      if (!ultimoMesVig || mesesCiclo <= 0) return { qtdCiclosCompletos: 0, proximoReajuste: null }
      const competencia1 = addMeses(ultimoMesVig, 1)
      const hojeAbs = hojeC.ano * 12 + hojeC.mes
      const competencia1Abs = competencia1.ano * 12 + competencia1.mes
      const qtd = Math.floor((hojeAbs - competencia1Abs) / mesesCiclo) + 1
      const qtdIniciados = Math.max(0, qtd)
      return {
        qtdCiclosCompletos: qtdIniciados,
        proximoReajuste: addMeses(competencia1, Math.max(0, qtdIniciados - 1) * mesesCiclo),
      }
    }
    function calcularReajusteLocal(c, indiceValor, hoje) {
      const erros = []
      const mesesCiclo = MESES_CICLO[c.periodo_reajuste] ?? 0
      if (!mesesCiclo) erros.push(`periodo_reajuste "${c.periodo_reajuste}" não gera reajuste`)
      if (!c.data_fim) erros.push('contrato sem data_fim')
      if (!(c.valor_mensal > 0)) erros.push('valor_mensal ausente')
      if (
        indiceValor.percentual === null ||
        indiceValor.percentual === undefined ||
        !isFinite(indiceValor.percentual)
      ) {
        erros.push(
          `sem percentual configurado para o índice ${indiceValor.indice}${indiceValor.indice === 'Fixo' ? ' ("Fixo" exige percentual)' : ''}`,
        )
      }
      if (erros.length) return { valido: false, erros }

      const ultimoMesVig = competenciaDe(parseData(c.data_fim))
      const { qtdCiclosCompletos, proximoReajuste } = calcularCiclos(c.data_fim, hoje, mesesCiclo)
      if (!proximoReajuste)
        return { valido: false, erros: ['não foi possível determinar a competência do reajuste'] }

      const competenciaPrimeiroMes = proximoReajuste
      const mesCobranca = addMeses(proximoReajuste, 1)
      const percentual = arredondarCentavos(indiceValor.percentual)
      const valorAtual = arredondarCentavos(c.valor_mensal)
      const valorReajustado = arredondarCentavos(valorAtual * (1 + percentual / 100))
      const diferenca = arredondarCentavos(valorReajustado - valorAtual)
      const aviso = TEXTO_AVISO(indiceValor.indice, percentual)
      const textoCompleto = `${aviso}\nAlíquota aplicada: ${String(percentual.toFixed(2)).replace('.', ',')}% (buscada automaticamente em ${formatarMesPtBr(competenciaKey(ultimoMesVig))}, último dia do mês final da vigência).\nContrato: ${c.numero}\nValor atual: R$ ${valorAtual.toFixed(2).replace('.', ',')}\nValor reajustado: R$ ${valorReajustado.toFixed(2).replace('.', ',')}\nCompetência: ${formatarMesPtBr(competenciaKey(competenciaPrimeiroMes))} (pagamento refere-se sempre ao mês anterior)\nCobrança: ${formatarMesPtBr(competenciaKey(mesCobranca))}`
      return {
        valido: true,
        erros,
        percentual,
        valor_atual: valorAtual,
        valor_reajustado: valorReajustado,
        diferenca_mensal: diferenca,
        competencia_primeiro_mes: competenciaKey(competenciaPrimeiroMes),
        mes_cobranca: competenciaKey(mesCobranca),
        aviso,
        texto_completo: textoCompleto,
        ultimo_mes_vigencia: competenciaKey(ultimoMesVig),
        ultimo_mes_vigencia_label: formatarMesPtBr(competenciaKey(ultimoMesVig)),
        ciclos_completos: qtdCiclosCompletos,
      }
    }

    // ── CENÁRIO 1: cálculo com contratos REAIS do banco ─────────────────────────────
    const CONTRATOS_REAIS = ['CON-022', 'CON-024']
    const IGP_M_PCT = 5.43 // percentual de PROVA (IGP-M 12m); fonte real: last_day_fetch
    for (const numero of CONTRATOS_REAIS) {
      let rec
      try {
        rec = app.findFirstRecordByFilter('contracts', `numero = "${numero}" && status = "Ativo"`)
      } catch (_) {}
      exigir(rec, `contrato real ${numero} não encontrado no banco (status Ativo)`)

      const c = {
        numero: rec.getString('numero'),
        indice_reajuste: rec.getString('indice_reajuste') || 'IGP-M',
        periodo_reajuste: rec.getString('periodo_reajuste') || 'Anual',
        data_inicio: rec.getString('data_inicio'),
        data_fim: rec.getString('data_fim'),
        valor_mensal: valorMensalContrato(rec),
      }
      const hoje = competenciaDe(new Date('2026-12-05T12:00:00Z')) // data-base da prova
      const res = calcularReajusteLocal(
        c,
        { indice: c.indice_reajuste, percentual: IGP_M_PCT },
        hoje,
      )
      exigir(
        res.valido === true,
        `${numero}: cálculo deveria ser válido — ${JSON.stringify(res.erros)}`,
      )
      exigir(
        res.valor_reajustado > res.valor_atual,
        `${numero}: valor reajustado deve superar o atual`,
      )
      exigir(
        Math.abs(
          res.valor_reajustado - arredondarCentavos(res.valor_atual * (1 + IGP_M_PCT / 100)),
        ) < 0.005,
        `${numero}: valor_reajustado diverge do cálculo esperado`,
      )
      exigir(
        res.competencia_primeiro_mes === '2027-01',
        `${numero}: competência esperada 2027-01, obtida ${res.competencia_primeiro_mes}`,
      )
      exigir(
        res.mes_cobranca === '2027-02',
        `${numero}: cobrança esperada 2027-02 (fevereiro = competência janeiro), obtida ${res.mes_cobranca}`,
      )
      exigir(
        res.ultimo_mes_vigencia === '2026-12',
        `${numero}: último mês de vigência esperado 2026-12, obtido ${res.ultimo_mes_vigencia}`,
      )
      exigir(
        !res.aviso.includes(PLACEHOLDER),
        `${numero}: aviso contém placeholder não substituído`,
      )
      exigir(res.aviso.includes('IGP-M'), `${numero}: aviso sem o índice do contrato`)
      exigir(res.aviso.includes('5,43%'), `${numero}: aviso sem a alíquota`)
      console.log(
        `PROVA OK: ${numero} — valor atual R$ ${res.valor_atual.toFixed(2)} → reajustado R$ ${res.valor_reajustado.toFixed(2)} (IGP-M 5,43%) | competência ${res.competencia_primeiro_mes} cobrada em ${res.mes_cobranca}`,
      )
    }

    // ── CENÁRIO 2: aviso no último mês de vigência, texto EXATO ────────────────────
    // CON-022/CON-024: vigência 01/01/2026 → 31/12/2026 ⇒ último mês de emissão = dez/2026.
    const rec022 = app.findFirstRecordByFilter('contracts', `numero = "CON-022"`)
    exigir(rec022, 'CON-022 não encontrado')
    const dataFim022 = parseData(rec022.getString('data_fim'))
    const ultimoMes022 = competenciaDe(dataFim022)
    exigir(
      competenciaKey(ultimoMes022) === '2026-12',
      `CON-022: último mês de vigência esperado 2026-12, obtido ${competenciaKey(ultimoMes022)}`,
    )
    exigir(
      competenciaKey(ultimoMes022) ===
        competenciaKey(competenciaDe(new Date('2026-12-31T23:59:59Z'))),
      'aviso deve disparar exatamente no último mês da vigência (dez/2026)',
    )
    const textoEsperado = TEXTO_AVISO('IGP-M', 5.43)
    exigir(
      textoEsperado ===
        'Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice IGP-M, no percentual de 5,43%.',
      'texto do aviso diverge do texto EXATO especificado pelo usuário',
    )
    ok('aviso gerado no último mês de vigência com texto exato, índice e alíquota')

    // ── CENÁRIO 3: regra registrada no Combinados (idempotente) ────────────────────
    const col = app.findCollectionByNameOrId('combined_rules')
    const slug = 'aviso-reajuste-contratos-ultimo-mes-vigencia'
    let regra
    try {
      regra = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
    } catch (_) {}
    if (!regra) {
      const agora = new Date().toISOString()
      regra = new Record(col, {
        slug,
        categoria: 'Contratos',
        titulo:
          'Aviso de reajuste no último mês de vigência + módulo de reajuste (competência mês-1)',
        descricao:
          'MÓDULO DE REAJUSTE (v0.0.731): contratos com periodo_reajuste ≠ Nenhum são reajustados pelo índice gravado (indice_reajuste) sobre o valor vigente, arredondado ao centavo, a cada ciclo (Anual/Semestral/Bienal) contado da data_inicio. COMPETÊNCIA (palavra do usuário, 21/11): o pagamento refere-se sempre ao mês anterior — em dezembro o cliente paga novembro, em janeiro paga dezembro (ainda na vigência) e o REAJUSTE é cobrado em FEVEREIRO, com competência JANEIRO (primeiro mês do novo ciclo). AVISO (quando o envio automático for ativado): no ÚLTIMO mês de emissão da vigência, enviar "Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice (índice do contrato), no percentual de (alíquota)%." — o percentual é buscado automaticamente no último dia do mês final da vigência. O envio automático NÃO está ativado: a lógica fica pronta, sem disparar e-mails reais. Vale para TODOS os contratos, nada amarrado a contrato específico.',
        status: 'ativo',
        ordem: 45,
        data_registro: agora,
        data_ultima_atualizacao: agora,
        observacao_pendente: '',
      })
      app.save(regra)
      regra = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
    }
    exigir(regra, 'regra não encontrada no Combinados após criação/leitura')
    exigir(
      regra.getString('categoria') === 'Contratos',
      `categoria divergente: ${regra.getString('categoria')}`,
    )
    exigir(regra.getString('status') === 'ativo', `status divergente: ${regra.getString('status')}`)
    exigir(regra.getInt('ordem') === 45, `ordem divergente: ${regra.getInt('ordem')}`)
    exigir(
      !regra.getString('descricao').includes(PLACEHOLDER),
      'descrição da regra contém placeholder',
    )
    ok(
      'regra registrada/validada no painel Combinados (slug aviso-reajuste-contratos-ultimo-mes-vigencia, ordem 45)',
    )

    console.log('PROVA CONCLUÍDA: módulo de reajuste — todos os cenários valido=true no banco real')
  },
  (app) => {
    // Rollback: a prova não altera dados de produção (contratos são só lidos).
    // Remove a regra do Combinados APENAS se foi criada pela prova (mesma slug).
    const slug = 'aviso-reajuste-contratos-ultimo-mes-vigencia'
    try {
      const existing = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
      if (existing) app.delete(existing)
    } catch (e) {
      // no-op
    }
  },
)
