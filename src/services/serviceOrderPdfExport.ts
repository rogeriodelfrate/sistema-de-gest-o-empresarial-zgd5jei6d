import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage, PDFImage } from 'pdf-lib'
import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone, formatCEP } from '@/lib/formatters'
import {
  CustomerModel,
  ServiceOrderModel,
  CompanySettingsModel,
} from '@/types/erp'
import { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'
import { loadCompanyLogoForPdf } from '@/services/proposalPdfExport'

// Cores corporativas RD Engenharia & Segurança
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

export function sanitizeWinAnsiText(str: string): string {
  if (!str) return ''
  const normalized = str.normalize('NFC')
  let res = ''

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    const code = ch.charCodeAt(0)

    if (code >= 32 && code <= 126) {
      res += ch
      continue
    }

    if (code === 10 || code === 13 || code === 9) {
      res += ch
      continue
    }

    if (code >= 160 && code <= 255) {
      res += ch
      continue
    }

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

    if (ch === '\u2010' || ch === '\u2011' || ch === '\u2212') {
      res += '-'
      continue
    }
    if (ch === '\u00A0') {
      res += ' '
      continue
    }

    res += ' '
  }

  return res
}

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

export interface ServiceOrderPdfOptions {
  order: ServiceOrderModel
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
  company?: CompanySettingsModel | null
  responsavelNome?: string
  showPrices?: boolean // Toggle de valores dos itens e totais
}

export class ServiceOrderPdfBuilder {
  private pdfDoc!: PDFDocument
  private fontRegular!: PDFFont
  private fontBold!: PDFFont

  private margin = 36
  private pageWidth = 595.28 // A4
  private pageHeight = 841.89 // A4
  private contentWidth = 595.28 - 36 * 2

