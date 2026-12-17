import pb from '@/lib/pocketbase/client'
import { formatCEP } from '@/lib/formatters'
import { loadCompanyLogoForPdf, type LoadedPdfImage } from '@/services/proposalPdfExport'
import {
  CustomerModel,
  ProposalModel,
  QuoteItemModel,
  CompanySettingsModel,
  ClientAddressModel,
} from '@/types/erp'

/**
 * Gerador de PDF "LISTA DE MATERIAIS" da proposta.
 * Regra do usuário: este gerador é um módulo NOVO e independente — NÃO altera
 * em nada o gerador de PDF oficial da proposta (proposalPdfExport.ts, formato
 * histórico aprovado). Contém SOMENTE os itens (produtos e serviços) com suas
 * quantidades: nenhuma coluna ou bloco de preço, valores, condições comerciais,
 * garantia ou observações. No topo: cliente, unidade, endereço e descrição.
 */

function sanitizePdfText(str: string): string {
  if (!str) return ''
  return str
    .replace(/[\\()]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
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
  amber: { r: 245, g: 158, b: 11 }, // #f59e0b
  amberLight: { r: 251, g: 191, b: 36 }, // #fbbf24
  slateDark: { r: 15, g: 23, b: 42 },
  slateMuted: { r: 100, g: 116, b: 139 },
  slateLight: { r: 241, g: 245, b: 249 },
  slateBorder: { r: 203, g: 213, b: 225 },
  slateHeaderBg: { r: 226, g: 232, b: 240 },
  white: { r: 255, g: 255, b: 255 },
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
    if (current) result.push(current)
  }

  return result
}

class MaterialsPdfPageBuffer {
  public operations: string[] = []
  public width = 595.28
  public height = 841.89

  addOp(op: string) {
    this.operations.push(op)
  }

  addImage(x: number, y: number, w: number, h: number, imageRef = '/Im1') {
    this.addOp('q')
    this.addOp(`${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm`)
    this.addOp(`${imageRef} Do`)
    this.addOp('Q')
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
    this.addOp('BT')
    this.addOp(`${font} ${size} Tf`)
    this.addOp(fill)
    this.addOp(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`)
    this.addOp(`(${sanitized}) Tj`)
    this.addOp('ET')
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
    this.addOp(`${lineWidth.toFixed(2)} w`)
    if (fillColor) this.addOp(colorRgb(fillColor.r, fillColor.g, fillColor.b).fill)
    if (strokeColor) this.addOp(colorRgb(strokeColor.r, strokeColor.g, strokeColor.b).stroke)
    const op = fillColor && strokeColor ? 'B' : fillColor ? 'f' : 'S'
    this.addOp(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`)
  }
}

class ProposalMaterialsPdfBuilder {
  private pages: MaterialsPdfPageBuffer[] = []
  private objects: Array<string | { header: string; stream: Uint8Array }> = []

  private margin = 36
  private pageWidth = 595.28
  private pageHeight = 841.89
  private contentWidth = 595.28 - 36 * 2
  private footerHeight = 26

  private addObject(content: string | { header: string; stream: Uint8Array }): number {
    this.objects.push(content)
    return this.objects.length
  }

  private createNewPage(): MaterialsPdfPageBuffer {
    const page = new MaterialsPdfPageBuffer()
    this.pages.push(page)
    return page
  }

