import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate, formatPhone, formatCPFCNPJ } from '@/lib/formatters'
import { calculateProposalTotals } from '@/lib/proposalDiscounts'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import {
  CustomerModel,
  ProposalModel,
  QuoteItemModel,
  CompanySettingsModel,
  ClientAddressModel,
} from '@/types/erp'
import { resolveCompanyLogoUrl } from '@/lib/companyLogo'
import { formatCEP } from '@/lib/formatters'

/**
 * Escapa strings para texto PDF seguro (ASCII / Latin-1 padrão WinAnsi / PDFDocEncoding).
 * Converte acentos comuns em caracteres limpos e remove caracteres de controle.
 */
function sanitizePdfText(str: string): string {
  if (!str) return ''
  return str
    .replace(/[\\()]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
}

/**
 * Formata um componente de cor 0..255 para 0.000..1.000 em PDF.
 */
function colorRgb(r: number, g: number, b: number): { fill: string; stroke: string } {
  const rf = (r / 255).toFixed(3)
  const gf = (g / 255).toFixed(3)
  const bf = (b / 255).toFixed(3)
  return {
    fill: `${rf} ${gf} ${bf} rg`,
    stroke: `${rf} ${gf} ${bf} RG`,
  }
}

// Paleta corporativa RD oficial (conforme página pública da proposta)
const PALETTE = {
  navyDark: { r: 15, g: 23, b: 42 }, // #0f172a (blue-950 / slate-900)
  navyPrimary: { r: 30, g: 58, b: 138 }, // #1e3a8a (blue-900)
  navyMid: { r: 29, g: 78, b: 216 }, // #1d4ed8 (blue-700)
  amber: { r: 245, g: 158, b: 11 }, // #f59e0b (amber-500)
  amberLight: { r: 251, g: 191, b: 36 }, // #fbbf24 (amber-400)
  amberDark: { r: 217, g: 119, b: 6 }, // #d97706 (amber-600)
  slateDark: { r: 15, g: 23, b: 42 }, // #0f172a texto escuro
  slateMuted: { r: 100, g: 116, b: 139 }, // #64748b texto secundário
  slateLight: { r: 241, g: 245, b: 249 }, // #f1f5f9 fundos de linha zebra
  slateBorder: { r: 203, g: 213, b: 225 }, // #cbd5e1 bordas
  slateHeaderBg: { r: 226, g: 232, b: 240 }, // #e2e8f0
  white: { r: 255, g: 255, b: 255 },
  emeraldDark: { r: 6, g: 95, b: 70 }, // #065f46
  emeraldBg: { r: 209, g: 250, b: 229 }, // #d1fae5
  roseDark: { r: 190, g: 18, b: 60 }, // #be123c (rose-700)
  roseBg: { r: 255, g: 241, b: 242 }, // #fff1f2
}

/**
 * Quebra um texto em linhas respeitando uma largura máxima estimada (em caracteres).
 */
function wrapText(text: string, maxCharsPerLine: number): string[] {
  if (!text) return []
  const clean = sanitizePdfText(text).trim()
  if (!clean) return []

  const paragraphs = clean.split(/\r?\n/)
  const result: string[] = []

  for (const para of paragraphs) {
    if (!para.trim()) {
      continue
    }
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

export interface LoadedPdfImage {
  jpegBytes: Uint8Array
  width: number
  height: number
}

/**
 * Carrega a logo da empresa como imagem JPEG compatível com /DCTDecode do PDF.
 * Usa um canvas offscreen e crossOrigin='anonymous'. Converte transparência PNG para fundo branco.
 * Se falhar (rede, CORS, formato inválido), retorna null de forma segura.
 */
export async function loadCompanyLogoForPdf(
  rawLogoUrl?: string | null,
): Promise<LoadedPdfImage | null> {
  const url = resolveCompanyLogoUrl(rawLogoUrl)
  if (!url) return null

  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = (e) => reject(e)
      img.src = url
    })

    if (!img.naturalWidth || !img.naturalHeight) {
      return null
    }

    // Desenha em canvas offscreen com fundo branco para JPEG limpo sem artefatos de transparência
    const canvas = document.createElement('canvas')
    // Limita dimensões máximas razoáveis para não explodir o tamanho do PDF
    const maxPx = 400
    let w = img.naturalWidth
    let h = img.naturalHeight
    if (w > maxPx || h > maxPx) {
      const scale = Math.min(maxPx / w, maxPx / h)
      w = Math.max(1, Math.round(w * scale))
      h = Math.max(1, Math.round(h * scale))
    }

    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    // Fundo branco sólido
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88)
    const base64Marker = ';base64,'
    const base64Index = dataUrl.indexOf(base64Marker)
    if (base64Index === -1) return null

    const base64Str = dataUrl.slice(base64Index + base64Marker.length)
    const binaryStr = atob(base64Str)
    const bytes = new Uint8Array(binaryStr.length)
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i)
    }

    return {
      jpegBytes: bytes,
      width: w,
      height: h,
    }
  } catch (err) {
    console.warn('[proposalPdfExport] Falha ao carregar logo para PDF:', err)
    return null
  }
}

/**
 * Representa uma página do PDF com suas operações vetoriais independentes.
 */
class PdfPageBuffer {
  public operations: string[] = []
  public width = 595.28 // A4 width pt
  public height = 841.89 // A4 height pt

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

/**
 * Construtor completo do documento PDF da Proposta Comercial RD.
 * Suporta múltiplas páginas contínuas com paginação automática, cores corporativas,
 * sem corte de itens e dados da empresa consolidados no rodapé.
 */
class ProposalPdfDocumentBuilder {
  private pages: PdfPageBuffer[] = []
  private objects: Array<string | { header: string; stream: Uint8Array }> = []

  private margin = 36 // 0.5 in = 36 pt
  private pageWidth = 595.28
  private pageHeight = 841.89
  private contentWidth = 595.28 - 36 * 2 // 523.28 pt

