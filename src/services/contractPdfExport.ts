import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage, PDFImage } from 'pdf-lib'
import pb from '@/lib/pocketbase/client'
import { formatCPFCNPJ, formatDate } from '@/lib/formatters'
import { ContractModel, CustomerModel, CompanySettingsModel } from '@/types/erp'
import { loadCompanyLogoForPdf } from '@/services/proposalPdfExport'
import { getPartesQualificacao, getContractClauses } from '@/data/contractClauseTemplates'
import { CONTRACT_FISCAL_MAP } from '@/data/contractFiscalMapping'

// Cores da identidade visual RD Engenharia & Segurança
const COLORS = {
  navyDark: rgb(15 / 255, 23 / 255, 42 / 255), // #0f172a
  navyPrimary: rgb(30 / 255, 58 / 255, 138 / 255), // #1e3a8a
  navyMid: rgb(29 / 255, 78 / 255, 216 / 255), // #1d4ed8
  amber: rgb(245 / 255, 158 / 255, 11 / 255), // #f59e0b
  amberLight: rgb(251 / 255, 191 / 255, 36 / 255), // #fbbf24
  slateDark: rgb(15 / 255, 23 / 255, 42 / 255),
  slateMuted: rgb(100 / 255, 116 / 255, 139 / 255),
  slateLight: rgb(248 / 255, 250 / 255, 252 / 255),
  slateBorder: rgb(203 / 255, 213 / 255, 225 / 255),
  white: rgb(1, 1, 1),
}

/**
 * Sanitiza e normaliza o texto para WinAnsiEncoding do StandardFonts do pdf-lib.
 * WinAnsi suporta todos os caracteres acentuados do português (á, à, ã, â, é, ê, í, ó, ô, õ, ú, ü, ç,
 * Á, À, Ã, Â, É, Ê, Í, Ó, Ô, Õ, Ú, Ü, Ç, º, ª, §, ¿, ¡, —, –, “, ”, ‘, ’, •, …, etc.).
 * Esta função garante normalização NFC para que acentos não fiquem em caracteres combinados isolados,
 * mapeia caracteres tipográficos para o equivalente WinAnsi e previne que caracteres fora do WinAnsi
 * disparem exceções.
 */
export function sanitizeWinAnsiText(str: string): string {
  if (!str) return ''
  // Normaliza primeiro para NFC (ex: 'c' + cedilha combinada -> 'ç')
  const normalized = str.normalize('NFC')
  let res = ''

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    const code = ch.charCodeAt(0)

    // ASCII imprimível (32 a 126)
    if (code >= 32 && code <= 126) {
      res += ch
      continue
    }

    // Quebra de linha e tabulação
    if (code === 10 || code === 13 || code === 9) {
      res += ch
      continue
    }

    // Faixa estendida Latin-1 (160 a 255) suportada em WinAnsi:
    // cobre á, à, ã, â, é, ê, í, ó, ô, õ, ú, ü, ç, Á, À, Ã, Â, É, Ê, Í, Ó, Ô, Õ, Ú, Ü, Ç, º, ª, §, etc.
    if (code >= 160 && code <= 255) {
      res += ch
      continue
    }

    // Caracteres tipográficos do WinAnsi mapeados pelo pdf-lib:
    // — (em dash, U+2014)
    // – (en dash, U+2013)
    // “ (aspas duplas esquerda, U+201C)
    // ” (aspas duplas direita, U+201D)
    // ‘ (aspas simples esquerda, U+2018)
    // ’ (aspas simples direita, U+2019)
    // • (bullet, U+2022)
    // … (reticências, U+2026)
    // ™ (trademark, U+2122)
    // € (euro, U+20AC)
    // ‰ (per mille, U+2030)
    // ‹ (single left angle, U+2039)
    // › (single right angle, U+203A)
    // † (dagger, U+2020)
    // ‡ (double dagger, U+2021)
    // œ (oe ligature, U+0153)
    // Œ (OE ligature, U+0152)
    // š (s caron, U+0161)
    // Š (S caron, U+0160)
    // ž (z caron, U+017E)
    // Ž (Z caron, U+017D)
    // Ÿ (Y dieresis, U+0178)
    // ˆ (circumflex accent, U+02C6)
    // ˜ (tilde, U+02DC)
    if (
      code === 0x2014 ||
      code === 0x2013 ||
      code === 0x201c ||
      code === 0x201d ||
      code === 0x2018 ||
      code === 0x2019 ||
      code === 0x2022 ||
      code === 0x2026 ||
      code === 0x2122 ||
      code === 0x20ac ||
      code === 0x2030 ||
      code === 0x2039 ||
      code === 0x203a ||
      code === 0x2020 ||
      code === 0x2021 ||
      code === 0x0153 ||
      code === 0x0152 ||
      code === 0x0161 ||
      code === 0x0160 ||
      code === 0x017e ||
      code === 0x017d ||
      code === 0x0178 ||
      code === 0x02c6 ||
      code === 0x02dc
    ) {
      res += ch
      continue
    }

    // Caracteres comuns adicionais fora de WinAnsi -> mapear com segurança para ASCII / WinAnsi
    if (ch === '\u2010' || ch === '\u2011' || ch === '\u2212') {
      res += '-'
      continue
    }
    if (ch === '\u00A0') {
      res += ' '
      continue
    }

    // Fallback: se for caractere não suportado por WinAnsi (ex: emojis, ideogramas)
    // Substitui por espaço sem estourar erro
    res += ' '
  }

  return res
}

