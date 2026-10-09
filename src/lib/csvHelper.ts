/**
 * Utilitários para geração e parsing de arquivos CSV e XML Spreadsheet 2003 (.xlsx/.xml)
 * Suporta Excel em Português do Brasil com ponto-e-vírgula (;) e UTF-8 BOM,
 * além do formato XML Spreadsheet (compatível nativamente com Excel).
 */

/**
 * Escapa uma célula para CSV com separador ponto-e-vírgula (;)
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Cria um arquivo CSV com UTF-8 BOM e separador ponto-e-vírgula (;)
 */
export function buildCsv(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): string {
  const bom = '\uFEFF'
  const headerLine = headers.map(escapeCsvCell).join(';')
  const dataLines = rows.map((r) => r.map(escapeCsvCell).join(';'))
  return bom + [headerLine, ...dataLines].join('\r\n')
}

/**
 * Faz download de conteúdo no navegador via Blob
 */
export function downloadFile(content: BlobPart, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Faz parsing robusto de CSV (detecta separador ; ou , ou \t, lida com aspas duplas e quebras de linha)
 */
export function parseCsv(text: string): string[][] {
  // Remove UTF-8 BOM se presente
  const cleanText = text.replace(/^\uFEFF/, '').trim()
  if (!cleanText) return []

  // Detecta o delimitador da primeira linha
  const firstLine = cleanText.split(/\r\n|\n|\r/)[0] || ''
  let delimiter = ';'
  const countSemicolon = (firstLine.match(/;/g) || []).length
  const countComma = (firstLine.match(/,/g) || []).length
  const countTab = (firstLine.match(/\t/g) || []).length

  if (countTab > countSemicolon && countTab > countComma) {
    delimiter = '\t'
  } else if (countComma > countSemicolon) {
    delimiter = ','
  } else {
    delimiter = ';'
  }

  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false

  for (let i = 0; i < cleanText.length; i++) {
    const char = cleanText[i]
    const nextChar = cleanText[i + 1]

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote
          currentCell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        currentCell += char
      }
    } else {
      if (char === '"') {
        inQuotes = true
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim())
        currentCell = ''
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++
        }
        currentRow.push(currentCell.trim())
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
      } else if (char === '\n') {
        currentRow.push(currentCell.trim())
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
      } else {
        currentCell += char
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim())
    rows.push(currentRow)
  }

  return rows.filter((r) => r.some((c) => c !== ''))
}

/**
 * Suporte a XML Spreadsheet 2003 (salvo como .xml ou .xlsx aberto pelo Excel)
 */
export function parseXmlSpreadsheet(xmlString: string): string[][] {
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(xmlString, 'application/xml')
    const rows = Array.from(doc.querySelectorAll('Row'))
    if (!rows.length) return []

    return rows.map((row) => {
      const cells = Array.from(row.querySelectorAll('Cell'))
      return cells.map((cell) => {
        const data = cell.querySelector('Data')
        return data?.textContent?.trim() || ''
      })
    })
  } catch {
    return []
  }
}
