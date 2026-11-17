/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// PROVA_XLSX_CONTAB_006 — Prova inline (sem auto-chamada HTTP; regra fixa
// do projeto) da v0.0.672: grupos por tipo dentro das NOTAS AUTORIZADAS
// no Excel da Contabilidade (contabCanceladasXlsx.ts).
//
// Replica o pipeline do front (buildContabWorksheet) contra os dados REAIS
// de 2026-11 em accounting_invoices e valida:
//   (1) grupo "NOTAS DE SERVIÇO": 4 linhas (32, 30, 29, 1650) e TOTAL = 7.030,23;
//   (2) grupo "NOTAS DE PRODUTO": 2 linhas (246701 = 57.898,93 e 246702 = 620,00)
//       e TOTAL = 58.518,93;
//   (3) linha TOTAL AUTORIZADAS = 65.549,16 (serviço + produto);
//   (4) canceladas listadas na seção própria SEM linha de soma (o texto
//       "TOTAL CANCELADAS" NÃO pode existir) — canceladas nunca somam;
//   (5) cada nota na linha do grupo CERTO (serviço não aparece no grupo
//       produto e vice-versa).
//
// NÃO altera estrutura nem dados — só lê.
// NOTA shrd03: findFirstRecordByFilter falha silenciosamente — todas as
// buscas usam findRecordsByFilter.
// =====================================================================
migrate((app) => {
  const log = (k, v) => console.log('[PROVA_XLSX_CONTAB_006] ' + k + ': ' + JSON.stringify(v))

  // ---- helpers (espelhos 1:1 do contabCanceladasXlsx.ts v0.0.672) ----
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
    const milhar = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    return (n < 0 ? '-' : '') + milhar + ',' + partes[1]
  }

  const tipoLegivel = (tipo) =>
    tipo === 'produto' ? 'Produto' : tipo === 'servico' ? 'Serviço' : 'Não informado'

  const somar = (arr) =>
    arr.reduce(function (a, l) {
      return a + (typeof l.valor === 'number' && isFinite(l.valor) ? l.valor : 0)
    }, 0)

  // ---- células de uma linha de nota (colunas A..F, mesmas do front) ----
  const celulasNota = (l) => [
    l.numero || '(sem número)',
    fmtData(l.data),
    l.cliente,
    tipoLegivel(l.tipo),
    l.valor,
    l.situacao || 'Autorizada',
  ]

  // ---- montagem (mesma do buildContabWorksheet v0.0.672) ----
  const buildRows = (label, autorizadas, canceladas) => {
    const rows = []
    rows.push(['Contabilidade — Competência ' + label])
    rows.push([
      'Total autorizadas: R$ ' +
        fmtValorPtBr(somar(autorizadas)) +
        ' | Qtde autorizadas: ' +
        autorizadas.length +
        ' | Total canceladas: R$ ' +
        fmtValorPtBr(somar(canceladas)) +
        ' | Qtde canceladas: ' +
        canceladas.length,
    ])
    rows.push([])

    rows.push(['=== NOTAS AUTORIZADAS (somam ao faturamento) ==='])
    const deServico = autorizadas.filter(function (l) {
      return l.tipo === 'servico'
    })
    const deProduto = autorizadas.filter(function (l) {
      return l.tipo === 'produto'
    })

    if (autorizadas.length === 0) {
      rows.push(['(nenhuma nota no período)'])
    } else {
      rows.push(['--- NOTAS DE SERVIÇO ---'])
      if (deServico.length === 0) rows.push(['(nenhuma nota de serviço no período)'])
      else {
        deServico.forEach(function (l) {
          rows.push(celulasNota(l))
        })
        rows.push(['TOTAL NOTAS DE SERVIÇO', '', '', '', somar(deServico), ''])
      }

      rows.push([])
      rows.push(['--- NOTAS DE PRODUTO ---'])
      if (deProduto.length === 0) rows.push(['(nenhuma nota de produto no período)'])
      else {
        deProduto.forEach(function (l) {
          rows.push(celulasNota(l))
        })
        rows.push(['TOTAL NOTAS DE PRODUTO', '', '', '', somar(deProduto), ''])
      }

      rows.push(['TOTAL AUTORIZADAS (serviço + produto)', '', '', '', somar(autorizadas), ''])
    }
    rows.push([])

    rows.push(['=== NOTAS CANCELADAS (não somam) ==='])
    if (canceladas.length === 0) {
      rows.push(['(nenhuma nota no período)'])
    } else {
      canceladas.forEach(function (l) {
        rows.push(celulasNota(l).concat([l.motivo || '(sem motivo registrado)']))
      })
    }
    return rows
  }

  // ---- dados REAIS do banco (mesma leitura do front) ----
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
    valor: r.getFloat('valor_total'),
    situacao: r.getString('status_lancamento') === 'cancelado' ? 'Cancelada' : 'Autorizada',
    motivo: String(r.getString('cancel_motivo') || ''),
  })

  const rows = buildRows('Novembro/2026', ativos.map(toLinha), cancelados.map(toLinha))
  log('rows_geradas', rows.length)

  // ---- verificação (índices de linha estáveis pela montagem acima) ----
  const idxSub = (txt) =>
    rows.findIndex(function (row) {
      return row.length > 0 && String(row[0]).indexOf(txt) >= 0
    })
  const sumCells = (row) =>
    row.reduce(function (a, c) {
      return a + (typeof c === 'number' && isFinite(c) ? c : 0)
    }, 0)
  const centavos = (v) => Math.round(v * 100)

  const iServ = idxSub('--- NOTAS DE SERVIÇO ---')
  const iProd = idxSub('--- NOTAS DE PRODUTO ---')
  const iTotServ = idxSub('TOTAL NOTAS DE SERVIÇO')
  const iTotProd = idxSub('TOTAL NOTAS DE PRODUTO')
  const iTotAut = idxSub('TOTAL AUTORIZADAS (serviço + produto)')
  const iSecCan = idxSub('=== NOTAS CANCELADAS (não somam) ===')

  const grupoServ = rows.slice(iServ + 1, iTotServ)
  const grupoProd = rows.slice(iProd + 1, iTotProd)
  const linhasServ = grupoServ.filter(function (row) {
    return row.length === 6 && row[0] !== 'TOTAL NOTAS DE SERVIÇO'
  })
  const linhasProd = grupoProd.filter(function (row) {
    return row.length === 6 && row[0] !== 'TOTAL NOTAS DE PRODUTO'
  })
  const totalServ = sumCells(rows[iTotServ])
  const totalProd = sumCells(rows[iTotProd])
  const totalAut = sumCells(rows[iTotAut])

  const canceladasRows = rows.slice(iSecCan + 1).filter(function (row) {
    return row.length === 7
  })
  const temTexto = (txt) =>
    rows.some(function (row) {
      return row.some(function (c) {
        return String(c).indexOf(txt) >= 0
      })
    })

  const checks = {
    grupos_presentes: iServ > 0 && iProd > iServ && iTotServ > iServ && iTotProd > iProd,
    grupo_servico_4_linhas: linhasServ.length === 4,
    grupo_produto_2_linhas: linhasProd.length === 2,
    total_grupo_servico_703023: centavos(totalServ) === 703023,
    total_grupo_produto_5851893: centavos(totalProd) === 5851893,
    total_autorizadas_6554916: centavos(totalAut) === 6554916,
    servico_no_grupo_certo:
      linhasServ.every(function (row) {
        return row[3] === 'Serviço'
      }) &&
      ['32', '30', '29', '1650'].every(function (num) {
        return linhasServ.some(function (row) {
          return row[0] === num
        })
      }),
    produto_no_grupo_certo:
      linhasProd.every(function (row) {
        return row[3] === 'Produto'
      }) &&
      linhasProd.some(function (row) {
        return row[0] === '246701'
      }) &&
      linhasProd.some(function (row) {
        return row[0] === '246702'
      }),
    valores_produto_exatos:
      linhasProd.some(function (row) {
        return row[0] === '246701' && centavos(row[4]) === 5789893
      }) &&
      linhasProd.some(function (row) {
        return row[0] === '246702' && centavos(row[4]) === 62000
      }),
    canceladas_listadas: canceladasRows.length === 3,
    canceladas_sem_soma: !temTexto('TOTAL CANCELADAS'),
  }

  // seção vazia: a MESMA montagem com listas vazias mostra os placeholders
  // (1 nas autorizadas + 1 nas canceladas — o grupo por tipo só existe com notas)
  const rowsVazio = buildRows('Dezembro/2026', [], [])
  const qtdPlaceholders = (rowsVazio.join('\n').match(/nenhuma nota/g) || []).length
  checks.secao_vazia_placeholders = qtdPlaceholders === 2

  const faltando = Object.keys(checks).filter(function (k) {
    return !checks[k]
  })
  const valido = faltando.length === 0
  log('veredicto_xlsx_contab', {
    valido: valido,
    faltando: faltando,
    grupo_servico: { qtd: linhasServ.length, total: totalServ },
    grupo_produto: { qtd: linhasProd.length, total: totalProd },
    total_autorizadas: totalAut,
    canceladas: canceladasRows.length,
  })

  if (!valido) {
    throw new Error('PROVA_XLSX_CONTAB_006 FALHOU: ' + JSON.stringify({ faltando: faltando }))
  }
  console.log(
    '[PROVA_XLSX_CONTAB_006] RESULTADO: valido=true — Excel 2026-11 com grupos separados: ' +
      'Serviço 4 notas = R$ 7.030,23 | Produto 2 notas (246701, 246702) = R$ 58.518,93 | ' +
      'TOTAL AUTORIZADAS R$ 65.549,16 | 3 canceladas listadas sem soma.',
  )
})
