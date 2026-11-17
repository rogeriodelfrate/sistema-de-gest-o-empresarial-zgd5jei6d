/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// PROVA_CSV_CONTAB_004 — Prova inline (sem auto-chamada HTTP; lição
// PROVA_CONTAB_666): replica o pipeline do CSV novo (buildContabBlocos +
// buildContabCsv do front) contra os dados REAIS de 2026-11 no banco.
//
// IDENTIFICADORES REAIS (conferidos ao vivo em accounting_invoices):
//   filtro = competencia="2026-11" && origem_lancamento="sistema"
//   NUNCA procurar por numero_nota="NFS-044"/"REC-005" — esses números
//   NÃO existem no banco (a antiga REC-005 hoje é numero_nota="24691").
//
// NÃO altera estrutura nem dados — só lê.
// =====================================================================
migrate((app) => {
  const labelMes = 'Novembro/2026'
  const log = (k, v) => console.log('[PROVA_CSV_CONTAB_004] ' + k + ': ' + JSON.stringify(v))

  // ---- helpers (espelhos 1:1 do contabCanceladasCsv.ts) ----
  const escapeCell = (v) => {
    const s = String(v == null ? '' : v)
      .replace(/\r?\n/g, ' ')
      .trim()
    if (s.indexOf(';') >= 0 || s.indexOf('"') >= 0) return '"' + s.replace(/"/g, '""') + '"'
    return s
  }

  const fmtData = (iso) => {
    if (!iso) return ''
    const only = String(iso).split(' ')[0].split('T')[0]
    const parts = only.split('-')
    if (parts.length !== 3) return only
    return parts[2] + '/' + parts[1] + '/' + parts[0]
  }

  const fmtValorPtBr = (v) => {
    const n = typeof v === 'number' && isFinite(v) ? v : 0
    const partes = Math.abs(n).toFixed(2).split('.')
    const inteira = partes[0]
    const decimal = partes[1]
    const milhar = inteira.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    return (n < 0 ? '-' : '') + milhar + ',' + decimal
  }

  const tipoLegivel = (tipo, bipartida) => {
    if (bipartida) return 'Serviço + Produto'
    if (tipo === 'produto') return 'Produto'
    if (tipo === 'servico') return 'Serviço'
    return 'Não informado'
  }

  const HEAD_AUT = 'Número;Data emissão;Cliente;Tipo;Valor (R$);Status'
  const HEAD_CAN = 'Número;Data emissão;Cliente;Tipo;Valor (R$);Status;Motivo do cancelamento'

  const linhaAut = (l) =>
    [
      escapeCell(l.numero || '(sem número)'),
      fmtData(l.data),
      escapeCell(l.cliente),
      tipoLegivel(l.tipo, l.bipartida),
      fmtValorPtBr(l.valor),
      escapeCell(l.situacao || 'Autorizada'),
    ].join(';')

  const linhaCan = (l) =>
    [
      escapeCell(l.numero || '(sem número)'),
      fmtData(l.data),
      escapeCell(l.cliente),
      tipoLegivel(l.tipo, l.bipartida),
      fmtValorPtBr(l.valor),
      escapeCell(l.situacao || 'Cancelada'),
      escapeCell(l.motivo || '(sem motivo registrado)'),
    ].join(';')

  const somar = (arr) =>
    arr.reduce(function (a, l) {
      return a + (typeof l.valor === 'number' && isFinite(l.valor) ? l.valor : 0)
    }, 0)

  // MESMA montagem do buildContabCsv — usada para o mês real e p/ seção vazia
  const buildCsv = (label, autorizadas, canceladas) => {
    const lines = []
    lines.push('Contabilidade — Competência ' + label)
    lines.push(
      'Total autorizadas: R$ ' +
        fmtValorPtBr(somar(autorizadas)) +
        ' | Qtde autorizadas: ' +
        autorizadas.length +
        ' | Total canceladas: R$ ' +
        fmtValorPtBr(somar(canceladas)) +
        ' | Qtde canceladas: ' +
        canceladas.length,
    )
    lines.push('')
    lines.push('=== NOTAS AUTORIZADAS (somam ao faturamento) ===')
    lines.push(HEAD_AUT)
    if (autorizadas.length === 0) lines.push('(nenhuma nota no período)')
    else {
      autorizadas.forEach(function (l) {
        lines.push(linhaAut(l))
      })
      lines.push('TOTAL AUTORIZADAS; ; ; ;' + fmtValorPtBr(somar(autorizadas)) + '; ')
    }
    lines.push('')
    lines.push('=== NOTAS CANCELADAS (não somam) ===')
    lines.push(HEAD_CAN)
    if (canceladas.length === 0) lines.push('(nenhuma nota no período)')
    else {
      canceladas.forEach(function (l) {
        lines.push(linhaCan(l))
      })
      lines.push('TOTAL CANCELADAS (não somam); ; ; ;' + fmtValorPtBr(somar(canceladas)) + '; ; ')
    }
    return lines.join('\r\n')
  }

  // ---- dados REAIS do banco (mesma leitura do front) ----
  // Filtro pelos identificadores que EXISTEM no banco.
  const ativos = app.findRecordsByFilter(
    'accounting_invoices',
    'competencia = "2026-11" && origem_lancamento = "sistema" && status_lancamento = "ativo"',
    'data_emissao',
    500,
    0,
  )

  const cancelados = app.findRecordsByFilter(
    'accounting_invoices',
    'competencia = "2026-11" && origem_lancamento = "sistema" && status_lancamento = "cancelado"',
    'data_emissao',
    500,
    0,
  )

  const toLinha = (r) => ({
    numero: String(r.getString('numero_nota') || ''),
    data: String(r.getString('data_emissao') || ''),
    cliente: String(r.getString('cliente') || ''),
    tipo: String(r.getString('tipo') || ''),
    bipartida: false,
    valor: r.getFloat('valor_total'),
    situacao: r.getString('status_lancamento') === 'cancelado' ? 'Cancelada' : 'Autorizada',
    motivo: String(r.getString('cancel_motivo') || ''),
  })

  const csv = buildCsv(labelMes, ativos.map(toLinha), cancelados.map(toLinha))
  log('csv_novembro_2026', csv)

  // ---- verificação ----
  const tem = (s) => csv.indexOf(s) >= 0
  const somaAtivos = somar(ativos.map(toLinha))
  const somaAtivosCentavos = Math.round(somaAtivos * 100)
  const csvCanceladas = cancelados.map(toLinha)

  const checks = {
    // (estrutura) título, totais e seções
    titulo: tem('Contabilidade — Competência Novembro/2026'),
    total_autorizadas_7030_23: tem('Total autorizadas: R$ 7.030,23 | Qtde autorizadas: 4'),
    total_canceladas_5551_14: tem('Total canceladas: R$ 5.551,14 | Qtde canceladas: 3'),
    secao_autorizadas: tem('=== NOTAS AUTORIZADAS (somam ao faturamento) ==='),
    secao_canceladas: tem('=== NOTAS CANCELADAS (não somam) ==='),
    cabecalho_autorizadas: tem(HEAD_AUT),
    cabecalho_canceladas: tem(HEAD_CAN),
    // (a) os 4 ativos reais de 2026-11, pelos números reais do banco
    nota_32_4116: tem('32;') && tem('4.116,00'),
    nota_30_2133_87: tem('30;') && tem('2.133,87'),
    nota_29_407_46: tem('29;') && tem('407,46'),
    nota_1650_372_90: tem('1650;') && tem('372,90'),
    soma_ativos_703023: somaAtivosCentavos === 703023,
    nenhum_ativo_valor_1: ativos.map(toLinha).every(function (l) {
      return Math.round(l.valor * 100) !== 100
    }),
    // (b) os 3 cancelados: 24691/REC-003 (serviço) + REC-004 (produto), com motivo
    cancelada_24691_5549_14: tem('24691;') && tem('5.549,14') && tem('Cancelada'),
    cancelada_rec003_servico:
      csvCanceladas.filter(function (l) {
        return l.numero === 'REC-003' && l.tipo === 'servico' && l.situacao === 'Cancelada'
      }).length === 1,
    cancelada_rec004_produto:
      csvCanceladas.filter(function (l) {
        return l.numero === 'REC-004' && l.tipo === 'produto' && l.situacao === 'Cancelada'
      }).length === 1,
    motivos_presentes:
      csvCanceladas.length === 3 &&
      csvCanceladas.every(function (l) {
        return (l.motivo || '').length > 0
      }),
    // (tipos) sempre por extenso — nunca código interno
    tipos_legiveis: tem(';Serviço;') && tem(';Produto;') && !tem(';servico;') && !tem(';produto;'),
    motivo_presente: tem('Motivo do cancelamento'),
  }

  // seção vazia: a MESMA função de montagem com listas vazias
  const csvVazio = buildCsv('Dezembro/2026', [], [])
  const partes = csvVazio.split('(nenhuma nota no período)')
  checks.secao_vazia_placeholder = partes.length === 3

  const faltando = Object.keys(checks).filter(function (k) {
    return !checks[k]
  })
  const valido = faltando.length === 0
  log('veredicto_csv_contab', {
    valido: valido,
    faltando: faltando,
    soma_ativos: somaAtivosCentavos,
    qtde_ativos: ativos.length,
    qtde_cancelados: cancelados.length,
  })

  if (!valido) {
    throw new Error('PROVA_CSV_CONTAB_004 FALHOU: ' + JSON.stringify({ faltando: faltando }))
  }
  console.log(
    '[PROVA_CSV_CONTAB_004] RESULTADO: valido=true — CSV de 2026-11 gerado inline com dados reais: 4 autorizadas (R$ 7.030,23) + 3 canceladas (R$ 5.551,14, incl. a de R$ 5.549,14) com tipo e motivo; seções, cabeçalhos, totais e seção vazia conferidos.',
  )
})
