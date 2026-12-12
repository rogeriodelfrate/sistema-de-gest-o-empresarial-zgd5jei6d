/**
 * Exportação .xlsx (Excel de verdade) do Resumo de Contabilidade (mês selecionado).
 *
 * Motivo da troca do CSV textual: no WPS Office mobile o CSV abria tudo
 * empilhado na coluna A (o separador ";" aparecia como texto). Aqui cada
 * informação vai em uma CÉLULA real de planilha — colunas A..G de verdade.
 *
 * Estrutura de conteúdo (v0.0.672 — grupos por tipo dentro de autorizadas):
 *   - linha 1: título com a competência;
 *   - linha 2: totais do período (autorizadas + manuais somam; canceladas NÃO somam);
 *   - seção "NOTAS AUTORIZADAS (somam ao faturamento)" com cabeçalho próprio,
 *     agora em DOIS grupos com subtítulos e TOTAL cada:
 *       • "NOTAS DE SERVIÇO"  — autorizadas tipo=servico + TOTAL DO GRUPO;
 *       • "NOTAS DE PRODUTO"  — autorizadas tipo=produto + TOTAL DO GRUPO;
 *     e linha TOTAL AUTORIZADAS (serviço + produto) fechando a seção;
 *   - seção "NOTAS MANUAIS (somam ao faturamento)" — lançamentos emitidos fora
 *     do sistema (origem manual); entram no total geral UMA ÚNICA vez;
 *   - seção "NOTAS CANCELADAS (não somam)" com coluna extra de motivo,
 *     SEM linha de soma (canceladas nunca somam);
 *   - coluna Tipo sempre por extenso: Serviço / Produto / Serviço + Produto;
 *   - coluna "Situação" (v0.0.1017) ENTRE Tipo (D) e Valor (E) — valores
 *     normalizados: autorizada / manual / cancelada — deslocando Valor (R$)
 *     para F e as demais uma coluna à direita, inclusive nas linhas TOTAL;
 *   - valores como número real formatado em R$ pt-BR (vírgula decimal);
 *   - cabeçalhos de seção/grupo e linhas TOTAL em negrito.
 */

import * as XLSX from 'xlsx'
import type { ContabCsvLinha, ContabCsvMes } from '@/services/contabCanceladasCsv'
import { situacaoLegivel, tipoLegivel } from '@/services/contabCanceladasCsv'

/** Célula intermediária: valor + tipo + formato e marcação de negrito. */
interface CelulaPlanilha {
  v: string | number
  t: 's' | 'n'
  /** Formato numérico (apenas células de valor) */
  formato?: string
  negrito?: boolean
}