  // Limite inferior para impressão do conteúdo (reserva de espaço para o rodapé)
  private footerHeightNormal = 40 // rodapé simples de páginas intermediárias
  private footerHeightLast = 75 // rodapé completo na última página (dados corporativos e CREA)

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
    numero: string
    versao: string
    clienteNome: string
    clienteDoc: string
    clienteFone: string
    clienteEmail: string
    clienteEndereco: string
    enderecoExecucao?: ClientAddressModel | null
    dataEmissao: string
    validade: string
    vendedorNome: string
    status: string
    descricao: string
    valorTotal: number
    frete?: number
    itens: QuoteItemModel[]
    meiosPagamento: string[]
    formaPagamentoTipo: string
    formaPagamentoDetalhe: string
    prazoExecucao: string
    observacoes: string
    garantia: string
    publicUrl: string
    ocultarValoresServicos?: boolean
    subtotalServicos?: number
    subtotalMateriais?: number
    descontoServicosCalculado?: number
    descontoMateriaisCalculado?: number
    descontoServicosValor?: number
    descontoServicosTipo?: 'percentual' | 'valor'
    descontoMateriaisValor?: number
    descontoMateriaisTipo?: 'percentual' | 'valor'
    logoImage?: LoadedPdfImage | null
    empresa?: {
      nome?: string
      cnpj?: string
      ie?: string
      endereco?: string
      telefone?: string
      email?: string
      responsavel_tecnico?: string
      crea_responsavel?: string
    }
  }): Uint8Array {
    let currentPage = this.createNewPage()
    let curY = this.pageHeight - this.margin

    // =========================================================================
    // PÁGINA 1: CABEÇALHO COMPLETO COM IDENTIDADE VISUAL AZUL MARINHO + ÂMBAR
    // =========================================================================
    const headerHeight = 58
    const headerTop = curY
    const headerBottom = headerTop - headerHeight

    // 1. Bloco de fundo cabeçalho (Azul Marinho #0f172a / #1e3a8a)
    currentPage.addRect(
      this.margin,
      headerBottom,
      this.contentWidth,
      headerHeight,
      PALETTE.navyDark,
      PALETTE.navyDark,
    )

    // 2. Friso superior âmbar/dourado (#f59e0b) em destaque oficial da identidade
    currentPage.addRect(
      this.margin,
      headerTop - 3.5,
      this.contentWidth,
      3.5,
      PALETTE.amber,
      PALETTE.amber,
    )

    // 3. Logo da empresa no canto ESQUERDO: Renderizar imagem real proporcional (máx 38x38 pt) ou fallback vetorial seguro
    const logoX = this.margin + 10
    const logoY = headerBottom + 10
    const logoBoxSize = 38

    // Sempre desenha a moldura branca refinada com borda suave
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
      // Ajuste proporcional dentro do box máximo 38x38 pt com padding de 2 pt (área útil 34x34)
      const maxInner = logoBoxSize - 4
      const aspect = data.logoImage.width / data.logoImage.height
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
      // Fallback seguro: selo vetorial corporativo oficial 'RD'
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

    // 4. Título PROPOSTA COMERCIAL e Subtítulo RD ENGENHARIA & SEGURANÇA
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
      'PROPOSTA COMERCIAL',
      15,
      '/F2',
      PALETTE.white,
    )

    // 5. Badge com Número da Proposta no canto direito do cabeçalho
    const badgeW = 148
    const badgeH = 40
    const badgeX = this.margin + this.contentWidth - badgeW - 8
    const badgeY = headerBottom + 9
    currentPage.addRect(badgeX, badgeY, badgeW, badgeH, PALETTE.navyPrimary, PALETTE.amber, 1)
    currentPage.addText(badgeX + 8, badgeY + 24, 'PROPOSTA N.', 7.5, '/F2', PALETTE.amberLight)
    const versaoSuffix = data.versao && data.versao !== '1.0' ? ` (v${data.versao})` : ''
    currentPage.addText(
      badgeX + 8,
      badgeY + 9,
      `${data.numero}${versaoSuffix}`,
      11,
      '/F2',
      PALETTE.white,
    )

    curY = headerBottom - 6

    // =========================================================================
    // BARRA DE INFORMAÇÕES DE EMISSÃO, VALIDADE E VENDEDOR
    // =========================================================================
    const metaH = 18
    currentPage.addRect(
      this.margin,
      curY - metaH,
      this.contentWidth,
      metaH,
      PALETTE.slateHeaderBg,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addText(
      this.margin + 8,
      curY - 12.5,
      `Emissao: ${data.dataEmissao}`,
      8,
      '/F1',
      PALETTE.slateDark,
    )
    if (data.validade) {
      currentPage.addText(
        this.margin + 150,
        curY - 12.5,
        `Validade: ${data.validade}`,
        8,
        '/F1',
        PALETTE.slateDark,
      )
    }
    currentPage.addText(
      this.margin + 280,
      curY - 12.5,
      `Consultor: ${data.vendedorNome || 'Comercial RD'}`,
      8,
      '/F1',
      PALETTE.slateDark,
    )

    // Status no cantinho da barra de meta
    const statusText = `Status: ${data.status || 'Rascunho'}`
    currentPage.addTextRight(
      this.margin + this.contentWidth - 8,
      curY - 12.5,
      statusText,
      8,
      '/F2',
      data.status === 'Aceita' ? PALETTE.emeraldDark : PALETTE.amberDark,
    )

    curY = curY - metaH - 8

    // =========================================================================
    // DADOS DO CLIENTE E LOCAL DE EXECUÇÃO
    // =========================================================================
    // Altura DINÂMICA: calcula as linhas reais de contato/endereço antes de
    // desenhar a caixa, para que texto longo nunca seja cortado.
    const foneStrEarly = data.clienteFone ? `Telefone: ${data.clienteFone}` : ''
    const emailStrEarly = data.clienteEmail ? `Email: ${data.clienteEmail}` : ''
    const contatoInfoEarly = [foneStrEarly, emailStrEarly].filter(Boolean).join('  |  ')
    const clientEndLinesEarly = data.clienteEndereco
      ? wrapText(`Endereco: ${data.clienteEndereco}`, 95)
      : []
    const clientBoxH =
      38 + (contatoInfoEarly ? 11 : 0) + Math.max(0, clientEndLinesEarly.length - 1) * 10
    currentPage.addRect(
      this.margin,
      curY - clientBoxH,
      this.contentWidth,
      clientBoxH,
      PALETTE.slateLight,
      PALETTE.slateBorder,
      0.5,
    )
    // Tarja lateral azul marinho identificadora
    currentPage.addRect(
      this.margin,
      curY - clientBoxH,
      3,
      clientBoxH,
      PALETTE.navyPrimary,
      PALETTE.navyPrimary,
    )

    currentPage.addText(
      this.margin + 8,
      curY - 12,
      'DADOS DO CLIENTE',
      8,
      '/F2',
      PALETTE.navyPrimary,
    )

    // Linha 1: Nome e Documento
    currentPage.addText(
      this.margin + 8,
      curY - 24,
      `Cliente: ${data.clienteNome}`,
      8.5,
      '/F2',
      PALETTE.slateDark,
    )
    if (data.clienteDoc) {
      currentPage.addText(
        this.margin + 330,
        curY - 24,
        `CNPJ/CPF: ${data.clienteDoc}`,
        8,
        '/F1',
        PALETTE.slateDark,
      )
    }

    // Linha 2: Contato e Telefone
    let nextClientLineY = curY - 35
    const foneStr = data.clienteFone ? `Telefone: ${data.clienteFone}` : ''
    const emailStr = data.clienteEmail ? `Email: ${data.clienteEmail}` : ''
    const contatoInfo = [foneStr, emailStr].filter(Boolean).join('  |  ')
    if (contatoInfo) {
      currentPage.addText(
        this.margin + 8,
        nextClientLineY,
        contatoInfo,
        8,
        '/F1',
        PALETTE.slateMuted,
      )
      nextClientLineY -= 11
    }

    // Linha 3: Endereço (se houver)
    if (data.clienteEndereco) {
      clientEndLinesEarly.forEach((l, i) => {
        currentPage.addText(
          this.margin + 8,
          nextClientLineY - i * 10,
          l,
          7.5,
          '/F1',
          PALETTE.slateMuted,
        )
      })
    }

    curY = curY - clientBoxH - 8

    // Bloco em destaque de LOCAL DE EXECUÇÃO (se houver unidade escolhida)
    if (data.enderecoExecucao) {
      const exec = data.enderecoExecucao
      const hasContato = Boolean(exec.contato_nome || exec.contato_telefone)

      // Altura DINÂMICA: linhas reais do endereço da unidade
      const rua = exec.logradouro || ''
      const num = exec.numero || 's/n'
      const compl = exec.complemento ? ` (${exec.complemento})` : ''
      const bairro = exec.bairro ? ` - ${exec.bairro}` : ''
      const cidadeUf = exec.cidade ? `, ${exec.cidade}${exec.uf ? `/${exec.uf}` : ''}` : ''
      const cep = exec.cep ? ` - CEP: ${formatCEP(exec.cep)}` : ''
      const enderecoFormatado = `${rua}, ${num}${compl}${bairro}${cidadeUf}${cep}`.trim()
      const execEndLinesEarly =
        enderecoFormatado && enderecoFormatado !== ', s/n'
          ? wrapText(`Endereco: ${enderecoFormatado}`, 100)
          : []
      const execBoxH = 38 + (hasContato ? 12 : 0) + Math.max(0, execEndLinesEarly.length - 1) * 10

      // Fundo suave âmbar com borda âmbar
      currentPage.addRect(
        this.margin,
        curY - execBoxH,
        this.contentWidth,
        execBoxH,
        PALETTE.amberLight,
        PALETTE.amber,
        0.5,
      )
      // Tarja lateral âmbar (#f59e0b) identificadora
      currentPage.addRect(this.margin, curY - execBoxH, 3, execBoxH, PALETTE.amber, PALETTE.amber)

      currentPage.addText(
        this.margin + 8,
        curY - 12,
        'LOCAL DE EXECUCAO / UNIDADE',
        8,
        '/F2',
        PALETTE.amberDark,
      )

      // Nome da unidade
      const unidadeTitle = exec.nome_unidade || 'Unidade de Atendimento'
      currentPage.addText(
        this.margin + 8,
        curY - 24,
        `Unidade: ${unidadeTitle}`,
        8.5,
        '/F2',
        PALETTE.slateDark,
      )

      // Endereço formatado da unidade (enderecoFormatado já calculado acima,
      // na montagem dinâmica da altura do bloco — única declaração)
      let nextExecLineY = curY - 35
      if (enderecoFormatado && enderecoFormatado !== ', s/n') {
        execEndLinesEarly.forEach((l, i) => {
          currentPage.addText(
            this.margin + 8,
            nextExecLineY - i * 10,
            l,
            7.5,
            '/F1',
            PALETTE.slateDark,
          )
        })
        nextExecLineY -= 11 + (execEndLinesEarly.length - 1) * 10
      }

      // Linha Contato no Local
      if (hasContato) {
        const contatoParts: string[] = []
        if (exec.contato_nome) contatoParts.push(`Contato no Local: ${exec.contato_nome}`)
        if (exec.contato_telefone) contatoParts.push(`Tel: ${formatPhone(exec.contato_telefone)}`)
        currentPage.addText(
          this.margin + 8,
          nextExecLineY,
          contatoParts.join('  |  '),
          7.5,
          '/F1',
          PALETTE.slateMuted,
        )
      }

      curY = curY - execBoxH - 8
    }

    // =========================================================================
    // ESCOPO TÉCNICO / OBJETO DA PROPOSTA (se informado)
    // =========================================================================
    if (data.descricao && data.descricao.trim()) {
      // Sem truncamento: a altura do bloco é calculada pelas linhas reais e a
      // tabela de itens abaixo já pagina sozinha.
      const descLines = wrapText(data.descricao, 110)
      const descH = 16 + descLines.length * 10.5 + 4
      currentPage.addRect(
        this.margin,
        curY - descH,
        this.contentWidth,
        descH,
        PALETTE.white,
        PALETTE.slateBorder,
        0.5,
      )
      // Título da seção com friso azul
      currentPage.addRect(
        this.margin,
        curY - 14,
        this.contentWidth,
        14,
        PALETTE.slateHeaderBg,
        PALETTE.slateBorder,
        0.5,
      )
      currentPage.addText(
        this.margin + 8,
        curY - 10.5,
        'OBJETO DA PROPOSTA / ESCOPO TECNICO',
        8,
        '/F2',
        PALETTE.navyPrimary,
      )

      let lineY = curY - 25
      for (const dLine of descLines) {
        currentPage.addText(this.margin + 8, lineY, dLine, 7.8, '/F1', PALETTE.slateDark)
        lineY -= 10.5
      }
      curY = curY - descH - 8
    }

    // =========================================================================
    // TABELA DE ITENS E SERVIÇOS (PAGINAÇÃO CONTÍNUA — TODOS OS ITENS)
    // =========================================================================
    // Colunas da tabela
    const colItemW = 310
    const colQtdW = 45
    const colUnitW = 85
    const colTotalW = 83.28

    const colItemX = this.margin + 8
    const colQtdX = this.margin + colItemW + 18
    const colUnitX = this.margin + colItemW + colQtdW + colUnitW - 8
    const colTotalX = this.margin + this.contentWidth - 8

    const tableHeaderHeight = 15
    const itemRowHeight = 14
    const sectionHeaderHeight = 18
    const subtotalFooterHeight = 16

    // Helper para desenhar o cabeçalho das colunas
    const drawTableColumnsHeader = (page: PdfPageBuffer, y: number) => {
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
      page.addTextRight(colUnitX, y - 10.5, 'VALOR UNIT', 7.2, '/F2', PALETTE.navyPrimary)
      page.addTextRight(colTotalX, y - 10.5, 'SUBTOTAL', 7.2, '/F2', PALETTE.navyPrimary)
    }

    // Helper para criar nova página de continuação com cabeçalho compacto
    const startNextPage = (continuationSectionName?: string): PdfPageBuffer => {
      const newPage = this.createNewPage()
      let nextY = this.pageHeight - this.margin

      // Mini-cabeçalho de continuação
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
        'RD ENGENHARIA & SEGURANCA — PROPOSTA COMERCIAL',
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

      nextY = nextY - miniH - 6

      if (continuationSectionName) {
        // Faixa de continuação da seção
        newPage.addRect(
          this.margin,
          nextY - sectionHeaderHeight,
          this.contentWidth,
          sectionHeaderHeight,
          PALETTE.navyPrimary,
          PALETTE.navyPrimary,
        )
        newPage.addRect(
          this.margin,
          nextY - sectionHeaderHeight,
          this.contentWidth,
          1.5,
          PALETTE.amber,
          PALETTE.amber,
        )
        newPage.addText(
          this.margin + 8,
          nextY - 12,
          `SECAO: ${continuationSectionName.toUpperCase()} (CONTINUACAO)`,
          7.5,
          '/F2',
          PALETTE.white,
        )
        nextY -= sectionHeaderHeight
      }

      drawTableColumnsHeader(newPage, nextY)
      curY = nextY - tableHeaderHeight
      return newPage
    }

    // Agrupamento por Ambiente (Fases do Projeto)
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

    const ambientesAgrupadosPdf = ambOrder.map((nome) => {
      const itList = (ambMap.get(nome) || []).slice()
      // ORDEM HISTÓRICA do PDF (formato de sempre, v0.0.1029): dentro de cada
      // fase, itens de SERVIÇO primeiro e itens de PRODUTO depois, preservando
      // a ordem de criação dentro de cada tipo (sort estável — nunca alfabetizar
      // nem reordenar além dessa separação).
      const tipoRank = (it: QuoteItemModel) => (it.tipo_item === 'servico' ? 0 : 1)
      itList.sort((a, b) => tipoRank(a) - tipoRank(b))
      const subTotal = itList.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
      return { nome, itens: itList, subtotal: subTotal }
    })

    if (ambientesAgrupadosPdf.length === 0) {
      drawTableColumnsHeader(currentPage, curY)
      curY = curY - tableHeaderHeight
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
        'Escopo global conforme descricao acima e condicoes comerciais acordadas.',
        7.5,
        '/F1',
        PALETTE.slateMuted,
      )
      curY -= itemRowHeight
    } else {
      // Loop por cada Ambiente (Fase)
      for (let ambIdx = 0; ambIdx < ambientesAgrupadosPdf.length; ambIdx++) {
        const amb = ambientesAgrupadosPdf[ambIdx]
        const hasMultiple = ambientesAgrupadosPdf.length > 1
        const isFase =
          amb.nome.toLowerCase().includes('fase') ||
          amb.nome.toLowerCase().includes('etapa') ||
          hasMultiple
        const secaoRotulo = isFase
          ? `FASE / AMBIENTE ${hasMultiple ? ambIdx + 1 : ''}: ${amb.nome.toUpperCase()}`
          : `AMBIENTE: ${amb.nome.toUpperCase()}`

        // Espaço necessário para cabeçalho da seção + colunas + ao menos 1 item
        const neededForSectionStart = sectionHeaderHeight + tableHeaderHeight + itemRowHeight + 10
        if (curY - this.margin - this.footerHeightNormal < neededForSectionStart) {
          currentPage = startNextPage()
        }

        // 1. Cabeçalho Visível da Seção do Ambiente / Fase
        currentPage.addRect(
          this.margin,
          curY - sectionHeaderHeight,
          this.contentWidth,
          sectionHeaderHeight,
          PALETTE.navyDark,
          PALETTE.navyDark,
        )
        // Friso âmbar no cabeçalho da seção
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
          `${amb.itens.length} ${amb.itens.length === 1 ? 'item' : 'itens'}  |  Subtotal: ${formatCurrency(amb.subtotal)}`,
          7.5,
          '/F2',
          PALETTE.amberLight,
        )
        curY -= sectionHeaderHeight

        // 2. Cabeçalho das Colunas
        drawTableColumnsHeader(currentPage, curY)
        curY -= tableHeaderHeight

        // 3. Linhas de itens deste ambiente
        for (let idx = 0; idx < amb.itens.length; idx++) {
          // Nome do item SEM truncamento: quebra em até 2 linhas de 62 caracteres
          // (largura da coluna) e a linha da tabela cresce quando precisa.
          const it = amb.itens[idx]
          const itemName = it.nome_item || 'Item'
          // SEM truncamento: o nome do item quebra em quantas linhas precisar
          // e a linha da tabela cresce junto (rowH calculado pela contagem real).
          const nameLines = wrapText(itemName, 62)
          const rowH = itemRowHeight + (nameLines.length - 1) * 8.5

          const spaceRemaining = curY - this.margin - this.footerHeightNormal
          if (spaceRemaining < rowH + subtotalFooterHeight + 5) {
            currentPage = startNextPage(amb.nome)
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

          const itemQtd = `${it.quantidade || 1}`
          const isServico = it.tipo_item === 'servico'
          const hideServicePrice = Boolean(data.ocultarValoresServicos && isServico)

          const unitText = hideServicePrice ? '—' : formatCurrency(it.preco_unitario || 0)
          const subtotalText = hideServicePrice ? 'Incluso' : formatCurrency(it.subtotal || 0)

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
          currentPage.addText(colQtdX, curY - 10, itemQtd, 7.2, '/F1', PALETTE.slateDark)
          currentPage.addTextRight(colUnitX, curY - 10, unitText, 7.2, '/F1', PALETTE.slateMuted)
          currentPage.addTextRight(
            colTotalX,
            curY - 10,
            subtotalText,
            7.2,
            '/F2',
            PALETTE.slateDark,
          )

          curY -= rowH
        }

        // 4. Rodapé da Seção com Subtotal do Ambiente
        currentPage.addRect(
          this.margin,
          curY - subtotalFooterHeight,
          this.contentWidth,
          subtotalFooterHeight,
          PALETTE.slateHeaderBg,
          PALETTE.slateBorder,
          0.4,
        )
        currentPage.addText(
          this.margin + 8,
          curY - 11.5,
          `SUBTOTAL DA SECAO (${amb.nome.toUpperCase()}):`,
          7.2,
          '/F2',
          PALETTE.navyPrimary,
        )
        currentPage.addTextRight(
          this.margin + this.contentWidth - 8,
          curY - 11.5,
          formatCurrency(amb.subtotal),
          8,
          '/F2',
          PALETTE.navyDark,
        )
        curY -= subtotalFooterHeight + 6
      }
    }

    curY -= 4

    // =========================================================================
    // BLOCOS FINAIS: TOTAIS, CONDIÇÕES DE PAGAMENTO, PRAZO, OBSERVAÇÕES E ASSINATURA
    // Devem ficar consolidados. Se não couberem na página atual com folga,
    // transiciona para uma última página limpa e elegante.
    // =========================================================================
    const estimatedFinalBlocksHeight = 220
    const spaceNeededForFinalBlocks = estimatedFinalBlocksHeight + this.footerHeightLast
    if (curY - this.margin < spaceNeededForFinalBlocks) {
      currentPage = this.createNewPage()
      curY = this.pageHeight - this.margin

      // Mini-cabeçalho de encerramento da proposta
      const miniH = 26
      currentPage.addRect(
        this.margin,
        curY - miniH,
        this.contentWidth,
        miniH,
        PALETTE.navyDark,
        PALETTE.navyDark,
      )
      currentPage.addRect(
        this.margin,
        curY - 2.5,
        this.contentWidth,
        2.5,
        PALETTE.amber,
        PALETTE.amber,
      )
      currentPage.addText(
        this.margin + 8,
        curY - 17,
        'RD ENGENHARIA & SEGURANCA — CONDICOES COMERCIAIS E FECHAMENTO',
        8.5,
        '/F2',
        PALETTE.white,
      )
      currentPage.addTextRight(
        this.margin + this.contentWidth - 8,
        curY - 17,
        `Proposta ${data.numero}`,
        8,
        '/F1',
        PALETTE.amberLight,
      )
      curY = curY - miniH - 12
    }

    // 1. Quadro de Valores com Resumo por Ambiente + Descontos + TOTAL GERAL
    const hasDescServ = Boolean(
      data.descontoServicosCalculado && data.descontoServicosCalculado > 0,
    )
    const hasDescMat = Boolean(
      data.descontoMateriaisCalculado && data.descontoMateriaisCalculado > 0,
    )
    const hasDescontos = hasDescServ || hasDescMat

    const summaryBoxW = 280
    const summaryBoxX = this.margin + this.contentWidth - summaryBoxW

    // Altura calculada conforme número de ambientes e linhas de desconto
    const numLinhasAmbs = Math.max(ambientesAgrupadosPdf.length, 1)
    let numLinhasDesc = 0
    if (hasDescServ) numLinhasDesc += 1
    if (hasDescMat) numLinhasDesc += 1
    // Frete aparece como linha da composição SOMENTE quando existe valor na
    // proposta — nunca linha zerada. É apenas demonstração: não altera o total
    // (proposal.valor já o inclui, igual à página pública).
    const freteValor = Number(data.frete) || 0
    const numLinhasFrete = freteValor > 0 ? 1 : 0
    const finalTotalBarH = 32
    const totalBoxCalcH =
      16 + (numLinhasAmbs + numLinhasDesc + numLinhasFrete) * 12.5 + finalTotalBarH + 6

    currentPage.addRect(
      summaryBoxX,
      curY - totalBoxCalcH,
      summaryBoxW,
      totalBoxCalcH,
      PALETTE.white,
      PALETTE.slateBorder,
      0.5,
    )

    // Cabeçalho do Quadro de Valores
    currentPage.addRect(
      summaryBoxX,
      curY - 14,
      summaryBoxW,
      14,
      PALETTE.slateHeaderBg,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addText(
      summaryBoxX + 8,
      curY - 10.5,
      'RESUMO DO QUADRO DE VALORES',
      7.2,
      '/F2',
      PALETTE.navyPrimary,
    )
    currentPage.addTextRight(
      summaryBoxX + summaryBoxW - 8,
      curY - 10.5,
      'BRL',
      6.8,
      '/F1',
      PALETTE.slateMuted,
    )

    let lineY = curY - 24

    // Uma linha por ambiente somando no TOTAL
    for (const amb of ambientesAgrupadosPdf) {
      currentPage.addText(summaryBoxX + 8, lineY, amb.nome, 7.2, '/F1', PALETTE.slateDark)
      currentPage.addTextRight(
        summaryBoxX + summaryBoxW - 8,
        lineY,
        formatCurrency(amb.subtotal),
        7.2,
        '/F2',
        PALETTE.slateDark,
      )
      lineY -= 12.5
    }

    // Linha de Frete (composição entre o resumo por fase e o total) — só com valor
    if (numLinhasFrete > 0) {
      currentPage.addText(summaryBoxX + 8, lineY, 'Frete:', 7.2, '/F1', PALETTE.slateDark)
      currentPage.addTextRight(
        summaryBoxX + summaryBoxW - 8,
        lineY,
        formatCurrency(freteValor),
        7.2,
        '/F2',
        PALETTE.slateDark,
      )
      lineY -= 12.5
    }

    // Linhas de descontos se houver
    if (hasDescServ) {
      const rotuloServ =
        data.descontoServicosTipo === 'percentual'
          ? `Desconto Servicos (${data.descontoServicosValor}%):`
          : 'Desconto Servicos:'
      currentPage.addText(summaryBoxX + 8, lineY, rotuloServ, 7, '/F1', PALETTE.roseDark)
      currentPage.addTextRight(
        summaryBoxX + summaryBoxW - 8,
        lineY,
        `-${formatCurrency(data.descontoServicosCalculado || 0)}`,
        7,
        '/F2',
        PALETTE.roseDark,
      )
      lineY -= 12.5
    }

    if (hasDescMat) {
      const rotuloMat =
        data.descontoMateriaisTipo === 'percentual'
          ? `Desconto Materiais (${data.descontoMateriaisValor}%):`
          : 'Desconto Materiais:'
      currentPage.addText(summaryBoxX + 8, lineY, rotuloMat, 7, '/F1', PALETTE.roseDark)
      currentPage.addTextRight(
        summaryBoxX + summaryBoxW - 8,
        lineY,
        `-${formatCurrency(data.descontoMateriaisCalculado || 0)}`,
        7,
        '/F2',
        PALETTE.roseDark,
      )
      lineY -= 12.5
    }

    // Barra de TOTAL GERAL no rodapé do quadro
    currentPage.addRect(
      summaryBoxX,
      curY - totalBoxCalcH,
      summaryBoxW,
      finalTotalBarH,
      PALETTE.navyDark,
      PALETTE.amber,
      1,
    )
    currentPage.addRect(
      summaryBoxX,
      curY - totalBoxCalcH + finalTotalBarH - 2,
      summaryBoxW,
      2,
      PALETTE.amber,
      PALETTE.amber,
    )
    currentPage.addText(
      summaryBoxX + 8,
      curY - totalBoxCalcH + 18,
      'VALOR TOTAL GERAL:',
      8,
      '/F2',
      PALETTE.amberLight,
    )
    currentPage.addText(
      summaryBoxX + 8,
      curY - totalBoxCalcH + 8,
      'Soma de todas as fases / ambientes',
      6.5,
      '/F1',
      PALETTE.slateHeaderBg,
    )
    currentPage.addTextRight(
      summaryBoxX + summaryBoxW - 8,
      curY - totalBoxCalcH + 12,
      formatCurrency(data.valorTotal),
      12,
      '/F2',
      PALETTE.white,
    )

    curY = curY - totalBoxCalcH - 10

    // 2. Condições de Pagamento e Prazo de Execução (em duas colunas elegantes)
    // Altura DINÂMICA: cresce conforme as linhas reais de meios/garantia/detalhe,
    // para que texto longo nunca seja cortado.
    const meiosStrCalc =
      data.meiosPagamento && data.meiosPagamento.length > 0
        ? data.meiosPagamento.join(', ')
        : 'Boleto, Pix, Transferencia'
    const meiosLinesCalc = wrapText(`Meios: ${meiosStrCalc}`, 48)
    const garantiaLinesCalc = data.garantia
      ? wrapText(data.garantia, 54)
      : ['Garantia legal de 12 meses para equipamentos e 90 dias para mao de obra.']
    const detLinesCalc = data.formaPagamentoDetalhe ? wrapText(data.formaPagamentoDetalhe, 52) : []
    // Altura necessária por coluna (base 46: header 12 + forma 11 + 1 linha meios/
    // garantia + 1 linha detalhe/suporte + folga) + linhas extras de cada coluna
    const col1H = 46 + Math.max(0, meiosLinesCalc.length - 1) * 9 + detLinesCalc.length * 9
    const col2H = 46 + Math.max(0, garantiaLinesCalc.length - 1) * 8.5
    const conditionsH = Math.max(46, col1H, col2H)
    const halfWidth = (this.contentWidth - 8) / 2

    // Coluna 1: Condições de Pagamento
    const col1X = this.margin
    currentPage.addRect(
      col1X,
      curY - conditionsH,
      halfWidth,
      conditionsH,
      PALETTE.slateLight,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addRect(
      col1X,
      curY - 12,
      halfWidth,
      12,
      PALETTE.slateHeaderBg,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addText(
      col1X + 6,
      curY - 9,
      'CONDICOES DE PAGAMENTO',
      7.5,
      '/F2',
      PALETTE.navyPrimary,
    )
    // Regra do usuário: a linha da MODALIDADE (ex.: "Sinal (30% a 50%) + Parcelas
    // (2 a 5)") NÃO pode aparecer — gera confusão. Apenas as condições escolhidas
    // (forma_pagamento_detalhe) e, quando houver, os meios de pagamento.
    // SEM truncamento: linhas integrais em múltiplas linhas
    meiosLinesCalc.forEach((l, i) => {
      currentPage.addText(col1X + 6, curY - 22 - i * 9, l, 7.2, '/F1', PALETTE.slateMuted)
    })
    if (data.formaPagamentoDetalhe) {
      const detStartY = curY - 22 - meiosLinesCalc.length * 9
      detLinesCalc.forEach((l, i) => {
        currentPage.addText(col1X + 6, detStartY - i * 9, l, 6.8, '/F1', PALETTE.slateMuted)
      })
    }

    // Coluna 2: Prazo & Garantia
    const col2X = this.margin + halfWidth + 8
    currentPage.addRect(
      col2X,
      curY - conditionsH,
      halfWidth,
      conditionsH,
      PALETTE.slateLight,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addRect(
      col2X,
      curY - 12,
      halfWidth,
      12,
      PALETTE.slateHeaderBg,
      PALETTE.slateBorder,
      0.5,
    )
    currentPage.addText(
      col2X + 6,
      curY - 9,
      'PRAZO DE EXECUCAO & GARANTIA',
      7.5,
      '/F2',
      PALETTE.navyPrimary,
    )
    currentPage.addText(
      col2X + 6,
      curY - 22,
      `Prazo: ${data.prazoExecucao ? `${data.prazoExecucao} dias uteis` : 'A combinar'}`,
      8,
      '/F2',
      PALETTE.slateDark,
    )
    // SEM truncamento: linhas integrais em múltiplas linhas
    garantiaLinesCalc.forEach((l, i) => {
      currentPage.addText(col2X + 6, curY - 33 - i * 8.5, l, 7, '/F1', PALETTE.slateMuted)
    })
    const suporteY = curY - 33 - garantiaLinesCalc.length * 8.5
    currentPage.addText(
      col2X + 6,
      suporteY,
      'Suporte tecnico especializado direto com engenheiros RD.',
      6.8,
      '/F1',
      PALETTE.slateMuted,
    )

    curY = curY - conditionsH - 8

    // 3. Observações Gerais (se houver) — TEXTO INTEGRAL, sem truncamento.
    // Regra: o texto padrão de observações é conteúdo legítimo do usuário —
    // nunca cortar. Se o bloco (observações + link de aprovação + assinaturas)
    // não couber na página atual, migra inteiro para uma página nova de fechamento.
    if (data.observacoes && data.observacoes.trim()) {
      const obsLines = wrapText(data.observacoes, 115)
      const obsH = 14 + obsLines.length * 9.5 + 4
      const linkBlockH = 26 + 8
      const signBlockH = 46 + 8
      const neededForObsAndClosing = obsH + linkBlockH + signBlockH
      if (curY - this.margin - this.footerHeightLast < neededForObsAndClosing) {
        currentPage = this.createNewPage()
        curY = this.pageHeight - this.margin
        // Mini-cabeçalho de continuação (mesmo estilo do fechamento)
        const miniH = 26
        currentPage.addRect(
          this.margin,
          curY - miniH,
          this.contentWidth,
          miniH,
          PALETTE.navyDark,
          PALETTE.navyDark,
        )
        currentPage.addRect(
          this.margin,
          curY - 2.5,
          this.contentWidth,
          2.5,
          PALETTE.amber,
          PALETTE.amber,
        )
        currentPage.addText(
          this.margin + 8,
          curY - 17,
          'RD ENGENHARIA & SEGURANCA — CONDICOES COMERCIAIS E FECHAMENTO',
          8.5,
          '/F2',
          PALETTE.white,
        )
        currentPage.addTextRight(
          this.margin + this.contentWidth - 8,
          curY - 17,
          `Proposta ${data.numero}`,
          8,
          '/F1',
          PALETTE.amberLight,
        )
        curY = curY - miniH - 12
      }
      currentPage.addRect(
        this.margin,
        curY - obsH,
        this.contentWidth,
        obsH,
        PALETTE.white,
        PALETTE.slateBorder,
        0.4,
      )
      currentPage.addText(
        this.margin + 6,
        curY - 10,
        'OBSERVACOES & CONDICOES GERAIS DE FORNECIMENTO',
        7.2,
        '/F2',
        PALETTE.navyPrimary,
      )
      let oY = curY - 20
      for (const line of obsLines) {
        currentPage.addText(this.margin + 6, oY, line, 6.8, '/F1', PALETTE.slateMuted)
        oY -= 9.5
      }
      curY = curY - obsH - 8
    }

    // 4. Bloco de Aprovação Digital (Link público interativo)
    const linkH = 26
    currentPage.addRect(
      this.margin,
      curY - linkH,
      this.contentWidth,
      linkH,
      PALETTE.emeraldBg,
      PALETTE.emeraldDark,
      0.6,
    )
    currentPage.addText(
      this.margin + 8,
      curY - 10.5,
      'APROVACAO ONLINE DISPONIVEL (SEM NECESSIDADE DE LOGIN):',
      7.5,
      '/F2',
      PALETTE.emeraldDark,
    )
    // Link completo (token inteiro) — nunca cortar: é o meio de aprovação do cliente
    currentPage.addText(this.margin + 8, curY - 20.5, data.publicUrl, 7.2, '/F1', PALETTE.slateDark)

    curY = curY - linkH - 8

    // 5. Bloco de Assinaturas (Responsável Técnico e De Acordo do Cliente)
    const signBoxH = 46
    const signBoxY = curY - signBoxH

    // Assinatura Responsável Técnico (Esquerda)
    const signW = (this.contentWidth - 20) / 2
    currentPage.addLine(
      this.margin + 10,
      signBoxY + 18,
      this.margin + signW,
      signBoxY + 18,
      PALETTE.slateBorder,
      0.8,
    )
    const respTecnico =
      data.empresa?.responsavel_tecnico || 'Rogerio Delfrate — Responsavel Tecnico'
    const creaResp = data.empresa?.crea_responsavel || 'CREA-SP 5069874521'
    currentPage.addText(this.margin + 10, signBoxY + 8, respTecnico, 7.5, '/F2', PALETTE.slateDark)
    currentPage.addText(this.margin + 10, signBoxY - 1, creaResp, 6.8, '/F1', PALETTE.slateMuted)

    // De Acordo do Cliente (Direita)
    const clientSignX = this.margin + signW + 20
    currentPage.addLine(
      clientSignX,
      signBoxY + 18,
      clientSignX + signW - 10,
      signBoxY + 18,
      PALETTE.slateBorder,
      0.8,
    )
    currentPage.addText(
      clientSignX,
      signBoxY + 8,
      'DE ACORDO DO CLIENTE / AUTORIZACAO DE EXECUCAO',
      7.2,
      '/F2',
      PALETTE.slateDark,
    )
    currentPage.addText(
      clientSignX,
      signBoxY - 1,
      `Data: ____/____/________  |  ${data.clienteNome}`,
      6.8,
      '/F1',
      PALETTE.slateMuted,
    )

    // =========================================================================
    // RODAPÉ CORPORATIVO OFICIAL EM TODAS AS PÁGINAS
    // Regra rígida: Dados da empresa (razão social, CNPJ, endereço, CREA) SOMENTE no rodapé.
    // =========================================================================
    const totalPages = this.pages.length

    this.pages.forEach((p, pageIdx) => {
      const pageNum = pageIdx + 1
      const isLastPage = pageNum === totalPages

      if (isLastPage) {
        // Rodapé completo com dados corporativos oficiais
        const fY = this.margin
        p.addRect(this.margin, fY, this.contentWidth, 32, PALETTE.navyDark, PALETTE.navyDark)
        // Friso âmbar
        p.addRect(this.margin, fY + 30, this.contentWidth, 2, PALETTE.amber, PALETTE.amber)

        const empNome = data.empresa?.nome?.trim() || 'RD ENGENHARIA E SEGURANÇA LTDA'
        const empCnpj = data.empresa?.cnpj?.trim() || '34.324.237/0001-40'
        const empEnd =
          data.empresa?.endereco?.trim() ||
          'Rua Antônio de Souza Campos, 22 - Sala 03, Vila Matilde - São Paulo/SP - CEP: 03511-010'
        const empTel = data.empresa?.telefone?.trim() || '11 2638-3215'
        const empEmail = data.empresa?.email?.trim() || 'contato@rd-engseg.com'
        const empCrea = data.empresa?.crea_responsavel?.trim() || 'CREA-SP 5069874521'

        p.addText(
          this.margin + 8,
          fY + 19,
          `${empNome}  |  CNPJ: ${empCnpj}  |  ${empCrea}`,
          7,
          '/F2',
          PALETTE.white,
        )
        p.addText(
          this.margin + 8,
          fY + 8,
          `${empEnd}  |  Fone: ${empTel}  |  ${empEmail}`,
          6.5,
          '/F1',
          PALETTE.slateHeaderBg,
        )

        p.addTextRight(
          this.margin + this.contentWidth - 8,
          fY + 14,
          `Pagina ${pageNum} de ${totalPages}`,
          7.5,
          '/F2',
          PALETTE.amberLight,
        )
      } else {
        // Rodapé compacto nas páginas intermediárias
        const fY = this.margin
        p.addRect(this.margin, fY, this.contentWidth, 18, PALETTE.navyDark, PALETTE.navyDark)
        p.addRect(this.margin, fY + 16.5, this.contentWidth, 1.5, PALETTE.amber, PALETTE.amber)

        const empNome = data.empresa?.nome?.trim() || 'RD ENGENHARIA E SEGURANÇA LTDA'
        p.addText(
          this.margin + 8,
          fY + 6,
          `${empNome} — Proposta Comercial ${data.numero}`,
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
      }
    })

    // =========================================================================
    // SERIALIZAÇÃO FÍSICA DO ARQUIVO PDF (ISO 32000-1 / PDF 1.4)
    // =========================================================================
    // Objeto 1: Fonte Helvetica Regular
    const f1Obj = this.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    // Objeto 2: Fonte Helvetica-Bold
    const f2Obj = this.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')

    // Objeto de imagem XObject (se houver logo em JPEG)
    let logoImageObjId: number | null = null
    if (data.logoImage) {
      const img = data.logoImage
      const streamLen = img.jpegBytes.length
      const header = [
        '<<',
        '/Type /XObject',
        '/Subtype /Image',
        `/Width ${img.width}`,
        `/Height ${img.height}`,
        '/ColorSpace /DeviceRGB',
        '/BitsPerComponent 8',
        '/Filter /DCTDecode',
        `/Length ${streamLen}`,
        '>>',
      ].join(' ')

      logoImageObjId = this.addObject({
        header,
        stream: img.jpegBytes,
      })
    }

    // Objeto Shared Resources Dictionary
    const xObjectDict = logoImageObjId ? `/XObject << /Im1 ${logoImageObjId} 0 R >>` : ''
    const resourcesObj = this.addObject(
      `<< /Font << /F1 ${f1Obj} 0 R /F2 ${f2Obj} 0 R >> ${xObjectDict} >>`.trim(),
    )

    // Criar objetos de conteúdo e de página para cada folha gerada
    const pageObjNums: number[] = []

    // Referência futura do Pages Catalog
    // O pages catalog terá ID = total objetos até aqui + (totalPages * 2) + 1
    const pagesCatalogExpectedId = this.objects.length + totalPages * 2 + 1

    for (const p of this.pages) {
      const contentStream = p.operations.join('\n')
      const streamLen = contentStream.length

      const contentsObj = this.addObject(
        `<< /Length ${streamLen} >>\nstream\n${contentStream}\nendstream`,
      )

      const pageObj = this.addObject(
        `<< /Type /Page /Parent ${pagesCatalogExpectedId} 0 R /MediaBox [0 0 ${p.width} ${p.height}] /Contents ${contentsObj} 0 R /Resources ${resourcesObj} 0 R >>`,
      )
      pageObjNums.push(pageObj)
    }

    // Objeto Pages Catalog
    const kidsStr = pageObjNums.map((num) => `${num} 0 R`).join(' ')
    const pagesCatalogObj = this.addObject(
      `<< /Type /Pages /Kids [${kidsStr}] /Count ${totalPages} >>`,
    )

    // Objeto Root Catalog
    const rootCatalogObj = this.addObject(`<< /Type /Catalog /Pages ${pagesCatalogObj} 0 R >>`)

    // Montar o corpo binário completo do PDF com cálculo exato de offsets em bytes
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
        // Objeto binário com header e stream em bytes
        pushString(`${objNum} 0 obj\n${obj.header}\nstream\n`)
        pushBytes(obj.stream)
        pushString('\nendstream\nendobj\n')
      }
    }

    const startXref = totalLength
    pushString(`xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`)
    for (let i = 1; i <= this.objects.length; i++) {
      const off = offsets[i].toString().padStart(10, '0')
      pushString(`${off} 00000 n \n`)
    }

    pushString(
      `trailer\n<< /Size ${this.objects.length + 1} /Root ${rootCatalogObj} 0 R >>\nstartxref\n${startXref}\n%%EOF`,
    )

    // Concatenar todos os chunks em um Uint8Array contínuo
    const result = new Uint8Array(totalLength)
    let curOffset = 0
    for (const chunk of chunks) {
      result.set(chunk, curOffset)
      curOffset += chunk.length
    }

    return result
  }
}

/**
 * Função pública para gerar o Blob do PDF da proposta comercial timbrada.
 * Compatível com chamadas existentes no sistema (WhatsAppShareDialog, botões de download, etc).
 */
export async function generateProposalPdfBlob(
  proposalId: string,
  clientOverride?: CustomerModel | null,
): Promise<Blob> {
  // Buscar proposta com relacionamentos incluindo endereco_execucao
  const proposal = await pb.collection('proposals').getOne<ProposalModel>(proposalId, {
    expand: 'cliente,orcamento_origem,vendedor,endereco_execucao',
  })

  // Buscar cliente se não passado
  let client: CustomerModel | null = clientOverride || proposal.expand?.cliente || null
  if (!client && proposal.cliente) {
    try {
      client = await pb.collection('customers').getOne<CustomerModel>(proposal.cliente)
    } catch {
      /* ignore */
    }
  }

  // Resolver unidade de execução (endereco_execucao)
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

  // Se ausente na proposta mas houver orçamento de origem com endereco_execucao, resolver pelo orçamento
  if (!executionAddress && proposal.orcamento_origem) {
    try {
      const orcOrigem = (proposal.expand as any)?.orcamento_origem
      const orcExecId = orcOrigem?.endereco_execucao
      if (orcOrigem?.expand?.endereco_execucao) {
        executionAddress = orcOrigem.expand.endereco_execucao
      } else if (orcExecId) {
        executionAddress = await pb
          .collection('client_addresses')
          .getOne<ClientAddressModel>(orcExecId)
      } else {
        // Tenta buscar o orçamento completo caso orcamento_origem não tenha vindo com todos os campos
        const fullQuote = await pb.collection('quotes').getOne<any>(proposal.orcamento_origem, {
          expand: 'endereco_execucao',
        })
        if (fullQuote?.expand?.endereco_execucao) {
          executionAddress = fullQuote.expand.endereco_execucao
        } else if (fullQuote?.endereco_execucao) {
          executionAddress = await pb
            .collection('client_addresses')
            .getOne<ClientAddressModel>(fullQuote.endereco_execucao)
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Buscar itens da proposta a partir do orçamento de origem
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

  // Buscar configurações oficiais da empresa (company_settings)
  let company: CompanySettingsModel | null = null
  try {
    const compRes = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
      filter: 'singleton_key = "only"',
      $autoCancel: false,
    })
    if (compRes.length > 0) {
      company = compRes[0]
    }
  } catch {
    /* ignore */
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const publicUrl = `${origin}/proposta/${proposal.public_token || proposal.id}`

  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const clientDoc = client?.documento || client?.cpf_cnpj || ''
  const clientPhone = client?.telefone || client?.telefone_secundario || ''
  const clientEmail = client?.email || ''
  const clientAddress = [
    client?.logradouro || client?.endereco,
    client?.numero,
    client?.bairro,
    client?.cidade,
    client?.uf,
  ]
    .filter(Boolean)
    .join(', ')

  // Carregar logo da empresa assincronamente (JPEG para /DCTDecode)
  let logoImage: LoadedPdfImage | null = null
  try {
    logoImage = await loadCompanyLogoForPdf(company?.logo_url)
  } catch (err) {
    console.warn('[proposalPdfExport] Erro ao obter logo da empresa:', err)
  }

  const subtotalServicos = items
    .filter((it) => it.tipo === 'servico' || (it as any).tipo_item === 'servico')
    .reduce(
      (acc, it) =>
        acc +
        (Number(it.total) ||
          Number(it.subtotal) ||
          (Number(it.quantidade) || 0) * (Number(it.preco_unitario) || 0) ||
          0),
      0,
    )

  const subtotalMateriais = items
    .filter((it) => it.tipo !== 'servico' && (it as any).tipo_item !== 'servico')
    .reduce(
      (acc, it) =>
        acc +
        (Number(it.total) ||
          Number(it.subtotal) ||
          (Number(it.quantidade) || 0) * (Number(it.preco_unitario) || 0) ||
          0),
      0,
    )

  const discountsCalc = calculateProposalTotals(subtotalServicos, subtotalMateriais, {
    desconto_servicos_valor: Number(proposal.desconto_servicos_valor) || 0,
    desconto_servicos_tipo: proposal.desconto_servicos_tipo || 'percentual',
    desconto_materiais_valor: Number(proposal.desconto_materiais_valor) || 0,
    desconto_materiais_tipo: proposal.desconto_materiais_tipo || 'percentual',
  })

  const valorTotalFinal = proposal.valor ? Number(proposal.valor) : discountsCalc.totalGeral

  const pdfDoc = new ProposalPdfDocumentBuilder()
  const bytes = pdfDoc.build({
    numero: formatProposalNumberDisplay(proposal.numero),
    versao: proposal.versao || '1.0',
    clienteNome: clientName,
    clienteDoc: clientDoc ? formatCPFCNPJ(clientDoc) : '',
    clienteFone: clientPhone ? formatPhone(clientPhone) : '',
    clienteEmail: clientEmail,
    clienteEndereco: clientAddress,
    enderecoExecucao: executionAddress,
    dataEmissao: proposal.data ? formatDate(proposal.data) : formatDate(new Date().toISOString()),
    validade: proposal.validade ? formatDate(proposal.validade) : '',
    vendedorNome: proposal.expand?.vendedor?.name || 'Comercial RD',
    status: proposal.status || 'Rascunho',
    descricao: proposal.descricao || 'Proposta Comercial Técnica',
    valorTotal: valorTotalFinal,
    frete: Number(proposal.frete) || 0,
    subtotalServicos,
    subtotalMateriais,
    descontoServicosCalculado: discountsCalc.descontoServicosCalculado,
    descontoMateriaisCalculado: discountsCalc.descontoMateriaisCalculado,
    descontoServicosValor: Number(proposal.desconto_servicos_valor) || 0,
    descontoServicosTipo: proposal.desconto_servicos_tipo || 'percentual',
    descontoMateriaisValor: Number(proposal.desconto_materiais_valor) || 0,
    descontoMateriaisTipo: proposal.desconto_materiais_tipo || 'percentual',
    itens: items,
    meiosPagamento: Array.isArray(proposal.meios_pagamento) ? proposal.meios_pagamento : [],
    formaPagamentoTipo: (() => {
      const raw = proposal.forma_pagamento_tipo || 'Conforme combinado'
      if (raw === 'a_vista' || raw.toLowerCase() === 'a_vista') return 'À Vista'
      if (raw === 'faturado') return 'Faturado _____ dias'
      if (raw === 'parcelas' || raw === 'parcelado') return 'Parcelas _____'
      if (raw === '50_50' || raw === 'sinal_50') return '50% Sinal + 50% ao Término'
      return raw
    })(),
    formaPagamentoDetalhe: proposal.forma_pagamento_detalhe || '',
    prazoExecucao: (() => {
      const grupos = proposal.prazos_por_grupo
      if (Array.isArray(grupos) && grupos.length > 0) {
        const validos = grupos.filter((g) => g && g.nome && String(g.prazo || '').trim() !== '')
        if (validos.length > 0) {
          const temNum = validos.every(
            (g) => typeof g.dias === 'number' && !isNaN(g.dias) && g.dias > 0,
          )
          if (temNum) {
            const soma = validos.reduce((acc, g) => acc + (g.dias || 0), 0)
            return `${soma}`
          }
          let somaExtraida = 0
          let todosExtr = true
          for (const g of validos) {
            const m = String(g.prazo || '').match(/(\d+)/)
            if (m) somaExtraida += parseInt(m[1], 10)
            else {
              todosExtr = false
              break
            }
          }
          if (todosExtr && somaExtraida > 0) return `${somaExtraida}`
        }
      }
      return proposal.prazo_execucao || ''
    })(),
    // Fonte da verdade idêntica à prévia de impressão (RDDocumentLayout):
    // as observações gerais são SEMPRE o texto vigente salvo nas Configurações
    // da Empresa (company_settings.texto_padrao_observacoes) — inteiro, nunca
    // truncado. Se a proposta tiver texto customizado legítimo (diferente do
    // padrão), ele entra antes, como na prévia (escopo/notas do cliente).
    observacoes: (() => {
      const customObs = (proposal.observacoes_padrao_texto || '').trim()
      const padraoObs = (company?.texto_padrao_observacoes || '').trim()
      const partes: string[] = []
      if (customObs && customObs !== padraoObs) partes.push(customObs)
      if (padraoObs) partes.push(padraoObs)
      if (partes.length === 0) partes.push(customObs || padraoObs)
      return partes.join('\n\n')
    })(),
    garantia: proposal.condicoes_garantia_texto || '12 meses para equipamentos e serviços',
    publicUrl,
    ocultarValoresServicos: proposal.ocultar_valores_servicos || false,
    logoImage,
    empresa: {
      nome: company?.nome?.trim() || 'RD ENGENHARIA E SEGURANÇA LTDA',
      cnpj: company?.cnpj?.trim() || '34.324.237/0001-40',
      ie: company?.ie?.trim() || '126.453.909.116',
      endereco:
        company?.endereco?.trim() ||
        'Rua Antônio de Souza Campos, 22 - Sala 03, Vila Matilde - São Paulo/SP - CEP: 03511-010',
      telefone: company?.telefone?.trim() || '11 2638-3215',
      email: company?.email_contato?.trim() || 'contato@rd-engseg.com',
      responsavel_tecnico: company?.responsavel_tecnico?.trim() || 'Rogério Delfrate',
      crea_responsavel: company?.crea_responsavel?.trim() || 'CREA-SP 5069874521',
    },
  })

  // Criar Blob tipado application/pdf com ArrayBuffer desacoplado
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer

  return new Blob([arrayBuffer], { type: 'application/pdf' })
}