/**
 * Quebra o texto em linhas de acordo com a largura real calculada pela fonte do pdf-lib.
 */
export function wrapTextByFont(
  text: string,
  maxWidth: number,
  font: PDFFont,
  fontSize: number,
): string[] {
  if (!text) return []
  const clean = sanitizeWinAnsiText(text).trim()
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
      } else {
        const testLine = `${current} ${w}`
        const width = font.widthOfTextAtSize(testLine, fontSize)
        if (width <= maxWidth) {
          current = testLine
        } else {
          result.push(current)
          current = w
        }
      }
    }
    if (current) {
      result.push(current)
    }
  }

  return result
}

export interface ContractPdfBuilderOptions {
  contract: ContractModel
  client?: CustomerModel | null
  company?: CompanySettingsModel | null
  logoImage?: { jpegBytes: Uint8Array; width: number; height: number } | null
}

/**
 * Construtor profissional do PDF do Contrato utilizando pdf-lib.
 * Gera documento com XRef válida padrão, acentuação completa em português e layout idêntico à v0.0.324.
 */
/**
 * Deduplica linhas de listas de itens ou serviços no texto (ex: listas de equipamentos
 * ou resumos com itens duplicados em anexo), somando quantidades quando identificadas.
 */
export function deduplicateContractDescriptionText(text: string): string {
  if (!text) return ''
  const trimmed = text.trim()
  if (!trimmed) return ''

  // Divide em linhas ou marcadores comuns
  const rawLines = trimmed.split(/\r?\n/)
  if (rawLines.length <= 1 && !trimmed.includes(';') && !trimmed.includes('•')) {
    return trimmed
  }

  // Tenta quebrar por linha; se for uma linha única com separadores ';' ou '•', divide por eles
  let items = rawLines
  let separator = '\n'
  if (rawLines.length === 1) {
    if (trimmed.includes(';') && (trimmed.match(/;/g) || []).length >= 2) {
      items = trimmed
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
      separator = ';\n'
    } else if (trimmed.includes('•') && (trimmed.match(/•/g) || []).length >= 2) {
      items = trimmed
        .split('•')
        .map((s) => s.trim())
        .filter(Boolean)
      separator = '\n• '
    }
  }

  // Deduplicação com agregação de quantidades:
  // Padrões comuns:
  // "3x Câmera Dome 1080p - R$ 150,00"
  // "Câmera Dome 1080p - Qtd: 3"
  // "10 UN - Conector BNC"
  // "Item - 2 un"
  interface AggregatedItem {
    originalPrefix: string
    descricaoKey: string
    descricaoExibicao: string
    quantidade: number
    unidade: string
    valorUnitarioStr: string
    restoTexto: string
    linhaOriginal: string
  }

  const map = new Map<string, AggregatedItem>()
  const listOrder: string[] = []

  // Regex para capturar quantidade no início: "3x ...", "3 x ...", "03 UN ...", "3 - ..."
  const regexInicioQtd =
    /^(?:(\d+(?:[.,]\d+)?)\s*(?:x|un|und|unidades?|pçs?|pcs?|cx)?\s*[-–—:]?\s+)(.*)$/i
  // Regex para capturar quantidade no fim: "... - Qtd: 3", "... (3 un)", "... - 3 UN"
  const regexFimQtd =
    /^(.*?)(?:\s*[-–—:]?\s*(?:qtd|quantidade)?\s*[:(]?\s*(\d+(?:[.,]\d+)?)\s*(?:un|und|unidades?|pçs?|pcs?)?\s*\)?)$/i

  for (let line of items) {
    const rawLine = line.trim()
    if (!rawLine) continue

    // Limpa marcador de início (bullet, hífen, asterisco)
    const bulletMatch = rawLine.match(/^([•\-*]\s*)(.*)$/)
    const prefix = bulletMatch ? bulletMatch[1] : ''
    const content = bulletMatch ? bulletMatch[2].trim() : rawLine

    let parsedQtd = 1
    let desc = content
    let unit = ''

    const mInicio = content.match(regexInicioQtd)
    if (mInicio) {
      parsedQtd = parseFloat(mInicio[1].replace(',', '.')) || 1
      desc = mInicio[2].trim()
    } else {
      const mFim = content.match(regexFimQtd)
      if (mFim) {
        desc = mFim[1].trim()
        parsedQtd = parseFloat(mFim[2].replace(',', '.')) || 1
      }
    }

    // Normaliza chave de comparação (sem espaços múltiplos, minúsculas)
    const normKey = desc.toLowerCase().replace(/\s+/g, ' ').trim()

    if (map.has(normKey)) {
      const existing = map.get(normKey)!
      existing.quantidade += parsedQtd
    } else {
      const item: AggregatedItem = {
        originalPrefix: prefix,
        descricaoKey: normKey,
        descricaoExibicao: desc,
        quantidade: parsedQtd,
        unidade: unit,
        valorUnitarioStr: '',
        restoTexto: '',
        linhaOriginal: rawLine,
      }
      map.set(normKey, item)
      listOrder.push(normKey)
    }
  }

  // Se nenhuma linha foi duplicada e todas as quantidades eram 1 sem formatação expressa,
  // ou se só havia 1 item, mantém sem alterar
  let hadDuplicates = false
  for (const [, item] of map) {
    if (item.quantidade > 1) {
      hadDuplicates = true
      break
    }
  }
  if (!hadDuplicates && map.size === items.length) {
    return trimmed
  }

  // Reconstrói a lista limpa e deduplicada
  const resultLines = listOrder.map((key) => {
    const it = map.get(key)!
    const prefix = it.originalPrefix || (separator.includes('•') ? '' : '')
    if (it.quantidade > 1) {
      return `${prefix}${it.quantidade}x ${it.descricaoExibicao}`
    }
    return it.originalPrefix ? `${it.originalPrefix}${it.descricaoExibicao}` : it.descricaoExibicao
  })

  return resultLines.join(separator.includes(';') ? '; ' : '\n')
}

