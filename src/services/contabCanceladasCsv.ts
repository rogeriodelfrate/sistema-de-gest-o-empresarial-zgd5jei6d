/**
 * Exportação CSV pt-BR do Resumo de Contabilidade (parte 2).
 * Formato: separador ";", datas DD/MM/AAAA, decimais com vírgula.
 * Duas seções: "Notas autorizadas" (somam) e "Notas canceladas" (não somam).
 */

export interface ContabCsvLinha {
  numero: string
  data: string // YYYY-MM-DD ou ''
  cliente: string
  valor: number
  situacao: string
  motivo: string
}

export interface ContabCsvBloco {
  label: string // "Janeiro/2026"
  linhas: ContabCsvLinha[]
}

const escapeCell = (v: string): string => {
  const s = (v ?? '').toString().replace(/\r?\n/g, ' ').trim()
  if (s.includes(';') || s.includes('"')) return `"${s.replace(/"/g, '""')}"`
  return s
}

const fmtData = (iso: string): string => {
  if (!iso) return ''
  const only = iso.split(' ')[0].split('T')[0]
  const parts = only.split('-')
  if (parts.length !== 3) return only
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

const fmtValor = (v: number): string => (Number.isFinite(v) ? v : 0).toFixed(2).replace('.', ',')

const totalBloco = (b: ContabCsvBloco): number => b.linhas.reduce((acc, l) => acc + l.valor, 0)

export const buildContabCsv = (blocos: ContabCsvBloco[]): string => {
  const lines: string[] = []
  lines.push('Resumo de Contabilidade - RD Engenharia')
  lines.push('')

  for (const bloco of blocos) {
    lines.push(bloco.label)
    lines.push('Numero da Nota;Data;Cliente;Valor;Situacao;Motivo')
    if (bloco.linhas.length === 0) {
      lines.push('-;-;-;0,00;-;-')
    } else {
      for (const l of bloco.linhas) {
        lines.push(
          [
            escapeCell(l.numero),
            fmtData(l.data),
            escapeCell(l.cliente),
            fmtValor(l.valor),
            escapeCell(l.situacao),
            escapeCell(l.motivo),
          ].join(';'),
        )
      }
      lines.push(`Total;${fmtData(bloco.linhas[0]?.data || '')};-;${fmtValor(totalBloco(bloco))};;`)
    }
    lines.push('')
  }

  return lines.join('\r\n')
}

export const downloadCsvPtBr = (filename: string, content: string): void => {
  // BOM para o Excel reconhecer acentuação em pt-BR
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
