import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate, formatCPFCNPJ, formatCEP } from '@/lib/formatters'
import { ContractModel, CustomerModel, CompanySettingsModel, ClientAddressModel } from '@/types/erp'
import { resolveCompanyLogoUrl } from '@/lib/companyLogo'
import { loadCompanyLogoForPdf, LoadedPdfImage } from '@/services/proposalPdfExport'
import { getPartesQualificacao, getContractClauses } from '@/data/contractClauseTemplates'
import { CONTRACT_FISCAL_MAP } from '@/data/contractFiscalMapping'

// Mapeamento e sanitização para Windows-1252 (WinAnsiEncoding) preservando todos os acentos pt-BR:
// á, à, ã, â, é, ê, í, ó, ô, õ, ú, ü, ç, Á, À, Ã, Â, É, Ê, Í, Ó, Ô, Õ, Ú, Ü, Ç, º, ª, §, etc.
function sanitizePdfText(str: string): string {
  if (!str) return ''
  let res = ''
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    const code = ch.charCodeAt(0)

    // Caracteres reservados de PDF literals
    if (ch === '(') {
      res += '\\('
      continue
    }
    if (ch === ')') {
      res += '\\)'
      continue
    }
    if (ch === '\\') {
      res += '\\\\'
      continue
    }

    // ASCII imprimível (32 a 126)
    if (code >= 32 && code <= 126) {
      res += ch
      continue
    }

    // Faixa estendida ISO-8859-1 / WinAnsi (160 a 255): cobre á, é, í, ó, ú, ç, ã, õ, â, ê, ô, Á, É, Í, Ó, Ú, Ç, Ã, Õ, Â, Ê, Ô, º, ª, §, etc.
    if (code >= 160 && code <= 255) {
      // No stream de PDF codificado como WinAnsiEncoding, bytes 0xA0..0xFF representam exatamente o caractere
      res += String.fromCharCode(code)
      continue
    }

    // Caracteres comuns adicionais do WinAnsiEncoding que residem em outros códigos Unicode:
    // — (em dash, U+2014) -> \x97
    // – (en dash, U+2013) -> \x96
    // “ (aspas duplas esquerda, U+201C) -> \x93
    // ” (aspas duplas direita, U+201D) -> \x94
    // ‘ (aspas simples esquerda, U+2018) -> \x91
    // ’ (aspas simples direita, U+2019) -> \x92
    // • (bullet, U+2022) -> \x95
    // … (reticências, U+2026) -> \x85
    // ™ (trademark, U+2122) -> \x99
    if (code === 0x2014) {
      res += String.fromCharCode(0x97)
      continue
    }
    if (code === 0x2013) {
      res += String.fromCharCode(0x96)
      continue
    }
    if (code === 0x201c) {
      res += String.fromCharCode(0x93)
      continue
    }
    if (code === 0x201d) {
      res += String.fromCharCode(0x94)
      continue
    }
    if (code === 0x2018) {
      res += String.fromCharCode(0x91)
      continue
    }
    if (code === 0x2019) {
      res += String.fromCharCode(0x92)
      continue
    }
    if (code === 0x2022) {
      res += String.fromCharCode(0x95)
      continue
    }
    if (code === 0x2026) {
      res += String.fromCharCode(0x85)
      continue
    }

    // Fallback: se for caractere desconhecido (ex: emoji, etc.), substituir por espaço
    res += ' '
  }
  return res
}

function colorRgb(r: number, g: number, b: number): { fill: string; stroke: string } {
  const rf = (r / 255).toFixed(3)
  const gf = (g / 255).toFixed(3)
  const bf = (b / 255).toFixed(3)
  return {
    fill: `${rf} ${gf} ${bf} rg`,
    stroke: `${rf} ${gf} ${bf} RG`,
  }
}