  public async build(options: ServiceOrderPdfOptions): Promise<Uint8Array> {
    const { order, client, items = [], company, responsavelNome, showPrices = false } = options

    this.pdfDoc = await PDFDocument.create()
    this.fontRegular = await this.pdfDoc.embedFont(StandardFonts.Helvetica)
    this.fontBold = await this.pdfDoc.embedFont(StandardFonts.HelveticaBold)

    // Logo oficial da empresa obrigatório
    let embeddedLogo: PDFImage | null = null
    try {
      const logoData = await loadCompanyLogoForPdf(company?.logo_url)
      if (logoData && logoData.jpegBytes && logoData.jpegBytes.length > 0) {
        embeddedLogo = await this.pdfDoc.embedJpg(logoData.jpegBytes)
      }
    } catch (err) {
      console.warn('[ServiceOrderPdfBuilder] Aviso ao embutir logo oficial:', err)
    }

    const pages: PDFPage[] = []
    const createNewPage = (): { page: PDFPage; startY: number } => {
      const page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight])
      pages.push(page)
      return { page, startY: this.pageHeight - this.margin }
    }

    let { page: currentPage, startY: curY } = createNewPage()

    // =========================================================================
    // 1. CABEÇALHO OFICIAL RD (AZUL CORPORATIVO + ÂMBAR)
    // =========================================================================
    const headerHeight = 58
    const headerTop = curY
    const headerBottom = headerTop - headerHeight

    currentPage.drawRectangle({
      x: this.margin,
      y: headerBottom,
      width: this.contentWidth,
      height: headerHeight,
      color: COLORS.navyDark,
    })

    // Friso âmbar institucional
    currentPage.drawRectangle({
      x: this.margin,
      y: headerTop - 3.5,
      width: this.contentWidth,
      height: 3.5,
      color: COLORS.amber,
    })

    // Logo box
    const logoX = this.margin + 8
    const logoY = headerBottom + 9
    const logoBoxSize = 40

    currentPage.drawRectangle({
      x: logoX,
      y: logoY,
      width: logoBoxSize,
      height: logoBoxSize,
      color: COLORS.white,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.8,
    })

    if (embeddedLogo) {
      currentPage.drawImage(embeddedLogo, {
        x: logoX + 2,
        y: logoY + 2,
        width: logoBoxSize - 4,
        height: logoBoxSize - 4,
      })
    } else {
      currentPage.drawText('RD', {
        x: logoX + 11,
        y: logoY + 13,
        size: 15,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
    }

    const textStartX = this.margin + 56
    currentPage.drawText('RD ENGENHARIA E SEGURANCA', {
      x: textStartX,
      y: headerTop - 18,
      size: 9.5,
      font: this.fontBold,
      color: COLORS.amberLight,
    })

    currentPage.drawText(sanitizeWinAnsiText('ORDEM DE SERVICO TECNICA'), {
      x: textStartX,
      y: headerTop - 32,
      size: 12,
      font: this.fontBold,
      color: COLORS.white,
    })

    const dataAberturaStr = order.data_abertura ? formatDate(order.data_abertura) : '-'
    const osSubText = `OS: ${order.numero || 'S/N'}  |  Abertura: ${dataAberturaStr}  |  Status: ${order.status || 'Aberta'}`
    currentPage.drawText(sanitizeWinAnsiText(osSubText), {
      x: textStartX,
      y: headerTop - 45,
      size: 7.5,
      font: this.fontRegular,
      color: COLORS.slateBorder,
    })

    curY = headerBottom - 14

    const checkBreakPage = (needed: number) => {
      if (curY - needed < this.margin + 40) {
        const next = createNewPage()
        currentPage = next.page
        curY = this.pageHeight - this.margin - 10

        // Cabeçalho resumido continuação
        currentPage.drawRectangle({
          x: this.margin,
          y: curY - 16,
          width: this.contentWidth,
          height: 18,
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
          sanitizeWinAnsiText(`ORDEM DE SERVIÇO Nº ${order.numero} (CONTINUAÇÃO)`),
          {
            x: this.margin + 8,
            y: curY - 12,
            size: 8,
            font: this.fontBold,
            color: COLORS.white,
          },
        )
        curY -= 26
      }
    }

    // =========================================================================
    // 2. DADOS DO CLIENTE / LOCAL DE ATENDIMENTO
    // =========================================================================
    checkBreakPage(70)
    currentPage.drawRectangle({
      x: this.margin,
      y: curY - 14,
      width: this.contentWidth,
      height: 16,
      color: COLORS.slateLight,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.6,
    })
    currentPage.drawText(sanitizeWinAnsiText('CLIENTE / LOCAL DE ATENDIMENTO'), {
      x: this.margin + 6,
      y: curY - 10,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    curY -= 20

    const cliNome = client?.nome_razao || 'Cliente não identificado'
    const cliDoc = client?.documento ? formatCPFCNPJ(client.documento) : '-'
    const cliFone = client?.telefone ? formatPhone(client.telefone) : '-'
    const cliEmail = client?.email || '-'
    const cliEnd = [
      client?.logradouro ? `${client.logradouro}, ${client.numero || 's/n'}` : '',
      client?.complemento || '',
      client?.bairro || '',
      client?.cidade && client?.uf ? `${client.cidade}/${client.uf}` : '',
      client?.cep ? `CEP: ${formatCEP(client.cep)}` : '',
    ]
      .filter(Boolean)
      .join(' - ')

    currentPage.drawText(sanitizeWinAnsiText(`Nome / Razão: ${cliNome}`), {
      x: this.margin,
      y: curY,
      size: 8,
      font: this.fontBold,
      color: COLORS.slateDark,
    })
    curY -= 11

    currentPage.drawText(
      sanitizeWinAnsiText(`CNPJ/CPF: ${cliDoc}  |  Telefone: ${cliFone}  |  E-mail: ${cliEmail}`),
      {
        x: this.margin,
        y: curY,
        size: 7.5,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      },
    )
    curY -= 11

    if (cliEnd) {
      currentPage.drawText(sanitizeWinAnsiText(`Endereço: ${cliEnd}`), {
        x: this.margin,
        y: curY,
        size: 7.5,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      })
      curY -= 13
    } else {
      curY -= 4
    }

    // =========================================================================
    // 3. EXECUÇÃO TÉCNICA E CRONOGRAMA
    // =========================================================================
    checkBreakPage(60)
    currentPage.drawRectangle({
      x: this.margin,
      y: curY - 14,
      width: this.contentWidth,
      height: 16,
      color: COLORS.slateLight,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.6,
    })
    currentPage.drawText(sanitizeWinAnsiText('CRONOGRAMA & EXECUÇÃO TÉCNICA'), {
      x: this.margin + 6,
      y: curY - 10,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    curY -= 20

    const respStr = responsavelNome || order.expand?.responsavel?.name || 'Equipe Técnica RD'
    const prioridadeStr = order.prioridade || 'Média'
    const statusConclusaoStr = order.status_conclusao || order.status || 'Em Aberto'
    const prevConclusaoStr = order.data_conclusao_prevista
      ? formatDate(order.data_conclusao_prevista)
      : 'Não agendado'

    currentPage.drawText(
      sanitizeWinAnsiText(
        `Técnico: ${respStr}  |  Prioridade: ${prioridadeStr}  |  Previsão Conclusão: ${prevConclusaoStr}`,
      ),
      {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateDark,
      },
    )
    curY -= 11

    currentPage.drawText(sanitizeWinAnsiText(`Status de Conclusão: ${statusConclusaoStr}`), {
      x: this.margin,
      y: curY,
      size: 8,
      font: this.fontBold,
      color: COLORS.navyPrimary,
    })
    curY -= 14

    // =========================================================================
    // 4. DESCRIÇÃO DA DEMANDA & RELATÓRIO DA ATIVIDADE
    // =========================================================================
    if (order.descricao) {
      checkBreakPage(40)
      currentPage.drawText(sanitizeWinAnsiText('Descrição do Atendimento:'), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontBold,
        color: COLORS.navyPrimary,
      })
      curY -= 10

      const descLines = wrapTextByFont(order.descricao, this.contentWidth, this.fontRegular, 7.5)
      for (const line of descLines) {
        checkBreakPage(10)
        currentPage.drawText(sanitizeWinAnsiText(line), {
          x: this.margin,
          y: curY,
          size: 7.5,
          font: this.fontRegular,
          color: COLORS.slateDark,
        })
        curY -= 9.5
      }
      curY -= 4
    }

    if (order.relatorio_atividade) {
      checkBreakPage(40)
      currentPage.drawText(sanitizeWinAnsiText('Relatório das Atividades Executadas:'), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontBold,
        color: COLORS.navyPrimary,
      })
      curY -= 10

      const relLines = wrapTextByFont(
        order.relatorio_atividade,
        this.contentWidth,
        this.fontRegular,
        7.5,
      )
      for (const line of relLines) {
        checkBreakPage(10)
        currentPage.drawText(sanitizeWinAnsiText(line), {
          x: this.margin,
          y: curY,
          size: 7.5,
          font: this.fontRegular,
          color: COLORS.slateDark,
        })
        curY -= 9.5
      }
      curY -= 4
    }

    // =========================================================================
    // 5. ITENS / MATERIAIS / SERVIÇOS (COM OU SEM VALORES CONFORME TOGGLE)
    // =========================================================================
    const produtos = items.filter((i) => i.tipo === 'produto')
    const servicos = items.filter((i) => i.tipo !== 'produto')

    if (items.length > 0) {
      checkBreakPage(50)
      currentPage.drawRectangle({
        x: this.margin,
        y: curY - 14,
        width: this.contentWidth,
        height: 16,
        color: COLORS.navyDark,
      })
      currentPage.drawText(
        sanitizeWinAnsiText(
          showPrices
            ? 'ITENS, MATERIAIS E SERVIÇOS TÉCNICOS (DISCRIMINADOS COM VALORES)'
            : 'ITENS, MATERIAIS E SERVIÇOS TÉCNICOS (DISCRIMINAÇÃO QUANTITATIVA)',
        ),
        {
          x: this.margin + 6,
          y: curY - 10,
          size: 8,
          font: this.fontBold,
          color: COLORS.white,
        },
      )
      curY -= 20

      // Cabeçalho da tabela
      currentPage.drawRectangle({
        x: this.margin,
        y: curY - 12,
        width: this.contentWidth,
        height: 14,
        color: COLORS.slateLight,
        borderColor: COLORS.slateBorder,
        borderWidth: 0.5,
      })

      currentPage.drawText(sanitizeWinAnsiText('Item / Descrição'), {
        x: this.margin + 4,
        y: curY - 9,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.slateDark,
      })
      currentPage.drawText(sanitizeWinAnsiText('Tipo'), {
        x: this.margin + 260,
        y: curY - 9,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.slateDark,
      })
      currentPage.drawText(sanitizeWinAnsiText('Qtd.'), {
        x: this.margin + 320,
        y: curY - 9,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.slateDark,
      })

      if (showPrices) {
        currentPage.drawText(sanitizeWinAnsiText('Valor Unit.'), {
          x: this.margin + 380,
          y: curY - 9,
          size: 7.5,
          font: this.fontBold,
          color: COLORS.slateDark,
        })
        currentPage.drawText(sanitizeWinAnsiText('Subtotal'), {
          x: this.margin + 460,
          y: curY - 9,
          size: 7.5,
          font: this.fontBold,
          color: COLORS.slateDark,
        })
      }
      curY -= 16

      let totalMateriais = 0
      let totalServicos = 0

      for (const it of items) {
        checkBreakPage(14)
        const sub = it.subtotal || (it.preco || 0) * (it.quantidade || 1)
        if (it.tipo === 'produto') {
          totalMateriais += sub
        } else {
          totalServicos += sub
        }

        const itemName = it.nome || 'Item'
        const itemShort = itemName.length > 55 ? itemName.substring(0, 52) + '...' : itemName
        const tipoLabel = it.tipo === 'produto' ? 'Material' : 'Serviço'
        const qtdStr = `${it.quantidade || 1} ${it.unidade || (it.tipo === 'produto' ? 'UN' : 'SV')}`

        currentPage.drawText(sanitizeWinAnsiText(itemShort), {
          x: this.margin + 4,
          y: curY,
          size: 7,
          font: this.fontRegular,
          color: COLORS.slateDark,
        })
        currentPage.drawText(sanitizeWinAnsiText(tipoLabel), {
          x: this.margin + 260,
          y: curY,
          size: 7,
          font: this.fontRegular,
          color: COLORS.slateMuted,
        })
        currentPage.drawText(sanitizeWinAnsiText(qtdStr), {
          x: this.margin + 320,
          y: curY,
          size: 7,
          font: this.fontBold,
          color: COLORS.slateDark,
        })

        if (showPrices) {
          const unitStr = it.preco ? formatCurrency(it.preco) : '-'
          const subStr = sub ? formatCurrency(sub) : '-'

          currentPage.drawText(sanitizeWinAnsiText(unitStr), {
            x: this.margin + 380,
            y: curY,
            size: 7,
            font: this.fontRegular,
            color: COLORS.slateDark,
          })
          currentPage.drawText(sanitizeWinAnsiText(subStr), {
            x: this.margin + 460,
            y: curY,
            size: 7,
            font: this.fontBold,
            color: COLORS.navyPrimary,
          })
        }

        curY -= 11
      }

      curY -= 4

      // Se showPrices estiver ativo, mostra quadro de totais
      if (showPrices) {
        const totalGeral = order.valor_total ?? totalMateriais + totalServicos
        checkBreakPage(40)
        currentPage.drawRectangle({
          x: this.margin + 280,
          y: curY - 22,
          width: this.contentWidth - 280,
          height: 24,
          color: COLORS.navyDark,
        })
        currentPage.drawRectangle({
          x: this.margin + 280,
          y: curY - 22,
          width: 3.5,
          height: 24,
          color: COLORS.amber,
        })
        currentPage.drawText(sanitizeWinAnsiText('VALOR TOTAL DA OS:'), {
          x: this.margin + 290,
          y: curY - 14,
          size: 8,
          font: this.fontBold,
          color: COLORS.amberLight,
        })
        currentPage.drawText(sanitizeWinAnsiText(formatCurrency(totalGeral)), {
          x: this.margin + 420,
          y: curY - 14,
          size: 10,
          font: this.fontBold,
          color: COLORS.white,
        })
        curY -= 32
      }
    }

    // =========================================================================
    // 6. TERMO DE ACEITE & ASSINATURA
    // =========================================================================
    checkBreakPage(90)
    curY -= 10
    const termoStr =
      'Atesto a execução e entrega técnica dos serviços e materiais acima discriminados, em conformidade com as normas e padrões acordados.'
    currentPage.drawText(sanitizeWinAnsiText(termoStr), {
      x: this.margin,
      y: curY,
      size: 7.5,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })
    curY -= 30

    const colWidth = (this.contentWidth - 40) / 2
    const col1X = this.margin
    const col2X = this.margin + colWidth + 40

    // Linha Técnico
    currentPage.drawLine({
      start: { x: col1X, y: curY },
      end: { x: col1X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })
    currentPage.drawText(
      sanitizeWinAnsiText(
        responsavelNome || order.expand?.responsavel?.name || 'Técnico Responsável',
      ),
      {
        x: col1X + 4,
        y: curY - 10,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.navyDark,
      },
    )
    currentPage.drawText(sanitizeWinAnsiText(company?.nome || 'RD ENGENHARIA E SEGURANÇA LTDA'), {
      x: col1X + 4,
      y: curY - 19,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })

    // Linha Cliente
    currentPage.drawLine({
      start: { x: col2X, y: curY },
      end: { x: col2X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })
    currentPage.drawText(
      sanitizeWinAnsiText(
        order.assinatura_cliente_nome || client?.nome_razao || 'Aceite do Cliente',
      ),
      {
        x: col2X + 4,
        y: curY - 10,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.navyDark,
      },
    )
    currentPage.drawText(sanitizeWinAnsiText('Responsável / Solicitante'), {
      x: col2X + 4,
      y: curY - 19,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })

    // =========================================================================
    // RODAPÉ INSTITUCIONAL EM TODAS AS PÁGINAS
    // =========================================================================
    const totalPages = pages.length
    for (let i = 0; i < totalPages; i++) {
      const p = pages[i]
      const footerY = this.margin + 10

      p.drawLine({
        start: { x: this.margin, y: footerY + 12 },
        end: { x: this.margin + this.contentWidth, y: footerY + 12 },
        color: COLORS.slateBorder,
        thickness: 0.5,
      })

      const empRazao = company?.nome || 'RD ENGENHARIA E SEGURANÇA LTDA'
      const empCnpj = company?.cnpj ? formatCPFCNPJ(company.cnpj) : '34.324.237/0001-40'
      const empTel = company?.telefone || '11 2638-3215'
      const empEmail = company?.email_contato || 'rogerio.delfrate@rd-engseg.com'

      const rodapeText = `${empRazao} · CNPJ ${empCnpj} · Tel: ${empTel} · ${empEmail}`
      p.drawText(sanitizeWinAnsiText(rodapeText), {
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
 * Gera o Blob do PDF da Ordem de Serviço com opção de exibir ou omitir valores
 */
export async function generateServiceOrderPdfBlob(
  order: ServiceOrderModel,
  options?: {
    client?: CustomerModel | null
    items?: ServiceOrderDocItem[]
    showPrices?: boolean
  },
): Promise<Blob> {
  let client = options?.client ?? null
  let company: CompanySettingsModel | null = null

  try {
    const [custRes, compRes] = await Promise.all([
      !client && order.cliente
        ? pb
            .collection('customers')
            .getOne<CustomerModel>(order.cliente)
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
    if (custRes) client = custRes
    if (compRes && compRes.length > 0) company = compRes[0]
  } catch (err) {
    console.warn('[serviceOrderPdfExport] Aviso ao buscar complementos:', err)
  }

  // Buscar itens se não vierem nas options
  let items = options?.items
  if (!items) {
    try {
      const itemsRes = await pb.collection('service_order_items').getFullList({
        filter: `os = "${order.id}"`,
        expand: 'produto',
      })
      items = itemsRes.map((i: any) => ({
        id: i.id,
        produtoId: i.produto || '',
        tipo: i.tipo_item || 'produto',
        nome: i.nome_item || '',
        quantidade: i.quantidade || 1,
        unidade: i.expand?.produto?.unidade_medida || (i.tipo_item === 'produto' ? 'UN' : 'SV'),
        preco: i.preco_unitario || 0,
        subtotal: i.subtotal || 0,
      }))
    } catch {
      items = []
    }
  }

  const builder = new ServiceOrderPdfBuilder()
  const bytes = await builder.build({
    order,
    client,
    items,
    company,
    responsavelNome: order.expand?.responsavel?.name || undefined,
    showPrices: options?.showPrices ?? false,
  })

  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
}

/**
 * Dispara o download direto do PDF da Ordem de Serviço
 */
export async function downloadServiceOrderPdf(
  order: ServiceOrderModel,
  options?: {
    client?: CustomerModel | null
    items?: ServiceOrderDocItem[]
    showPrices?: boolean
  },
): Promise<void> {
  const blob = await generateServiceOrderPdfBlob(order, options)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const safeNum = (order.numero || 'OS').replace(/[^a-zA-Z0-9_-]/g, '_')
  const tagValores = options?.showPrices ? '_ComValores' : '_SemValores'
  a.download = `OS_RD_${safeNum}${tagValores}.pdf`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