  public build(data: {
    numero: string
    clienteNome: string
    unidadeNome: string
    endereco: string
    descricao: string
    itens: QuoteItemModel[]
    logoImage?: LoadedPdfImage | null
  }): Uint8Array {
    let currentPage = this.createNewPage()
    let curY = this.pageHeight - this.margin

    // Cabeçalho: faixa azul-marinho com título LISTA DE MATERIAIS
    const headerHeight = 58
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

    const logoX = this.margin + 10
    const logoY = headerBottom + 10
    const logoBoxSize = 38
    currentPage.addRect(
      logoX,
      logoY,
      logoBoxSize,
      logoBoxSize,
      PALETTE.white,
      PALETTE.slateBorder,
      0.8,
    )

    if (data.logoImage && data.logoImage.width > 0 && data.logoImage.height > 0) {
      const maxInner = logoBoxSize - 4
      const aspect = data.logoImage.width / data.logoImage.height
      let drawW = maxInner
      let drawH = maxInner
      if (aspect >= 1) drawH = maxInner / aspect
      else drawW = maxInner * aspect
      const drawX = logoX + 2 + (maxInner - drawW) / 2
      const drawY = logoY + 2 + (maxInner - drawH) / 2
      currentPage.addImage(drawX, drawY, drawW, drawH, '/Im1')
    } else {
      currentPage.addRect(
        logoX + 2,
        logoY + 2,
        logoBoxSize - 4,
        logoBoxSize - 4,
        PALETTE.navyPrimary,
        PALETTE.navyPrimary,
      )
      currentPage.addText(logoX + 7, logoY + 11, 'RD', 16, '/F2', PALETTE.white)
      currentPage.addRect(logoX + 2, logoY + 2, logoBoxSize - 4, 3, PALETTE.amber, PALETTE.amber)
    }

    const textLeftX = logoX + logoBoxSize + 12
    currentPage.addText(
      textLeftX,
      headerBottom + 33,
      'RD ENGENHARIA & SEGURANCA',
      9.5,
      '/F2',
      PALETTE.amberLight,
    )
    currentPage.addText(
      textLeftX,
      headerBottom + 16,
      'LISTA DE MATERIAIS',
      15,
      '/F2',
      PALETTE.white,
    )

    // Badge com o número da proposta
    const badgeW = 148
    const badgeH = 40
    const badgeX = this.margin + this.contentWidth - badgeW - 8
    const badgeY = headerBottom + 9
    currentPage.addRect(badgeX, badgeY, badgeW, badgeH, PALETTE.navyPrimary, PALETTE.amber, 1)
    currentPage.addText(badgeX + 8, badgeY + 24, 'PROPOSTA N.', 7.5, '/F2', PALETTE.amberLight)
    currentPage.addText(badgeX + 8, badgeY + 9, data.numero, 11, '/F2', PALETTE.white)

    curY = headerBottom - 8

    // Bloco topo: cliente, unidade, endereço e descrição do projeto
    const infoLines: Array<{ label: string; text: string; wrap: number }> = []
    if (data.clienteNome) infoLines.push({ label: 'Cliente', text: data.clienteNome, wrap: 95 })
    if (data.unidadeNome) infoLines.push({ label: 'Unidade', text: data.unidadeNome, wrap: 95 })
    if (data.endereco) infoLines.push({ label: 'Endereco', text: data.endereco, wrap: 95 })
    if (data.descricao && data.descricao.trim())
      infoLines.push({ label: 'Projeto', text: data.descricao.trim(), wrap: 100 })

    const infoLinesFlat: string[] = []
    for (const info of infoLines) {
      const wrapped = wrapText(`${info.label}: ${info.text}`, info.wrap)
      if (wrapped.length > 0) {
        infoLinesFlat.push(wrapped[0])
        for (let i = 1; i < wrapped.length; i++) infoLinesFlat.push(wrapped[i])
      }
    }

    const infoBoxH = 16 + infoLinesFlat.length * 11 + 6
    currentPage.addRect(
      this.margin,
      curY - infoBoxH,
      this.contentWidth,
      infoBoxH,
      PALETTE.slateLight,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addRect(
      this.margin,
      curY - infoBoxH,
      3,
      infoBoxH,
      PALETTE.navyPrimary,
      PALETTE.navyPrimary,
    )
    currentPage.addText(
      this.margin + 8,
      curY - 12,
      'DADOS DO PROJETO',
      8,
      '/F2',
      PALETTE.navyPrimary,
    )

    let infoY = curY - 24
    for (const line of infoLinesFlat) {
      currentPage.addText(this.margin + 8, infoY, line, 8, '/F1', PALETTE.slateDark)
      infoY -= 11
    }
    curY = curY - infoBoxH - 10

    // Agrupamento por Ambiente/Fase — MESMA organização do PDF aprovado:
    // serviços primeiro, produtos depois, dentro de cada fase.
    const itemsToPrint = data.itens && data.itens.length > 0 ? data.itens : []
    const ambMap = new Map<string, QuoteItemModel[]>()
    const ambOrder: string[] = []
    itemsToPrint.forEach((it) => {
      const ambNome = (it.ambiente && it.ambiente.trim()) || 'Geral'
      if (!ambMap.has(ambNome)) {
        ambMap.set(ambNome, [])
        ambOrder.push(ambNome)
      }
      ambMap.get(ambNome)!.push(it)
    })

    const ambientes = ambOrder.map((nome) => {
      const itList = (ambMap.get(nome) || []).slice()
      const tipoRank = (it: QuoteItemModel) => (it.tipo_item === 'servico' ? 0 : 1)
      itList.sort((a, b) => tipoRank(a) - tipoRank(b))
      return { nome, itens: itList }
    })

    const colItemW = 400
    const colQtdW = 45
    const colItemX = this.margin + 8
    const colQtdX = this.margin + colItemW + 30

    const tableHeaderHeight = 15
    const itemRowHeight = 14
    const sectionHeaderHeight = 18

    const drawTableColumnsHeader = (page: MaterialsPdfPageBuffer, y: number) => {
      page.addRect(
        this.margin,
        y - tableHeaderHeight,
        this.contentWidth,
        tableHeaderHeight,
        PALETTE.slateHeaderBg,
        PALETTE.slateBorder,
        0.4,
      )
      page.addText(
        colItemX,
        y - 10.5,
        'DESCRICAO DO ITEM / SERVICO',
        7.2,
        '/F2',
        PALETTE.navyPrimary,
      )
      page.addText(colQtdX, y - 10.5, 'QTD', 7.2, '/F2', PALETTE.navyPrimary)
    }

    const startNextPage = (): MaterialsPdfPageBuffer => {
      const newPage = this.createNewPage()
      const nextY = this.pageHeight - this.margin
      const miniH = 24
      newPage.addRect(
        this.margin,
        nextY - miniH,
        this.contentWidth,
        miniH,
        PALETTE.navyDark,
        PALETTE.navyDark,
      )
      newPage.addRect(
        this.margin,
        nextY - 2.5,
        this.contentWidth,
        2.5,
        PALETTE.amber,
        PALETTE.amber,
      )
      newPage.addText(
        this.margin + 8,
        nextY - 16,
        'RD ENGENHARIA & SEGURANCA — LISTA DE MATERIAIS',
        8,
        '/F2',
        PALETTE.white,
      )
      newPage.addTextRight(
        this.margin + this.contentWidth - 8,
        nextY - 16,
        `Proposta ${data.numero} · ${data.clienteNome}`,
        7.5,
        '/F1',
        PALETTE.amberLight,
      )
      curY = nextY - miniH - 6
      return newPage
    }

    if (ambientes.length === 0) {
      drawTableColumnsHeader(currentPage, curY)
      curY -= tableHeaderHeight
      currentPage.addRect(
        this.margin,
        curY - itemRowHeight,
        this.contentWidth,
        itemRowHeight,
        PALETTE.white,
        PALETTE.slateBorder,
        0.4,
      )
      currentPage.addText(
        colItemX,
        curY - 10,
        'Nenhum item cadastrado nesta proposta.',
        7.5,
        '/F1',
        PALETTE.slateMuted,
      )
      curY -= itemRowHeight
    } else {
      for (let ambIdx = 0; ambIdx < ambientes.length; ambIdx++) {
        const amb = ambientes[ambIdx]
        const hasMultiple = ambientes.length > 1
        const isFase =
          amb.nome.toLowerCase().includes('fase') ||
          amb.nome.toLowerCase().includes('etapa') ||
          hasMultiple
        const secaoRotulo = isFase
          ? `FASE / AMBIENTE ${hasMultiple ? ambIdx + 1 : ''}: ${amb.nome.toUpperCase()}`
          : `AMBIENTE: ${amb.nome.toUpperCase()}`

        const neededForSectionStart = sectionHeaderHeight + tableHeaderHeight + itemRowHeight + 10
        if (curY - this.margin - this.footerHeight < neededForSectionStart) {
          currentPage = startNextPage()
        }

        currentPage.addRect(
          this.margin,
          curY - sectionHeaderHeight,
          this.contentWidth,
          sectionHeaderHeight,
          PALETTE.navyDark,
          PALETTE.navyDark,
        )
        currentPage.addRect(
          this.margin,
          curY - sectionHeaderHeight,
          this.contentWidth,
          1.8,
          PALETTE.amber,
          PALETTE.amber,
        )
        currentPage.addText(this.margin + 8, curY - 12.5, secaoRotulo, 8, '/F2', PALETTE.white)
        currentPage.addTextRight(
          this.margin + this.contentWidth - 8,
          curY - 12.5,
          `${amb.itens.length} ${amb.itens.length === 1 ? 'item' : 'itens'}`,
          7.5,
          '/F2',
          PALETTE.amberLight,
        )
        curY -= sectionHeaderHeight

        drawTableColumnsHeader(currentPage, curY)
        curY -= tableHeaderHeight

        for (let idx = 0; idx < amb.itens.length; idx++) {
          const it = amb.itens[idx]
          const itemName = it.nome_item || 'Item'
          const nameLines = wrapText(itemName, 82)
          const rowH = itemRowHeight + (nameLines.length - 1) * 8.5

          const spaceRemaining = curY - this.margin - this.footerHeight
          if (spaceRemaining < rowH + 5) {
            currentPage = startNextPage()
          }

          const bg = idx % 2 === 0 ? PALETTE.white : PALETTE.slateLight
          currentPage.addRect(
            this.margin,
            curY - rowH,
            this.contentWidth,
            rowH,
            bg,
            PALETTE.slateBorder,
            0.3,
          )

          nameLines.forEach((nameLine, lineIdx) => {
            currentPage.addText(
              colItemX,
              curY - 10 - lineIdx * 8.5,
              nameLine,
              7.2,
              '/F1',
              PALETTE.slateDark,
            )
          })
          currentPage.addText(
            colQtdX,
            curY - 10,
            `${it.quantidade || 1}`,
            7.2,
            '/F1',
            PALETTE.slateDark,
          )

          curY -= rowH
        }
        curY -= 8
      }
    }

    // Rodapé em todas as páginas
    const totalPages = this.pages.length
    this.pages.forEach((p, pageIdx) => {
      const pageNum = pageIdx + 1
      const fY = this.margin
      p.addRect(this.margin, fY, this.contentWidth, 18, PALETTE.navyDark, PALETTE.navyDark)
      p.addRect(this.margin, fY + 16.5, this.contentWidth, 1.5, PALETTE.amber, PALETTE.amber)
      p.addText(
        this.margin + 8,
        fY + 6,
        `RD ENGENHARIA & SEGURANCA — Lista de Materiais · Proposta ${data.numero}`,
        7,
        '/F2',
        PALETTE.white,
      )
      p.addTextRight(
        this.margin + this.contentWidth - 8,
        fY + 6,
        `Pagina ${pageNum} de ${totalPages}`,
        7.5,
        '/F2',
        PALETTE.amberLight,
      )
    })

    // Serialização física do PDF (ISO 32000-1 / PDF 1.4)
    const f1Obj = this.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    const f2Obj = this.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')

    let logoImageObjId: number | null = null
    if (data.logoImage) {
      const img = data.logoImage
      const header = [
        '<<',
        '/Type /XObject',
        '/Subtype /Image',
        `/Width ${img.width}`,
        `/Height ${img.height}`,
        '/ColorSpace /DeviceRGB',
        '/BitsPerComponent 8',
        '/Filter /DCTDecode',
        `/Length ${img.jpegBytes.length}`,
        '>>',
      ].join(' ')
      logoImageObjId = this.addObject({ header, stream: img.jpegBytes })
    }

    const xObjectDict = logoImageObjId ? `/XObject << /Im1 ${logoImageObjId} 0 R >>` : ''
    const resourcesObj = this.addObject(
      `<< /Font << /F1 ${f1Obj} 0 R /F2 ${f2Obj} 0 R >> ${xObjectDict} >>`.trim(),
    )

    const pageObjNums: number[] = []
    const pagesCatalogExpectedId = this.objects.length + totalPages * 2 + 1

    for (const p of this.pages) {
      const contentStream = p.operations.join('\n')
      const contentsObj = this.addObject(
        `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`,
      )
      const pageObj = this.addObject(
        `<< /Type /Page /Parent ${pagesCatalogExpectedId} 0 R /MediaBox [0 0 ${p.width} ${p.height}] /Contents ${contentsObj} 0 R /Resources ${resourcesObj} 0 R >>`,
      )
      pageObjNums.push(pageObj)
    }

    const pagesCatalogObj = this.addObject(
      `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`,
    )
    const rootCatalogObj = this.addObject(`<< /Type /Catalog /Pages ${pagesCatalogObj} 0 R >>`)

    const encoder = new TextEncoder()
    const chunks: Uint8Array[] = []
    let totalLength = 0

    const pushString = (str: string) => {
      const encoded = encoder.encode(str)
      chunks.push(encoded)
      totalLength += encoded.length
    }
    const pushBytes = (bytes: Uint8Array) => {
      chunks.push(bytes)
      totalLength += bytes.length
    }

    pushString('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')

    const offsets: number[] = [0]
    for (let i = 0; i < this.objects.length; i++) {
      offsets.push(totalLength)
      const obj = this.objects[i]
      const objNum = i + 1
      if (typeof obj === 'string') {
        pushString(`${objNum} 0 obj\n${obj}\nendobj\n`)
      } else {
        pushString(`${objNum} 0 obj\n${obj.header}\nstream\n`)
        pushBytes(obj.stream)
        pushString('\nendstream\nendobj\n')
      }
    }

    const startXref = totalLength
    pushString(`xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`)
    for (let i = 1; i <= this.objects.length; i++) {
      pushString(`${offsets[i].toString().padStart(10, '0')} 00000 n \n`)
    }
    pushString(
      `trailer\n<< /Size ${this.objects.length + 1} /Root ${rootCatalogObj} 0 R >>\nstartxref\n${startXref}\n%%EOF`,
    )

    const result = new Uint8Array(totalLength)
    let curOffset = 0
    for (const chunk of chunks) {
      result.set(chunk, curOffset)
      curOffset += chunk.length
    }
    return result
  }
}

function formatExecutionAddress(exec: ClientAddressModel | null): string {
  if (!exec) return ''
  const rua = exec.logradouro || ''
  const num = exec.numero || 's/n'
  const compl = exec.complemento ? ` (${exec.complemento})` : ''
  const bairro = exec.bairro ? ` - ${exec.bairro}` : ''
  const cidadeUf = exec.cidade ? `, ${exec.cidade}${exec.uf ? `/${exec.uf}` : ''}` : ''
  const cep = exec.cep ? ` - CEP: ${formatCEP(exec.cep)}` : ''
  const formatted = `${rua}, ${num}${compl}${bairro}${cidadeUf}${cep}`.trim()
  return formatted && formatted !== ', s/n' ? formatted : ''
}

/**
 * Função pública: gera o Blob do PDF "Lista de Materiais" (somente itens +
 * quantidades, sem preços). Caminho novo e independente do PDF oficial.
 */
export async function generateProposalMaterialsPdfBlob(
  proposalId: string,
  clientOverride?: CustomerModel | null,
): Promise<Blob> {
  const proposal = await pb.collection('proposals').getOne<ProposalModel>(proposalId, {
    expand: 'cliente,orcamento_origem,endereco_execucao',
  })

  let client: CustomerModel | null = clientOverride || proposal.expand?.cliente || null
  if (!client && proposal.cliente) {
    try {
      client = await pb.collection('customers').getOne<CustomerModel>(proposal.cliente)
    } catch {
      /* ignore */
    }
  }

  let executionAddress: ClientAddressModel | null =
    (proposal.expand as any)?.endereco_execucao || null
  if (!executionAddress && proposal.endereco_execucao) {
    try {
      executionAddress = await pb
        .collection('client_addresses')
        .getOne<ClientAddressModel>(proposal.endereco_execucao)
    } catch {
      /* ignore */
    }
  }
  if (!executionAddress && proposal.orcamento_origem) {
    try {
      const orcOrigem = (proposal.expand as any)?.orcamento_origem
      if (orcOrigem?.expand?.endereco_execucao) {
        executionAddress = orcOrigem.expand.endereco_execucao
      } else if (orcOrigem?.endereco_execucao) {
        executionAddress = await pb
          .collection('client_addresses')
          .getOne<ClientAddressModel>(orcOrigem.endereco_execucao)
      }
    } catch {
      /* ignore */
    }
  }

  // Itens da proposta (mesma fonte do PDF oficial: quote_items do orçamento de origem)
  const quoteId = proposal.orcamento_origem || ''
  let items: QuoteItemModel[] = []
  if (quoteId) {
    try {
      items = await pb.collection('quote_items').getFullList<QuoteItemModel>({
        filter: `orcamento = "${quoteId}"`,
        sort: 'created',
      })
    } catch {
      /* ignore */
    }
  }

  let company: CompanySettingsModel | null = null
  try {
    const compRes = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
      filter: 'singleton_key = "only"',
      $autoCancel: false,
    })
    if (compRes.length > 0) company = compRes[0]
  } catch {
    /* ignore */
  }

  let logoImage: LoadedPdfImage | null = null
  try {
    logoImage = await loadCompanyLogoForPdf(company?.logo_url)
  } catch (err) {
    console.warn('[proposalMaterialsPdfExport] Erro ao obter logo da empresa:', err)
  }

  // Descrição do projeto: MESMA cadeia do PDF oficial/prévia — primeiro o campo
  // da própria proposta (proposal.descricao); propostas mais antigas podem ter
  // a descrição gravada apenas no orçamento de origem (quotes.ambiente, onde o
  // formulário espelha o mesmo texto), então cai para lá quando vier vazio.
  const orcOrigemExpand = (proposal.expand as any)?.orcamento_origem
  const descricaoProjeto =
    (proposal.descricao || '').trim() ||
    (typeof orcOrigemExpand?.ambiente === 'string' ? orcOrigemExpand.ambiente.trim() : '')

  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const unidadeNome = executionAddress?.nome_unidade || ''
  const endereco = formatExecutionAddress(executionAddress)

  const pdfDoc = new ProposalMaterialsPdfBuilder()
  const bytes = pdfDoc.build({
    numero: proposal.numero || '',
    clienteNome: clientName,
    unidadeNome,
    endereco,
    descricao: descricaoProjeto,
    itens: items,
    logoImage,
  })

  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer

  return new Blob([arrayBuffer], { type: 'application/pdf' })
}