const PALETTE = {
  navyDark: { r: 15, g: 23, b: 42 }, // #0f172a
  navyPrimary: { r: 30, g: 58, b: 138 }, // #1e3a8a
  navyMid: { r: 29, g: 78, b: 216 }, // #1d4ed8
  amber: { r: 245, g: 158, b: 11 }, // #f59e0b
  amberLight: { r: 251, g: 191, b: 36 }, // #fbbf24
  slateDark: { r: 15, g: 23, b: 42 },
  slateMuted: { r: 100, g: 116, b: 139 },
  slateLight: { r: 248, g: 250, b: 252 },
  slateBorder: { r: 203, g: 213, b: 225 },
  white: { r: 255, g: 255, b: 255 },
  tealDark: { r: 17, g: 94, b: 89 }, // #115e59
  tealLight: { r: 240, g: 253, b: 250 },
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  if (!text) return []
  const clean = sanitizePdfText(text).trim()
  if (!clean) return []

  const paragraphs = clean.split(/\r?\n/)
  const result: string[] = []

  for (const para of paragraphs) {
    if (!para.trim()) continue
    const words = para.trim().split(/\s+/)
    let current = ''

    for (const w of words) {
      if (!current) {
        current = w
      } else if (current.length + 1 + w.length <= maxCharsPerLine) {
        current += ` ${w}`
      } else {
        result.push(current)
        current = w
      }
    }
    if (current) {
      result.push(current)
    }
  }

  return result
}

class PdfPageBuffer {
  public operations: string[] = []
  public width = 595.28 // A4
  public height = 841.89

  addOp(op: string) {
    this.operations.push(op)
  }

  addImage(x: number, y: number, w: number, h: number, imageRef = '/Im1') {
    this.operations.push('q')
    this.operations.push(`${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm`)
    this.operations.push(`${imageRef} Do`)
    this.operations.push('Q')
  }

  addText(
    x: number,
    y: number,
    text: string,
    size = 9,
    font: '/F1' | '/F2' = '/F1',
    color = PALETTE.slateDark,
  ) {
    const sanitized = sanitizePdfText(text)
    const { fill } = colorRgb(color.r, color.g, color.b)
    this.operations.push('BT')
    this.operations.push(`${font} ${size} Tf`)
    this.operations.push(fill)
    this.operations.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`)
    this.operations.push(`(${sanitized}) Tj`)
    this.operations.push('ET')
  }

  addTextRight(
    xRight: number,
    y: number,
    text: string,
    size = 9,
    font: '/F1' | '/F2' = '/F1',
    color = PALETTE.slateDark,
    charWidthFactor = 0.52,
  ) {
    const sanitized = sanitizePdfText(text)
    const estWidth = sanitized.length * size * charWidthFactor
    const x = Math.max(0, xRight - estWidth)
    this.addText(x, y, text, size, font, color)
  }

  addRect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillColor?: { r: number; g: number; b: number },
    strokeColor?: { r: number; g: number; b: number },
    lineWidth = 0.5,
  ) {
    this.operations.push(`${lineWidth.toFixed(2)} w`)
    if (fillColor) {
      this.operations.push(colorRgb(fillColor.r, fillColor.g, fillColor.b).fill)
    }
    if (strokeColor) {
      this.operations.push(colorRgb(strokeColor.r, strokeColor.g, strokeColor.b).stroke)
    }
    const op = fillColor && strokeColor ? 'B' : fillColor ? 'f' : 'S'
    this.operations.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`)
  }

  addLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    strokeColor = PALETTE.slateBorder,
    lineWidth = 0.5,
  ) {
    this.operations.push(`${lineWidth.toFixed(2)} w`)
    this.operations.push(colorRgb(strokeColor.r, strokeColor.g, strokeColor.b).stroke)
    this.operations.push(
      `${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`,
    )
  }
}

class ContractPdfDocumentBuilder {
  private pages: PdfPageBuffer[] = []
  private objects: Array<string | { header: string; stream: Uint8Array }> = []
  private logoData?: { jpegBytes: Uint8Array; width: number; height: number } | null

  private margin = 36
  private pageWidth = 595.28
  private pageHeight = 841.89
  private contentWidth = 595.28 - 36 * 2

  private footerHeightNormal = 38
  private footerHeightLast = 70

  private addObject(content: string | { header: string; stream: Uint8Array }): number {
    this.objects.push(content)
    return this.objects.length
  }

  private createNewPage(): PdfPageBuffer {
    const page = new PdfPageBuffer()
    this.pages.push(page)
    return page
  }

