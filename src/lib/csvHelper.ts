/**
 * Utilitários para geração e parsing de arquivos CSV e XML Spreadsheet 2003 (.xlsx/.xml)
 * Suporta Excel em Português do Brasil com ponto-e-vírgula (;) e UTF-8 BOM,
 * além do formato XML Spreadsheet (compatível nativamente com Excel).
 */

/**
 * Escapa uma célula para CSV com separador ponto-e-vírgula (;)
 */
export interface SheetData {
  sheetName: string
  rows: string[][]
}

/**
 * Descompacta um arquivo ZIP (ex: .xlsx) usando a API nativa do navegador (DecompressionStream)
 */
async function unzipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const result = new Map<string, Uint8Array>()
  const dataView = new DataView(buffer)
  const byteLength = buffer.byteLength

  // Localizar End of Central Directory (EOCD)
  // Assinatura EOCD: 0x06054b50 (22 bytes de tamanho mínimo)
  let eocdOffset = -1
  const minEocd = Math.max(0, byteLength - 65557) // 65535 max comentário + 22 bytes
  for (let i = byteLength - 22; i >= minEocd; i--) {
    if (dataView.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Formato ZIP inválido: diretório central não encontrado.')
  }

  const cdRecords = dataView.getUint16(eocdOffset + 10, true)
  const cdOffset = dataView.getUint32(eocdOffset + 16, true)

  let ptr = cdOffset
  for (let rec = 0; rec < cdRecords && ptr < byteLength; rec++) {
    if (dataView.getUint32(ptr, true) !== 0x02014b50) {
      break
    }

    const compressionMethod = dataView.getUint16(ptr + 10, true)
    const compressedSize = dataView.getUint32(ptr + 20, true)
    const fileNameLength = dataView.getUint16(ptr + 28, true)
    const extraFieldLength = dataView.getUint16(ptr + 30, true)
    const fileCommentLength = dataView.getUint16(ptr + 32, true)
    const localHeaderOffset = dataView.getUint32(ptr + 42, true)

    const fileNameBytes = new Uint8Array(buffer, ptr + 46, fileNameLength)
    const fileName = new TextDecoder('utf-8').decode(fileNameBytes)

    // Ler local header para achar início exato dos dados compactados
    if (localHeaderOffset + 30 <= byteLength) {
      const localView = new DataView(buffer, localHeaderOffset)
      if (localView.getUint32(0, true) === 0x04034b50) {
        const localFileNameLen = localView.getUint16(26, true)
        const localExtraLen = localView.getUint16(28, true)
        const dataStart = localHeaderOffset + 30 + localFileNameLen + localExtraLen

        if (dataStart + compressedSize <= byteLength) {
          const compressedSlice = buffer.slice(dataStart, dataStart + compressedSize)

          let decompressed: Uint8Array
          if (compressionMethod === 0) {
            // Uncompressed (stored)
            decompressed = new Uint8Array(compressedSlice)
          } else if (compressionMethod === 8) {
            // Deflate raw
            if (typeof DecompressionStream !== 'undefined') {
              const ds = new DecompressionStream('deflate-raw')
              const response = new Response(new Blob([compressedSlice]).stream().pipeThrough(ds))
              const arr = await response.arrayBuffer()
              decompressed = new Uint8Array(arr)
            } else {
              throw new Error('Navegador não suporta DecompressionStream para descompactar .xlsx')
            }
          } else {
            decompressed = new Uint8Array(0)
          }

          result.set(fileName.replace(/\\/g, '/'), decompressed)
        }
      }
    }

    ptr += 46 + fileNameLength + extraFieldLength + fileCommentLength
  }

  return result
}

/**
 * Converte índice de coluna (ex: "A", "B", "AA") em número 0-based
 */
function colRefToIndex(colRef: string): number {
  let index = 0
  for (let i = 0; i < colRef.length; i++) {
    index = index * 26 + (colRef.charCodeAt(i) - 64)
  }
  return index - 1
}

/**
 * Parseia um arquivo .XLSX (.zip contendo SpreadsheetML OpenXML) e retorna todas as abas
 */