const dataValor = (iso: string): string => {
  if (!iso) return ''
  const only = iso.split(' ')[0].split('T')[0]
  const parts = only.split('-')
  if (parts.length !== 3) return only
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

const somar = (linhas: ContabCsvLinha[]): number =>
  linhas.reduce((acc, l) => acc + (Number.isFinite(l.valor) ? l.valor : 0), 0)

const texto = (v: string): CelulaPlanilha => ({
  v: (v ?? '').toString().replace(/\r?\n/g, ' ').trim(),
  t: 's',
})

const negrito = (v: string): CelulaPlanilha => ({ ...texto(v), negrito: true })

const numero = (v: number): CelulaPlanilha => ({
  v: Number.isFinite(v) ? v : 0,
  t: 'n',
  formato: '"R$" #,##0.00',
})

/** Linha de dados de nota — colunas A..H na ordem validada (Situação em E). */
const celulasNota = (l: ContabCsvLinha, cancelada: boolean): CelulaPlanilha[] => {
  const base: CelulaPlanilha[] = [
    texto(l.numero || '(sem número)'),
    texto(dataValor(l.data)),
    texto(l.cliente),
    texto(tipoLegivel(l)),
    texto(situacaoLegivel(l, cancelada)),
    numero(l.valor),
    texto(l.situacao || (cancelada ? 'Cancelada' : 'Autorizada')),
  ]
  if (cancelada) {
    base.push(texto(l.motivo || '(sem motivo registrado)'))
  }
  return base
}

const HEAD_AUTORIZADAS: CelulaPlanilha[] = [
  negrito('Número'),
  negrito('Data emissão'),
  negrito('Cliente'),
  negrito('Tipo'),
  negrito('Situação'),
  negrito('Valor (R$)'),
  negrito('Status'),
]

const HEAD_CANCELADAS: CelulaPlanilha[] = [...HEAD_AUTORIZADAS, negrito('Motivo do cancelamento')]

/** 4116 -> "4.116,00" (mesma regra do CSV validado) */
const fmtValor = (v: number): string => {
  const n = Number.isFinite(v) ? v : 0
  const [inteira, decimal] = Math.abs(n).toFixed(2).split('.')
  const milhar = inteira.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${n < 0 ? '-' : ''}${milhar},${decimal}`
}

/**
 * Monta a worksheet "Contabilidade" com as seções — cada informação em uma
 * célula real (colunas A..G de verdade).
 */
export const buildContabWorksheet = (mes: ContabCsvMes): XLSX.WorkSheet => {
  const rows: CelulaPlanilha[][] = []
  const manuais = mes.manuais ?? []
  const onr = mes.operacaoNaoRealizada ?? []

  // Linha 1 — título com a competência do seletor
  rows.push([negrito(`Contabilidade — Competência ${mes.label}`)])

  // Linha 2 — totais do período (manuais somam UMA vez; canceladas NÃO somam)
  const totalAut = somar(mes.autorizadas)
  const totalManuais = somar(manuais)
  rows.push([
    negrito(
      `Total autorizadas: R$ ${fmtValor(totalAut)} | Qtde autorizadas: ${mes.autorizadas.length}` +
        (manuais.length > 0
          ? ` | Total manuais: R$ ${fmtValor(totalManuais)} | Qtde manuais: ${manuais.length}`
          : '') +
        ` | TOTAL DO MÊS (autorizadas + manuais): R$ ${fmtValor(totalAut + totalManuais)}` +
        ` | Total canceladas: R$ ${fmtValor(somar(mes.canceladas))} | Qtde canceladas: ${mes.canceladas.length}`,
    ),
  ])
  rows.push([])

  // Seção 1 — autorizadas (somam), em DOIS grupos: serviço e produto
  rows.push([negrito('=== NOTAS AUTORIZADAS (somam ao faturamento) ===')])

  const deServico = mes.autorizadas.filter((l) => l.tipo === 'servico')
  const deProduto = mes.autorizadas.filter((l) => l.tipo === 'produto')

  if (mes.autorizadas.length === 0) {
    rows.push([texto('(nenhuma nota no período)')])
  } else {
    // Grupo 1 — notas de serviço (cada grupo com seu TOTAL)
    rows.push([negrito('--- NOTAS DE SERVIÇO ---')])
    rows.push(HEAD_AUTORIZADAS)
    if (deServico.length === 0) {
      rows.push([texto('(nenhuma nota de serviço no período)')])
    } else {
      for (const l of deServico) rows.push(celulasNota(l, false))
      rows.push([
        negrito('TOTAL NOTAS DE SERVIÇO'),
        texto(''),
        texto(''),
        texto(''),
        texto(''),
        { ...numero(somar(deServico)), negrito: true },
      ])
    }

    // Grupo 2 — notas de produto (cada grupo com seu TOTAL)
    rows.push([])
    rows.push([negrito('--- NOTAS DE PRODUTO ---')])
    rows.push(HEAD_AUTORIZADAS)
    if (deProduto.length === 0) {
      rows.push([texto('(nenhuma nota de produto no período)')])
    } else {
      for (const l of deProduto) rows.push(celulasNota(l, false))
      rows.push([
        negrito('TOTAL NOTAS DE PRODUTO'),
        texto(''),
        texto(''),
        texto(''),
        texto(''),
        { ...numero(somar(deProduto)), negrito: true },
      ])
    }

    // Total geral das autorizadas (serviço + produto)
    rows.push([
      negrito('TOTAL AUTORIZADAS (serviço + produto)'),
      texto(''),
      texto(''),
      texto(''),
      texto(''),
      { ...numero(totalAut), negrito: true },
    ])
  }
  rows.push([])

  // Seção 2 — manuais (somam ao faturamento UMA única vez, junto das autorizadas)
  if (manuais.length > 0) {
    rows.push([negrito('=== NOTAS MANUAIS (somam ao faturamento) ===')])
    rows.push(HEAD_AUTORIZADAS)
    for (const l of manuais) rows.push(celulasNota(l, false))
    rows.push([
      negrito('TOTAL NOTAS MANUAIS'),
      texto(''),
      texto(''),
      texto(''),
      texto(''),
      { ...numero(totalManuais), negrito: true },
    ])
    rows.push([
      negrito('TOTAL GERAL DO MÊS (autorizadas + manuais)'),
      texto(''),
      texto(''),
      texto(''),
      texto(''),
      { ...numero(totalAut + totalManuais), negrito: true },
    ])
    rows.push([])
  }

  // Seção 2b — Operação Não Realizada (não somam; com motivo)
  if (onr.length > 0) {
    rows.push([negrito('=== OPERAÇÃO NÃO REALIZADA (não somam) ===')])
    rows.push(HEAD_CANCELADAS)
    for (const l of onr) rows.push(celulasNota(l, true))
    rows.push([
      negrito('TOTAL OPERAÇÃO NÃO REALIZADA (não somam)'),
      texto(''),
      texto(''),
      texto(''),
      texto(''),
      { ...numero(somar(onr)), negrito: true },
      texto(''),
      texto(''),
    ])
    rows.push([])
  }

  // Seção 3 — canceladas (não somam)
  rows.push([negrito('=== NOTAS CANCELADAS (não somam) ===')])
  rows.push(HEAD_CANCELADAS)
  if (mes.canceladas.length === 0) {
    rows.push([texto('(nenhuma nota no período)')])
  } else {
    for (const l of mes.canceladas) rows.push(celulasNota(l, true))
    rows.push([
      negrito('TOTAL CANCELADAS (não somam)'),
      texto(''),
      texto(''),
      texto(''),
      texto(''),
      { ...numero(somar(mes.canceladas)), negrito: true },
      texto(''),
    ])
  }

  // Monta a worksheet: cada linha vira células reais em colunas distintas
  const ws: XLSX.WorkSheet = {}
  let maxCol = 0
  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      maxCol = Math.max(maxCol, c)
      const addr = XLSX.utils.encode_cell({ r, c })
      if (cell.t === 'n') {
        ws[addr] = { t: 'n', v: cell.v as number, z: cell.formato }
      } else {
        ws[addr] = { t: 's', v: cell.v as string }
      }
      if (cell.negrito) {
        ws[addr] = { ...ws[addr], s: { font: { bold: true } } } as XLSX.CellObject
      }
    })
  })
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: rows.length - 1, c: maxCol },
  })

  // Larguras de coluna fixas e legíveis no celular
  ws['!cols'] = [
    { wch: 20 }, // A — Número
    { wch: 14 }, // B — Data emissão
    { wch: 38 }, // C — Cliente
    { wch: 18 }, // D — Tipo
    { wch: 12 }, // E — Situação
    { wch: 16 }, // F — Valor (R$)
    { wch: 12 }, // G — Status
    { wch: 42 }, // H — Motivo do cancelamento
  ]

  return ws
}

/**
 * Monta o workbook completo e gera o blob .xlsx.
 * Retorna nome do arquivo (padrão atual: contabilidade-2026-11.xlsx) e o blob.
 */
export const buildContabXlsx = (mes: ContabCsvMes): { nome: string; blob: Blob } => {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, buildContabWorksheet(mes), 'Contabilidade')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  return { nome: `contabilidade-${mes.competencia}.xlsx`, blob }
}

/** Gera o .xlsx e dispara o download no navegador. Retorna o nome do arquivo. */
export const downloadContabXlsx = (mes: ContabCsvMes): string => {
  const { nome, blob } = buildContabXlsx(mes)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return nome
}