  public build(data: {
    contract: ContractModel
    client?: CustomerModel | null
    company?: CompanySettingsModel | null
    logoImage?: { jpegBytes: Uint8Array; width: number; height: number } | null
  }): Uint8Array {
    const { contract, client, company, logoImage } = data
    this.logoData = logoImage
    const tipo = contract.tipo_contrato || 'Locação de Equipamentos'
    const fiscal = CONTRACT_FISCAL_MAP[tipo] || CONTRACT_FISCAL_MAP['Outro']

    const partes = getPartesQualificacao(contract, client, company)
    const clausulas = getContractClauses(contract, client, company)

    let currentPage = this.createNewPage()
    let curY = this.pageHeight - this.margin

    // =========================================================================
    // PÁGINA 1: CABEÇALHO FORMAL COM IDENTIDADE RD (AZUL MARINHO + ÂMBAR)
    // =========================================================================
    const headerHeight = 60
    const headerTop = curY
    const headerBottom = headerTop - headerHeight

    currentPage.addRect(
      this.margin,
      headerBottom,
      this.contentWidth,
      headerHeight,
      PALETTE.navyDark,
      PALETTE.navyDark,
    )

    currentPage.addRect(
      this.margin,
      headerTop - 3.5,
      this.contentWidth,
      3.5,
      PALETTE.amber,
      PALETTE.amber,
    )

    // Logo oficial da empresa proporcional no cabeçalho (Item 1 do pedido)
    const logoX = this.margin + 10
    const logoY = headerBottom + 10
    const logoBoxSize = 40
    currentPage.addRect(
      logoX,
      logoY,
      logoBoxSize,
      logoBoxSize,
      PALETTE.white,
      PALETTE.slateBorder,
      0.8,
    )

    if (logoImage && logoImage.width > 0 && logoImage.height > 0) {
      const maxInner = logoBoxSize - 4
      const aspect = logoImage.width / logoImage.height
      let drawW = maxInner
      let drawH = maxInner
      if (aspect >= 1) {
        drawH = maxInner / aspect
      } else {
        drawW = maxInner * aspect
      }
      const drawX = logoX + 2 + (maxInner - drawW) / 2
      const drawY = logoY + 2 + (maxInner - drawH) / 2
      currentPage.addImage(drawX, drawY, drawW, drawH, '/Im1')
    } else {
      // Fallback seguro se a imagem não carregar da rede
      currentPage.addText(logoX + 11, logoY + 14, 'RD', 16, '/F2', PALETTE.navyDark)
    }

    // Título e dados do contrato no cabeçalho - ajustado com larguras seguras para não extravasar
    const textStartX = this.margin + 58
    currentPage.addText(
      textStartX,
      headerTop - 20,
      'INSTRUMENTO PARTICULAR DE CONTRATO',
      11,
      '/F2',
      PALETTE.white,
    )
    currentPage.addText(
      textStartX,
      headerTop - 32,
      tipo.toUpperCase(),
      8.5,
      '/F2',
      PALETTE.amberLight,
    )
    currentPage.addText(
      textStartX,
      headerTop - 44,
      `Contrato nº: ${contract.numero} · Início: ${contract.data_inicio ? formatDate(contract.data_inicio) : 'Imediato'} · Status: ${contract.status || 'Ativo'}`,
      7.5,
      '/F1',
      PALETTE.slateBorder,
    )

    // Lado direito: Documento Fiscal Vinculado com posição contida dentro da margem
    const tagDocFiscal =
      fiscal.documento_fiscal_tipo === 'nfe' ? 'DOCUMENTO FISCAL: NF-e' : 'DOCUMENTO FISCAL: NFS-e'
    currentPage.addTextRight(
      this.margin + this.contentWidth - 12,
      headerTop - 22,
      tagDocFiscal,
      8,
      '/F2',
      PALETTE.amber,
    )
    if (contract.lc116_codigo || fiscal.lc116_padrao) {
      currentPage.addTextRight(
        this.margin + this.contentWidth - 12,
        headerTop - 34,
        `Item LC 116: ${contract.lc116_codigo || fiscal.lc116_padrao}`,
        7,
        '/F1',
        PALETTE.white,
      )
    }

    curY = headerBottom - 16

    // =========================================================================
    // QUALIFICAÇÃO DAS PARTES
    // =========================================================================
    currentPage.addRect(
      this.margin,
      curY - 14,
      this.contentWidth,
      18,
      PALETTE.slateLight,
      PALETTE.slateBorder,
      0.6,
    )
    currentPage.addText(
      this.margin + 8,
      curY - 10,
      'QUALIFICAÇÃO DAS PARTES CONTRATANTES',
      8.5,
      '/F2',
      PALETTE.navyDark,
    )
    curY -= 22

    // CONTRATADA
    currentPage.addText(this.margin, curY, 'CONTRATADA:', 8.5, '/F2', PALETTE.navyPrimary)
    curY -= 11
    const contratadaLines = wrapText(partes.contratada, 102)
    for (const line of contratadaLines) {
      currentPage.addText(this.margin, curY, line, 8, '/F1', PALETTE.slateDark)
      curY -= 10
    }
    curY -= 4

    // CONTRATANTE
    currentPage.addText(this.margin, curY, 'CONTRATANTE:', 8.5, '/F2', PALETTE.navyPrimary)
    curY -= 11
    const contratanteLines = wrapText(partes.contratante, 102)
    for (const line of contratanteLines) {
      currentPage.addText(this.margin, curY, line, 8, '/F1', PALETTE.slateDark)
      curY -= 10
    }
    curY -= 8

    // Texto preambular
    const preambuloLines = wrapText(
      'As partes acima qualificadas têm, entre si, justo e acordado o presente Contrato de Prestação de Serviços e/ou Locação, que se regerá pelas disposições do Código Civil Brasileiro, legislação fiscal pertinente e pelas cláusulas e condições seguintes:',
      102,
    )
    for (const line of preambuloLines) {
      currentPage.addText(this.margin, curY, line, 8, '/F1', PALETTE.slateMuted)
      curY -= 10
    }
    curY -= 8

    // Helper de quebra de página
    const checkBreakPage = (neededHeight: number) => {
      if (curY - neededHeight < this.margin + this.footerHeightNormal) {
        currentPage = this.createNewPage()
        curY = this.pageHeight - this.margin - 10

        // Cabeçalho resumido para páginas de continuação
        currentPage.addRect(
          this.margin,
          curY - 18,
          this.contentWidth,
          20,
          PALETTE.navyDark,
          PALETTE.navyDark,
        )
        currentPage.addRect(
          this.margin,
          curY + 2 - 2,
          this.contentWidth,
          2,
          PALETTE.amber,
          PALETTE.amber,
        )
        currentPage.addText(
          this.margin + 8,
          curY - 13,
          `CONTRATO ${contract.numero} · ${tipo.toUpperCase()} (CONTINUAÇÃO)`,
          8,
          '/F2',
          PALETTE.white,
        )
        currentPage.addTextRight(
          this.margin + this.contentWidth - 8,
          curY - 13,
          partes.cliNome,
          8,
          '/F1',
          PALETTE.amberLight,
        )
        curY -= 30
      }
    }

    // =========================================================================
    // IMPRESSÃO DE TODAS AS CLÁUSULAS FORMAIS
    // =========================================================================
    for (const c of clausulas) {
      const wrapped = wrapText(c.texto, 100)
      const clauseHeight = 16 + wrapped.length * 10 + 6

      checkBreakPage(clauseHeight)

      // Barra do título da cláusula
      currentPage.addRect(
        this.margin,
        curY - 12,
        this.contentWidth,
        15,
        PALETTE.slateLight,
        PALETTE.slateBorder,
        0.5,
      )
      currentPage.addText(
        this.margin + 6,
        curY - 9,
        `${c.numero} - ${c.titulo}`,
        8,
        '/F2',
        PALETTE.navyDark,
      )
      curY -= 19

      // Texto da cláusula
      for (const line of wrapped) {
        checkBreakPage(12)
        currentPage.addText(this.margin + 4, curY, line, 8, '/F1', PALETTE.slateDark)
        curY -= 9.5
      }
      curY -= 4
    }

    // =========================================================================
    // BLOCO DE ASSINATURAS E FECHAMENTO
    // =========================================================================
    checkBreakPage(110)

    curY -= 8
    currentPage.addText(
      this.margin,
      curY,
      `São Paulo / SP, ${formatDate(contract.data_inicio || new Date().toISOString())}.`,
      8.5,
      '/F1',
      PALETTE.slateDark,
    )
    curY -= 35

    const colWidth = (this.contentWidth - 40) / 2
    const col1X = this.margin
    const col2X = this.margin + colWidth + 40

    // Linha CONTRATADA
    currentPage.addLine(col1X, curY, col1X + colWidth, curY, PALETTE.slateDark, 0.8)
    currentPage.addText(col1X + 5, curY - 11, partes.empNome, 7.5, '/F2', PALETTE.navyDark)
    currentPage.addText(
      col1X + 5,
      curY - 21,
      `Resp. Técnico: ${partes.empResp}`,
      7,
      '/F1',
      PALETTE.slateMuted,
    )
    currentPage.addText(
      col1X + 5,
      curY - 29,
      company?.cnpj ? `CNPJ: ${formatCPFCNPJ(company.cnpj)}` : 'CONTRATADA',
      7,
      '/F1',
      PALETTE.slateMuted,
    )

    // Linha CONTRATANTE
    currentPage.addLine(col2X, curY, col2X + colWidth, curY, PALETTE.slateDark, 0.8)
    currentPage.addText(col2X + 5, curY - 11, partes.cliNome, 7.5, '/F2', PALETTE.navyDark)
    currentPage.addText(
      col2X + 5,
      curY - 21,
      `Documento: ${partes.cliDoc}`,
      7,
      '/F1',
      PALETTE.slateMuted,
    )
    currentPage.addText(
      col2X + 5,
      curY - 29,
      'CONTRATANTE / REPRESENTANTE LEGAL',
      7,
      '/F1',
      PALETTE.slateMuted,
    )

    // =========================================================================
    // RODAPÉ EM TODAS AS PÁGINAS (COM PAGINAÇÃO CONTINUA N/TOTAL)
    // =========================================================================
    const totalPages = this.pages.length
    for (let i = 0; i < totalPages; i++) {
      const p = this.pages[i]
      const footerY = this.margin + 12

      p.addLine(
        this.margin,
        footerY + 12,
        this.margin + this.contentWidth,
        footerY + 12,
        PALETTE.slateBorder,
        0.5,
      )

      // Texto institucional da RD no rodapé
      const rodapeInfo = `${company?.nome || 'RD Engenharia e Segurança'} · CNPJ ${
        company?.cnpj ? formatCPFCNPJ(company.cnpj) : ''
      } · ${company?.endereco || 'São Paulo - SP'} · Foro de São Paulo/SP`
      p.addText(this.margin, footerY + 2, rodapeInfo, 6.5, '/F1', PALETTE.slateMuted)

      p.addTextRight(
        this.margin + this.contentWidth,
        footerY + 2,
        `Página ${i + 1} de ${totalPages}`,
        7,
        '/F2',
        PALETTE.navyDark,
      )
    }

    // =========================================================================
    // SERIALIZAÇÃO BINÁRIA EM PDF 1.4
    // =========================================================================
    return this.serializePdf(totalPages, Boolean(logoImage))
  }