export async function parseXlsxWorkbook(arrayBuffer: ArrayBuffer): Promise<SheetData[]> {
  const entries = await unzipEntries(arrayBuffer)

  // 1. Obter sharedStrings.xml se existir
  const sharedStrings: string[] = []
  const sharedStrBytes = entries.get('xl/sharedStrings.xml')
  if (sharedStrBytes) {
    const xml = new TextDecoder('utf-8').decode(sharedStrBytes)
    const parser = new DOMParser()
    const doc = parser.parseFromString(xml, 'application/xml')
    const siNodes = Array.from(doc.querySelectorAll('si'))
    siNodes.forEach((si) => {
      // Concatenar todos os elementos <t> dentro de <si> (suporta rich text formatting)
      const tNodes = Array.from(si.querySelectorAll('t'))
      const text = tNodes.map((n) => n.textContent || '').join('')
      sharedStrings.push(text)
    })
  }

  // 2. Mapear abas a partir de xl/workbook.xml e xl/_rels/workbook.xml.rels
  const workbookBytes = entries.get('xl/workbook.xml')
  if (!workbookBytes) {
    throw new Error('Arquivo XLSX inválido: xl/workbook.xml não encontrado.')
  }
  const wbXml = new TextDecoder('utf-8').decode(workbookBytes)
  const wbDoc = new DOMParser().parseFromString(wbXml, 'application/xml')

  // Mapear rId -> target do rels
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels')
  const rIdToTarget = new Map<string, string>()
  if (relsBytes) {
    const relsXml = new TextDecoder('utf-8').decode(relsBytes)
    const relsDoc = new DOMParser().parseFromString(relsXml, 'application/xml')
    Array.from(relsDoc.querySelectorAll('Relationship')).forEach((rel) => {
      const id = rel.getAttribute('Id')
      const target = rel.getAttribute('Target')
      if (id && target) {
        // Alinhar caminho relativo: se "worksheets/sheet1.xml" vira "xl/worksheets/sheet1.xml"
        const cleanTarget = target.startsWith('/')
          ? target.substring(1)
          : target.startsWith('xl/')
            ? target
            : `xl/${target}`
        rIdToTarget.set(id, cleanTarget)
      }
    })
  }

  const sheetElements = Array.from(wbDoc.querySelectorAll('sheet'))
  const sheets: SheetData[] = []

  let sheetIndex = 1
  for (const sheetEl of sheetElements) {
    const sheetName = sheetEl.getAttribute('name') || `Sheet${sheetIndex}`
    const rId =
      sheetEl.getAttribute('r:id') ||
      sheetEl.getAttribute('id') ||
      sheetEl.getAttribute('relationships:id')

    let sheetPath = rId ? rIdToTarget.get(rId) : undefined
    if (!sheetPath) {
      sheetPath = `xl/worksheets/sheet${sheetIndex}.xml`
    }

    const sheetBytes = entries.get(sheetPath)
    if (!sheetBytes) {
      sheetIndex++
      continue
    }

    const sheetXml = new TextDecoder('utf-8').decode(sheetBytes)
    const sheetDoc = new DOMParser().parseFromString(sheetXml, 'application/xml')

    const rowElements = Array.from(sheetDoc.querySelectorAll('row'))
    const parsedRows: string[][] = []

    for (const rowEl of rowElements) {
      const cellElements = Array.from(rowEl.querySelectorAll('c'))
      const rowData: string[] = []

      for (const cellEl of cellElements) {
        const cellRef = cellEl.getAttribute('r') || ''
        const type = cellEl.getAttribute('t')

        // Descobrir a coluna pelo atributo r (ex: "B2" -> coluna B -> índice 1)
        const colMatch = cellRef.match(/^[A-Z]+/)
        let colIdx = rowData.length
        if (colMatch) {
          colIdx = colRefToIndex(colMatch[0])
        }

        let cellValue = ''
        if (type === 's') {
          // Shared string index
          const vEl = cellEl.querySelector('v')
          const idx = parseInt(vEl?.textContent || '-1', 10)
          if (idx >= 0 && idx < sharedStrings.length) {
            cellValue = sharedStrings[idx]
          }
        } else if (type === 'inlineStr') {
          // Inline string
          const tEl = cellEl.querySelector('is > t') || cellEl.querySelector('t')
          cellValue = tEl?.textContent || ''
        } else {
          // Número, data ou valor direto
          const vEl = cellEl.querySelector('v')
          cellValue = vEl?.textContent || ''
        }

        // Preencher eventuais colunas vazias intermediárias
        while (rowData.length < colIdx) {
          rowData.push('')
        }
        rowData[colIdx] = cellValue.trim()
      }

      if (rowData.some((c) => c !== '')) {
        parsedRows.push(rowData)
      }
    }

    sheets.push({
      sheetName,
      rows: parsedRows,
    })

    sheetIndex++
  }

  return sheets
}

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