export class ContractPdfDocumentBuilder {
  private pdfDoc!: PDFDocument
  private fontRegular!: PDFFont
  private fontBold!: PDFFont

  private margin = 36 // 0.5 polegada = 36 pt
  private pageWidth = 595.28 // A4 width
  private pageHeight = 841.89 // A4 height
  private contentWidth = 595.28 - 36 * 2 // 523.28 pt

  private footerHeightNormal = 38

  public async build(options: ContractPdfBuilderOptions): Promise<Uint8Array> {
    const { contract, client, company, logoImage } = options

    this.pdfDoc = await PDFDocument.create()
    this.fontRegular = await this.pdfDoc.embedFont(StandardFonts.Helvetica)
    this.fontBold = await this.pdfDoc.embedFont(StandardFonts.HelveticaBold)

    // Embed da imagem do logo se disponível
    let embeddedLogo: PDFImage | null = null
    if (logoImage && logoImage.jpegBytes && logoImage.jpegBytes.length > 0) {
      try {
        embeddedLogo = await this.pdfDoc.embedJpg(logoImage.jpegBytes)
      } catch (err) {
        console.warn('[ContractPdfDocumentBuilder] Falha ao embutir logo JPG no pdf-lib:', err)
      }
    }

    const tipoBase = contract.tipo_contrato || 'Locação de Equipamentos'
    const tipo =
      tipoBase === 'Outro' && contract.tipo_contrato_outro?.trim()
        ? `Outro (${contract.tipo_contrato_outro.trim()})`
        : tipoBase
    const fiscal = CONTRACT_FISCAL_MAP[tipoBase] || CONTRACT_FISCAL_MAP['Outro']

    // Item 1 do pedido do usuário: Deduplicação de itens anexos repetidos na montagem do documento
    // O texto original salvo no banco permanece intacto; apenas o contrato virtual passado para as
    // cláusulas do PDF recebe a descrição deduplicada (somando quantidades idênticas).
    const contractForDoc: ContractModel = {
      ...contract,
      descricao: contract.descricao
        ? deduplicateContractDescriptionText(contract.descricao)
        : contract.descricao,
    }

    const partes = getPartesQualificacao(contractForDoc, client, company)
    const clausulas = getContractClauses(contractForDoc, client, company)

    const pages: PDFPage[] = []

    const createNewPage = (): { page: PDFPage; startY: number } => {
      const page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight])
      pages.push(page)
      return { page, startY: this.pageHeight - this.margin }
    }

    let { page: currentPage, startY: curY } = createNewPage()

    // =========================================================================
    // PÁGINA 1: CABEÇALHO FORMAL COM IDENTIDADE RD (AZUL MARINHO + ÂMBAR)
    // =========================================================================
    const headerHeight = 60
    const headerTop = curY
    const headerBottom = headerTop - headerHeight

    // Fundo azul marinho
    currentPage.drawRectangle({
      x: this.margin,
      y: headerBottom,
      width: this.contentWidth,
      height: headerHeight,
      color: COLORS.navyDark,
    })

    // Friso superior âmbar
    currentPage.drawRectangle({
      x: this.margin,
      y: headerTop - 3.5,
      width: this.contentWidth,
      height: 3.5,
      color: COLORS.amber,
    })

    // Logo oficial da empresa proporcional no cabeçalho (Item 1 do pedido - regra permanente)
    const logoX = this.margin + 10
    const logoY = headerBottom + 10
    const logoBoxSize = 40

    // Caixa branca para acomodar a logo
    currentPage.drawRectangle({
      x: logoX,
      y: logoY,
      width: logoBoxSize,
      height: logoBoxSize,
      color: COLORS.white,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.8,
    })

    if (embeddedLogo && logoImage && logoImage.width > 0 && logoImage.height > 0) {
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

      currentPage.drawImage(embeddedLogo, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      })
    } else {
      // Fallback seguro institucional
      currentPage.drawText('RD', {
        x: logoX + 10,
        y: logoY + 13,
        size: 16,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
    }

    // Título e dados do contrato no cabeçalho
    const textStartX = this.margin + 58
    currentPage.drawText(sanitizeWinAnsiText('INSTRUMENTO PARTICULAR DE CONTRATO'), {
      x: textStartX,
      y: headerTop - 20,
      size: 11,
      font: this.fontBold,
      color: COLORS.white,
    })

    currentPage.drawText(sanitizeWinAnsiText(tipo.toUpperCase()), {
      x: textStartX,
      y: headerTop - 32,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.amberLight,
    })

    const headerSub = `Contrato nº: ${contract.numero} · Início: ${
      contract.data_inicio ? formatDate(contract.data_inicio) : 'Imediato'
    } · Status: ${contract.status || 'Ativo'}`
    currentPage.drawText(sanitizeWinAnsiText(headerSub), {
      x: textStartX,
      y: headerTop - 44,
      size: 7.5,
      font: this.fontRegular,
      color: COLORS.slateBorder,
    })

    // Lado direito: Documento Fiscal Vinculado (NF-e ou NFS-e)
    const tagDocFiscal =
      fiscal.documento_fiscal_tipo === 'nfe' ? 'DOCUMENTO FISCAL: NF-e' : 'DOCUMENTO FISCAL: NFS-e'
    const tagWidth = this.fontBold.widthOfTextAtSize(tagDocFiscal, 8)
    const rightMarginX = this.margin + this.contentWidth - 12
    currentPage.drawText(sanitizeWinAnsiText(tagDocFiscal), {
      x: Math.max(0, rightMarginX - tagWidth),
      y: headerTop - 22,
      size: 8,
      font: this.fontBold,
      color: COLORS.amber,
    })

    if (contract.lc116_codigo || fiscal.lc116_padrao) {
      const lcStr = `Item LC 116: ${contract.lc116_codigo || fiscal.lc116_padrao}`
      const lcWidth = this.fontRegular.widthOfTextAtSize(lcStr, 7)
      currentPage.drawText(sanitizeWinAnsiText(lcStr), {
        x: Math.max(0, rightMarginX - lcWidth),
        y: headerTop - 34,
        size: 7,
        font: this.fontRegular,
        color: COLORS.white,
      })
    }

    curY = headerBottom - 16

    // =========================================================================
    // QUALIFICAÇÃO DAS PARTES
    // =========================================================================
    currentPage.drawRectangle({
      x: this.margin,
      y: curY - 14,
      width: this.contentWidth,
      height: 18,
      color: COLORS.slateLight,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.6,
    })

    currentPage.drawText(sanitizeWinAnsiText('QUALIFICAÇÃO DAS PARTES CONTRATANTES'), {
      x: this.margin + 8,
      y: curY - 10,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    curY -= 22

    // CONTRATADA
    currentPage.drawText(sanitizeWinAnsiText('CONTRATADA:'), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyPrimary,
    })
    curY -= 11

    const contratadaLines = wrapTextByFont(
      partes.contratada,
      this.contentWidth,
      this.fontRegular,
      8,
    )
    for (const line of contratadaLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateDark,
      })
      curY -= 10
    }
    curY -= 4

    // CONTRATANTE
    currentPage.drawText(sanitizeWinAnsiText('CONTRATANTE:'), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyPrimary,
    })
    curY -= 11

    const contratanteLines = wrapTextByFont(
      partes.contratante,
      this.contentWidth,
      this.fontRegular,
      8,
    )
    for (const line of contratanteLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateDark,
      })
      curY -= 10
    }
    curY -= 8

    // Texto preambular
    const preambuloStr =
      'As partes acima qualificadas têm, entre si, justo e acordado o presente Contrato de Prestação de Serviços e/ou Locação, que se regerá pelas disposições do Código Civil Brasileiro, legislação fiscal pertinente e pelas cláusulas e condições seguintes:'
    const preambuloLines = wrapTextByFont(preambuloStr, this.contentWidth, this.fontRegular, 8)
    for (const line of preambuloLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      })
      curY -= 10
    }
    curY -= 8

    // Helper de quebra de página
    const checkBreakPage = (neededHeight: number) => {
      if (curY - neededHeight < this.margin + this.footerHeightNormal) {
        const newPageRes = createNewPage()
        currentPage = newPageRes.page
        curY = this.pageHeight - this.margin - 10

        // Cabeçalho resumido para páginas de continuação
        currentPage.drawRectangle({
          x: this.margin,
          y: curY - 18,
          width: this.contentWidth,
          height: 20,
          color: COLORS.navyDark,
        })

        currentPage.drawRectangle({
          x: this.margin,
          y: curY,
          width: this.contentWidth,
          height: 2,
          color: COLORS.amber,
        })

        currentPage.drawText(
          sanitizeWinAnsiText(`CONTRATO ${contract.numero} · ${tipo.toUpperCase()} (CONTINUAÇÃO)`),
          {
            x: this.margin + 8,
            y: curY - 13,
            size: 8,
            font: this.fontBold,
            color: COLORS.white,
          },
        )

        const cliTitle = sanitizeWinAnsiText(partes.cliNome)
        const cliWidth = this.fontRegular.widthOfTextAtSize(cliTitle, 8)
        currentPage.drawText(cliTitle, {
          x: Math.max(0, this.margin + this.contentWidth - 8 - cliWidth),
          y: curY - 13,
          size: 8,
          font: this.fontRegular,
          color: COLORS.amberLight,
        })

        curY -= 30
      }
    }

    // =========================================================================
    // IMPRESSÃO DE TODAS AS CLÁUSULAS FORMAIS
    // =========================================================================
    for (const c of clausulas) {
      const wrapped = wrapTextByFont(c.texto, this.contentWidth - 8, this.fontRegular, 8)
      const clauseHeight = 16 + wrapped.length * 10 + 6

      checkBreakPage(clauseHeight)

      // Barra do título da cláusula
      currentPage.drawRectangle({
        x: this.margin,
        y: curY - 12,
        width: this.contentWidth,
        height: 15,
        color: COLORS.slateLight,
        borderColor: COLORS.slateBorder,
        borderWidth: 0.5,
      })

      currentPage.drawText(sanitizeWinAnsiText(`${c.numero} - ${c.titulo}`), {
        x: this.margin + 6,
        y: curY - 9,
        size: 8,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
      curY -= 19

      // Texto da cláusula
      for (const line of wrapped) {
        checkBreakPage(12)
        currentPage.drawText(sanitizeWinAnsiText(line), {
          x: this.margin + 4,
          y: curY,
          size: 8,
          font: this.fontRegular,
          color: COLORS.slateDark,
        })
        curY -= 9.5
      }
      curY -= 4
    }

    // =========================================================================
    // BLOCO DE ASSINATURAS E FECHAMENTO
    // =========================================================================
    checkBreakPage(110)

    curY -= 8
    const dataLocalStr = `São Paulo / SP, ${formatDate(
      contract.data_inicio || new Date().toISOString(),
    )}.`
    currentPage.drawText(sanitizeWinAnsiText(dataLocalStr), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontRegular,
      color: COLORS.slateDark,
    })
    curY -= 35

    const colWidth = (this.contentWidth - 40) / 2
    const col1X = this.margin
    const col2X = this.margin + colWidth + 40

    // Linha CONTRATADA
    currentPage.drawLine({
      start: { x: col1X, y: curY },
      end: { x: col1X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })

    currentPage.drawText(sanitizeWinAnsiText(partes.empNome), {
      x: col1X + 5,
      y: curY - 11,
      size: 7.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    currentPage.drawText(sanitizeWinAnsiText(`Resp. Técnico: ${partes.empResp}`), {
      x: col1X + 5,
      y: curY - 21,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })
    currentPage.drawText(
      sanitizeWinAnsiText(company?.cnpj ? `CNPJ: ${formatCPFCNPJ(company.cnpj)}` : 'CONTRATADA'),
      {
        x: col1X + 5,
        y: curY - 29,
        size: 7,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      },
    )

    // Linha CONTRATANTE
    currentPage.drawLine({
      start: { x: col2X, y: curY },
      end: { x: col2X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })

    currentPage.drawText(sanitizeWinAnsiText(partes.cliNome), {
      x: col2X + 5,
      y: curY - 11,
      size: 7.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    currentPage.drawText(sanitizeWinAnsiText(`Documento: ${partes.cliDoc}`), {
      x: col2X + 5,
      y: curY - 21,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })
    currentPage.drawText(sanitizeWinAnsiText('CONTRATANTE / REPRESENTANTE LEGAL'), {
      x: col2X + 5,
      y: curY - 29,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })

    // =========================================================================
    // RODAPÉ EM TODAS AS PÁGINAS (COM PAGINAÇÃO CONTINUA N/TOTAL)
    // =========================================================================
    const totalPages = pages.length
    for (let i = 0; i < totalPages; i++) {
      const p = pages[i]
      const footerY = this.margin + 12

      p.drawLine({
        start: { x: this.margin, y: footerY + 12 },
        end: { x: this.margin + this.contentWidth, y: footerY + 12 },
        color: COLORS.slateBorder,
        thickness: 0.5,
      })

      // Texto institucional da RD no rodapé
      const rodapeInfo = `${company?.nome || 'RD Engenharia e Segurança'} · CNPJ ${
        company?.cnpj ? formatCPFCNPJ(company.cnpj) : ''
      } · ${company?.endereco || 'São Paulo - SP'} · Foro de São Paulo/SP`

      p.drawText(sanitizeWinAnsiText(rodapeInfo), {
        x: this.margin,
        y: footerY + 2,
        size: 6.5,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      })

      const pagStr = `Página ${i + 1} de ${totalPages}`
      const pagWidth = this.fontBold.widthOfTextAtSize(pagStr, 7)
      p.drawText(sanitizeWinAnsiText(pagStr), {
        x: this.margin + this.contentWidth - pagWidth,
        y: footerY + 2,
        size: 7,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
    }

    return await this.pdfDoc.save()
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
  let logoImage: { jpegBytes: Uint8Array; width: number; height: number } | null = null
  try {
    logoImage = await loadCompanyLogoForPdf(company?.logo_url)
  } catch (err) {
    console.warn('[contractPdfExport] Falha ao carregar logo da empresa:', err)
  }

  const builder = new ContractPdfDocumentBuilder()
  const bytes = await builder.build({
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