  private serializePdf(pageCount: number, hasImage: boolean): Uint8Array {
    const lines: string[] = []
    lines.push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')

    const offsets: number[] = [0]
    let currentOffset = 0

    const encoder = new TextEncoder()
    const getByteLen = (s: string) => encoder.encode(s).length
    currentOffset = getByteLen(lines[0])

    // Obj 1: Catalog
    const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'
    offsets.push(currentOffset)
    currentOffset += getByteLen(obj1)
    lines.push(obj1)

    // Obj 2: Pages list
    const pageObjIds: number[] = []
    for (let i = 0; i < pageCount; i++) {
      pageObjIds.push(4 + i * 2)
    }
    const kidsStr = pageObjIds.map((id) => `${id} 0 R`).join(' ')
    const obj2 = `2 0 obj\n<< /Type /Pages /Kids [ ${kidsStr} ] /Count ${pageCount} >>\nendobj\n`
    offsets.push(currentOffset)
    currentOffset += getByteLen(obj2)
    lines.push(obj2)

    // Obj 3: Shared Resources
    let xobjectStr = ''
    if (hasImage) {
      xobjectStr = ' /XObject << /Im1 500 0 R >>'
    }
    const obj3 = `3 0 obj\n<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> >>${xobjectStr} /ProcSet [ /PDF /Text /ImageC ] >>\nendobj\n`
    offsets.push(currentOffset)
    currentOffset += getByteLen(obj3)
    lines.push(obj3)

    // Pages + Content Streams
    for (let i = 0; i < pageCount; i++) {
      const pageId = 4 + i * 2
      const contentId = pageId + 1
      const page = this.pages[i]

      // Page Object
      const pageObj = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${page.width} ${page.height} ] /Contents ${contentId} 0 R /Resources 3 0 R >>\nendobj\n`
      offsets.push(currentOffset)
      currentOffset += getByteLen(pageObj)
      lines.push(pageObj)

      // Content Stream
      const streamText = page.operations.join('\n') + '\n'
      const streamBytes = encoder.encode(streamText)
      const contentObj = `${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamText}endstream\nendobj\n`
      offsets.push(currentOffset)
      currentOffset += getByteLen(contentObj)
      lines.push(contentObj)
    }

    // Obj 500: Imagem do Logo oficial (se presente)
    let logoHeaderBytes: Uint8Array | null = null
    let logoTrailerBytes: Uint8Array | null = null
    let logoStreamBytes: Uint8Array | null = null
    let logoOffset = 0

    if (hasImage && this.logoData) {
      logoOffset = currentOffset
      offsets[500] = logoOffset
      const headerText = `500 0 obj\n<< /Type /XObject /Subtype /Image /Width ${this.logoData.width} /Height ${this.logoData.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${this.logoData.jpegBytes.length} >>\nstream\n`
      const trailerText = '\nendstream\nendobj\n'
      logoHeaderBytes = encoder.encode(headerText)
      logoStreamBytes = this.logoData.jpegBytes
      logoTrailerBytes = encoder.encode(trailerText)
      currentOffset += logoHeaderBytes.length + logoStreamBytes.length + logoTrailerBytes.length
    }

    // XRef Table
    const xrefOffset = currentOffset
    const maxObjNum = hasImage ? 500 : 3 + pageCount * 2
    let xref = `xref\n0 ${maxObjNum + 1}\n0000000000 65535 f \n`
    for (let i = 1; i <= maxObjNum; i++) {
      const off = offsets[i] || 0
      if (off > 0) {
        xref += `${String(off).padStart(10, '0')} 00000 n \n`
      } else {
        xref += `0000000000 65535 f \n`
      }
    }
    const trailer = `trailer\n<< /Size ${maxObjNum + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

    lines.push(xref)
    lines.push(trailer)

    // Montar os buffers
    const baseText = lines.slice(0, 3 + pageCount * 2).join('')
    const baseBytes = encoder.encode(baseText)
    const endText = lines.slice(3 + pageCount * 2).join('')
    const endBytes = encoder.encode(endText)

    if (hasImage && logoHeaderBytes && logoStreamBytes && logoTrailerBytes) {
      const totalLen =
        baseBytes.length +
        logoHeaderBytes.length +
        logoStreamBytes.length +
        logoTrailerBytes.length +
        endBytes.length
      const finalBuf = new Uint8Array(totalLen)
      let pos = 0

      finalBuf.set(baseBytes, pos)
      pos += baseBytes.length

      finalBuf.set(logoHeaderBytes, pos)
      pos += logoHeaderBytes.length

      finalBuf.set(logoStreamBytes, pos)
      pos += logoStreamBytes.length

      finalBuf.set(logoTrailerBytes, pos)
      pos += logoTrailerBytes.length

      finalBuf.set(endBytes, pos)
      return finalBuf
    }

    const finalPdfStr = lines.join('')
    return encoder.encode(finalPdfStr)
  }
}

/**
 * Função pública para gerar o PDF formal de qualquer contrato cadastrado
 */
export async function generateContractPdfBlob(contract: ContractModel): Promise<Blob> {
  let client: CustomerModel | null = null
  let company: CompanySettingsModel | null = null

  try {
    const [custRes, compRes] = await Promise.all([
      contract.cliente
        ? pb
            .collection('customers')
            .getOne<CustomerModel>(contract.cliente)
            .catch(() => null)
        : Promise.resolve(null),
      pb
        .collection('company_settings')
        .getFullList<CompanySettingsModel>({
          filter: 'singleton_key = "only"',
          $autoCancel: false,
        })
        .catch(() => []),
    ])
    client = custRes
    if (compRes && compRes.length > 0) company = compRes[0]
  } catch (err) {
    console.warn('[contractPdfExport] Aviso ao buscar complementos:', err)
  }

  // Carregar logo oficial da empresa para o PDF (Item 1 do pedido - regra permanente)
  let logoImage: LoadedPdfImage | null = null
  try {
    logoImage = await loadCompanyLogoForPdf(company?.logo_url)
  } catch (err) {
    console.warn('[contractPdfExport] Falha ao carregar logo da empresa:', err)
  }

  const builder = new ContractPdfDocumentBuilder()
  const bytes = builder.build({
    contract,
    client,
    company,
    logoImage,
  })

  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
}

/**
 * Faz o download direto do PDF do contrato no navegador
 */
export async function downloadContractPdf(contract: ContractModel): Promise<void> {
  const blob = await generateContractPdfBlob(contract)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Contrato_${contract.numero || 'Formal'}.pdf`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
