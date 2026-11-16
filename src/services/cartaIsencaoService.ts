import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage, PDFImage } from 'pdf-lib'
import pb from '@/lib/pocketbase/client'
import type { CustomerModel, CompanySettingsModel, InvoiceModel } from '@/types/erp'
import { loadCompanyLogoForPdf } from '@/services/proposalPdfExport'
import { sanitizeWinAnsiText, wrapTextByFont } from '@/services/contractPdfExport'

export interface CartaIsencaoOptions {
  invoice?: InvoiceModel | null
  client?: CustomerModel | null
  company?: CompanySettingsModel | null
  nomeCliente?: string
  dataEmissao?: string | Date | null
}

/**
 * Verifica se um cliente ou objeto com classificação fiscal pertence à categoria
 * "Órgão Público sem Retenção" (ou regime tomador 'orgao_publico_sem_retencao').
 */
export function isClienteOrgaoPublicoSemRetencao(client?: Partial<CustomerModel> | null): boolean {
  if (!client) return false
  const classif = (client.classificacao || '').trim().toLowerCase()
  const regime = (client.regime_tributario_tomador || '').trim().toLowerCase()
  return (
    classif === 'órgão público sem retenção' ||
    classif === 'orgao publico sem retencao' ||
    regime === 'orgao_publico_sem_retencao'
  )
}

/**
 * Verifica se uma fatura é elegível para exibição do botão da Carta de Isenção:
 * 1. O cliente vinculado (via expand ou objeto) é "Órgão Público sem Retenção".
 * 2. A fatura contempla prestação de serviços (tipo === 'servico', valor_servicos > 0, ou fatura mista).
 */
// Guarda de emissão autorizada (v0.0.653, regra do usuário verbatim): a Carta de
// Isenção só pode ser gerada DEPOIS da confirmação e autorização da nota de
// SERVIÇO. Nota de PRODUTO nunca gera carta. Reproduz a tabela de status
// autorizados do motor fiscal (nfe_consultar / emit): NFS-e não rejeitada, não
// cancelada, com número no provedor = autorizada.
const STATUS_NAO_AUTORIZADOS = [
  'rascunho',
  'pendente',
  'aguardando emissão',
  'aguardando emissao',
  'aguardando nfe',
  'aguardando nfse',
  'erro na emissão',
  'erro na emissao',
  'erro na transmissão',
  'erro na transmissao',
  'rejeitada',
  'rejeitado',
  'cancelada',
  'cancelado',
  'cancelamento solicitado',
]

export function isNotaServicoAutorizada(invoice?: InvoiceModel | null): boolean {
  if (!invoice) return false
  // Regra do usuário: nota de PRODUTO nunca gera carta (nem fatura mista).
  if (invoice.tipo === 'produto') return false
  if (Number(invoice.valor_servicos || 0) <= 0) return false
  // Sem número no provedor não existe nota autorizada (nem protocolo em curso).
  const refProvedor = String(invoice.numero_provedor || '').trim()
  if (!refProvedor) return false
  const st = String(invoice.status || '')
    .trim()
    .toLowerCase()
  if (STATUS_NAO_AUTORIZADOS.includes(st)) return false
  return true
}

export function isCartaIsencaoApplicable(
  invoice?: InvoiceModel | null,
  clientOverride?: CustomerModel | null,
): boolean {
  if (!invoice) return false
  const client = clientOverride || invoice.expand?.cliente || null
  if (!isClienteOrgaoPublicoSemRetencao(client)) return false
  // Guarda v0.0.653: somente nota de SERVIÇO AUTORIZADA gera a carta.
  return isNotaServicoAutorizada(invoice)
}

const PALETTE = {
  navyDark: rgb(0.06, 0.09, 0.16), // #0f172a
  navyPrimary: rgb(0.12, 0.23, 0.54), // #1e3a8a
  amber: rgb(0.96, 0.62, 0.04), // #f59e0b
  slateDark: rgb(0.12, 0.16, 0.22), // #1f2937
  slateMuted: rgb(0.35, 0.4, 0.5),
  slateBorder: rgb(0.8, 0.84, 0.88),
  slateLine: rgb(0.2, 0.25, 0.3),
  white: rgb(1, 1, 1),
}

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/**
 * Converte data para string por extenso no padrão do modelo:
 * "São Paulo, [dia] de [Mês] de [ano]" — mês por extenso (ex.: "Junho"),
 * exatamente como no gabarito ("São Paulo,19 de Junho de 2026").
 */
export function formatDataExtensoSaoPaulo(dateVal?: string | Date | null): string {
  let d = new Date()
  if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
    d = dateVal
  } else if (typeof dateVal === 'string' && dateVal.trim()) {
    // Trata YYYY-MM-DD ou ISO
    const clean = dateVal.trim()
    if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
      const [yearStr, monthStr, dayStr] = clean.slice(0, 10).split('-')
      const year = parseInt(yearStr, 10)
      const month = parseInt(monthStr, 10) - 1
      const day = parseInt(dayStr, 10)
      const mesNome = MESES_PT[month] || MESES_PT[0]
      return `São Paulo, ${day} de ${mesNome} de ${year}`
    }
    const parsed = new Date(clean)
    if (!isNaN(parsed.getTime())) {
      d = parsed
    }
  }

  // Fuso horário São Paulo
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(d)

  const day = parts.find((p) => p.type === 'day')?.value || String(d.getDate())
  const monthIdx = (parseInt(parts.find((p) => p.type === 'month')?.value || '1', 10) - 1) % 12
  const year = parts.find((p) => p.type === 'year')?.value || String(d.getFullYear())
  const mesNome = MESES_PT[monthIdx] || MESES_PT[0]

  return `São Paulo, ${day} de ${mesNome} de ${year}`
}

/**
 * Fonte ÚNICA de dados/textos da Carta de Isenção (espelhada pela rota de prova no
 * backend: GET /backend/v1/fiscal/simulate-carta-isencao). Nenhum dado do tomador é
 * fixo: nome/razão social, CNPJ, endereço e município vêm SEMPRE do cadastro do
 * cliente; número da nota vem da fatura; a data é a da emissão (ou a corrente).
 * FIEL AO GABARITO do usuário ("CARTA DE ISENÇÃO Escolas"): único texto variável é
 * o nome da escola (tomador); data é a da emissão. Assinaturas constantes.
 */
export interface CartaIsencaoTextoInput {
  invoice?: { numero?: string; numero_provedor?: string; cliente_nome?: string } | null
  client?: Partial<CustomerModel> | null
  company?: Partial<CompanySettingsModel> | null
  nomeCliente?: string
  dataEmissao?: string | Date | null
}

export interface CartaIsencaoTexto {
  dataExtenso: string
  titulo: string
  subtitulo: string
  destinatarioIntro: string
  nomeTomador: string
  documentoTomador: string
  enderecoTomador: string
  paragrafo1: string
  paragrafo2: string
  rodape: string
  assinatura1Nome: string
  assinatura1Cnpj: string
  assinatura2Nome: string
  assinatura2Responsavel: string
  rodapeContabilidade: string[]
}

// Rodapé do bloco contábil — linhas constantes do modelo oficial assinado
// (gabarito "CARTA DE ISENÇÃO Escolas"): dados da contabilidade assinante.
const RODAPE_CONTABILIDADE_MODELO = [
  'NOBILIS ASSESSORIA CONTABIL S/S LTDA',
  'CNPJ: 08.268.102/0001-02 CRC: 2SP024268',
  'Endereço: Av. Jabaquara, 99 – conj.25, Mirandópolis – São Paulo - SP',
  'Tel.: (11) 5594-1832 / (11) 5583-2800',
]

// Dados do EMITENTE conforme o modelo oficial assinado (RD Engenharia) — são dados
// constantes da própria emitente (não variam entre tomadores).
const EMITENTE_MODELO = {
  nome: 'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA',
  cnpj: '34.324.237/0001-40',
  endereco: 'R ANTONIO DE SOUZA CAMPOS, 22 SALA 3',
}

const SIGNATARIOS_MODELO = {
  empresaCnpjLinha: 'CNPJ: 34.324.237/0001-40',
  contabilidade: 'NOBILIS ASSESSORIA CONTÁBIL',
  contador: 'ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5',
}

/** Endereço completo do tomador a partir do cadastro (logradouro, nº, complemento, bairro, cidade/UF, CEP). */
export function formatEnderecoCliente(client?: Partial<CustomerModel> | null): string {
  if (!client) return ''
  const partes: string[] = []
  const logradouro = [client.logradouro?.trim(), client.numero?.trim()].filter(Boolean).join(', ')
  if (logradouro) partes.push(logradouro)
  if (client.complemento?.trim()) partes.push(client.complemento.trim())
  if (client.bairro?.trim()) partes.push(client.bairro.trim())
  const cidadeUf = [client.cidade?.trim(), client.uf?.trim()].filter(Boolean).join('/')
  if (cidadeUf) partes.push(cidadeUf)
  if (client.cep?.trim()) partes.push(`CEP: ${client.cep.trim()}`)
  return partes.join(' - ')
}

export function buildCartaIsencaoTexto(input: CartaIsencaoTextoInput): CartaIsencaoTexto {
  const nomeTomador =
    input.nomeCliente?.trim() ||
    input.client?.nome_razao?.trim() ||
    input.invoice?.cliente_nome?.trim() ||
    ''

  const docLimpo = (input.client?.documento || '').trim()
  const documentoTomador = docLimpo
    ? docLimpo.replace(/\D/g, '').length === 11
      ? `CPF: ${docLimpo}`
      : `CNPJ: ${docLimpo}`
    : ''

  const paragrafo1 =
    `${EMITENTE_MODELO.nome}, com sede ${EMITENTE_MODELO.endereco}, inscrita sob o CNPJ ${EMITENTE_MODELO.cnpj} DECLARA à ${nomeTomador}, ` +
    `para fins de não retenção de 11% (onze por cento) do valor bruto da nota fiscal ou fatura de prestação de serviços, ` +
    `a que se refere o artigo 31 da Lei nº 8.212 de 1991, com redação dada pela Lei nº 11.933 de 2009, que é regularmente inscrita no ` +
    `Regime Especial Unificado de Arrecadação de Tributos e Contribuições devidos pelas Microempresas e Empresas de Pequeno Porte – Simples Nacional, ` +
    `de que trata o art. 12 da Lei Complementar nº 123, de 14 de dezembro de 2006, não sendo tributada na forma do Anexo IV da referida Lei e sim pelo ANEXO III.`

  // Grafia 100% fiel ao gabarito: "sem prejuízo do disposto NO art. 32" (antes "do").
  const paragrafo2 =
    'O signatário é representante legal desta empresa, assumindo o compromisso de informar à pessoa jurídica pagadora, imediatamente, ' +
    'eventual desenquadramento da presente situação e está ciente de que a falsidade na prestação destas informações, sem prejuízo do ' +
    'disposto no art. 32 da Lei nº 9.430, de 1996, o sujeitará, juntamente com as demais pessoas que para ela concorrem às penalidades ' +
    'previstas na legislação criminal e tributária, relativas à falsidade ideológica (art. 299 do Código Penal) e ao crime contra ordem ' +
    'tributária (art. 1º da Lei nº 8.137, de 27 de dezembro de 1990).'

  // Rodapé: o gabarito não tem texto extra de conformidade nem nº de fatura —
  // mantém apenas as assinaturas e a identificação da contabilidade. Campo
  // preservado vazio para compatibilidade com o PDF builder existente.
  const rodape = ''

  return {
    dataExtenso: formatDataExtensoSaoPaulo(input.dataEmissao),
    titulo: 'CARTA DE ISENÇÃO',
    subtitulo: '',
    destinatarioIntro: 'Ilmo.',
    nomeTomador,
    documentoTomador,
    enderecoTomador: formatEnderecoCliente(input.client),
    paragrafo1,
    paragrafo2,
    rodape,
    assinatura1Nome: EMITENTE_MODELO.nome,
    assinatura1Cnpj: SIGNATARIOS_MODELO.empresaCnpjLinha,
    assinatura2Nome: SIGNATARIOS_MODELO.contabilidade,
    assinatura2Responsavel: SIGNATARIOS_MODELO.contador,
    rodapeContabilidade: RODAPE_CONTABILIDADE_MODELO,
  }
}

/**
 * Construtor em pdf-lib para a Carta de Isenção Oficial (Órgão Público sem Retenção).
 * Reproduz o modelo exato do documento oficial assinado (DOCX anexado).
 */
export class CartaIsencaoPdfBuilder {
  private pdfDoc!: PDFDocument
  private fontRegular!: PDFFont
  private fontBold!: PDFFont

  private margin = 46 // Margens elegantes para documento oficial
  private pageWidth = 595.28 // A4 width pt
  private pageHeight = 841.89 // A4 height pt
  private contentWidth = 595.28 - 46 * 2 // 503.28 pt

  public async build(options: CartaIsencaoOptions): Promise<Uint8Array> {
    this.pdfDoc = await PDFDocument.create()
    this.fontRegular = await this.pdfDoc.embedFont(StandardFonts.Helvetica)
    this.fontBold = await this.pdfDoc.embedFont(StandardFonts.HelveticaBold)

    const nomeClienteEfetivo =
      options.nomeCliente?.trim() ||
      options.client?.nome_razao?.trim() ||
      options.invoice?.cliente_nome?.trim() ||
      '—'

    // Fonte ÚNICA de textos da carta (espelhada pela rota de prova no backend):
    // nenhum dado do tomador fixo no template; data = data de emissão.
    const texto = buildCartaIsencaoTexto({
      invoice: options.invoice
        ? { numero: options.invoice.numero, numero_provedor: options.invoice.numero_provedor }
        : null,
      client: options.client,
      company: options.company,
      nomeCliente: options.nomeCliente,
      dataEmissao: options.dataEmissao,
    })

    // Carregar logo oficial da empresa
    let embeddedLogo: PDFImage | null = null
    try {
      const logoData = await loadCompanyLogoForPdf(options.company?.logo_url)
      if (logoData && logoData.jpegBytes && logoData.jpegBytes.length > 0) {
        embeddedLogo = await this.pdfDoc.embedJpg(logoData.jpegBytes)
      }
    } catch (err) {
      console.warn('[CartaIsencaoPdfBuilder] Falha ao carregar logo da empresa:', err)
    }

    const page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight])
    let curY = this.pageHeight - this.margin

    // =========================================================================
    // 1. CABEÇALHO INSTITUCIONAL COM LOGO OFICIAL
    // =========================================================================
    const logoBoxWidth = 140
    const logoBoxHeight = 50

    if (embeddedLogo) {
      const imgW = embeddedLogo.width
      const imgH = embeddedLogo.height
      const aspect = imgW / imgH
      let drawW = logoBoxWidth
      let drawH = logoBoxHeight
      if (aspect >= logoBoxWidth / logoBoxHeight) {
        drawH = logoBoxWidth / aspect
      } else {
        drawW = logoBoxHeight * aspect
      }
      const logoX = this.margin
      const logoY = curY - drawH
      page.drawImage(embeddedLogo, {
        x: logoX,
        y: logoY,
        width: drawW,
        height: drawH,
      })
    } else {
      // Fallback elegante com insígnia institucional
      page.drawRectangle({
        x: this.margin,
        y: curY - 40,
        width: 140,
        height: 38,
        color: PALETTE.navyPrimary,
      })
      page.drawText('RD ENGENHARIA', {
        x: this.margin + 12,
        y: curY - 24,
        size: 11,
        font: this.fontBold,
        color: PALETTE.white,
      })
      page.drawRectangle({
        x: this.margin,
        y: curY - 40,
        width: 140,
        height: 3,
        color: PALETTE.amber,
      })
    }

    // Título no canto direito do cabeçalho
    const titleText = texto.titulo
    const titleW = this.fontBold.widthOfTextAtSize(titleText, 11)
    page.drawText(titleText, {
      x: this.margin + this.contentWidth - titleW,
      y: curY - 20,
      size: 11,
      font: this.fontBold,
      color: PALETTE.navyDark,
    })

    const subTitleText = texto.subtitulo
    const subTitleW = this.fontRegular.widthOfTextAtSize(subTitleText, 8.5)
    page.drawText(subTitleText, {
      x: this.margin + this.contentWidth - subTitleW,
      y: curY - 33,
      size: 8.5,
      font: this.fontRegular,
      color: PALETTE.slateMuted,
    })

    curY -= 65

    // Linha divisória sutil abaixo do cabeçalho
    page.drawLine({
      start: { x: this.margin, y: curY },
      end: { x: this.margin + this.contentWidth, y: curY },
      thickness: 1,
      color: PALETTE.slateBorder,
    })

    curY -= 32

    // =========================================================================
    // 2. DESTINATÁRIO (ILMO. & NOME DO CLIENTE)
    // =========================================================================
    page.drawText(texto.destinatarioIntro, {
      x: this.margin,
      y: curY,
      size: 11,
      font: this.fontRegular,
      color: PALETTE.slateDark,
    })
    curY -= 18

    // Nome da escola/órgão em destaque (negrito)
    page.drawText(sanitizeWinAnsiText(nomeClienteEfetivo), {
      x: this.margin,
      y: curY,
      size: 11.5,
      font: this.fontBold,
      color: PALETTE.navyDark,
    })
    curY -= 18

    // CNPJ e endereço do tomador — SEMPRE do cadastro do cliente (dinâmico)
    if (texto.documentoTomador) {
      page.drawText(sanitizeWinAnsiText(texto.documentoTomador), {
        x: this.margin,
        y: curY,
        size: 10,
        font: this.fontRegular,
        color: PALETTE.slateDark,
      })
      curY -= 15
    }
    const enderecoTomador = texto.enderecoTomador
    if (enderecoTomador) {
      const linhasEnd = wrapTextByFont(enderecoTomador, this.contentWidth, this.fontRegular, 10)
      for (const linha of linhasEnd) {
        page.drawText(sanitizeWinAnsiText(linha), {
          x: this.margin,
          y: curY,
          size: 10,
          font: this.fontRegular,
          color: PALETTE.slateDark,
        })
        curY -= 14
      }
    }
    curY -= 16

    // =========================================================================
    // 3. PRIMEIRO PARÁGRAFO DECLARATÓRIO (VERBATIM CONFORME MODELO ASSINADO)
    // Nota: referência legal corrigida para a redação oficial ("Lei nº 11.933 de 2009")
    // =========================================================================
    // Montagem das partes:
    // Parte 1 (Regular): "R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA, com sede R ANTONIO DE SOUZA CAMPOS, 22 SALA 3, inscrita sob o CNPJ 34.324.237/0001-40 DECLARA à "
    // Parte 2 (Bold): "[NOME DO CLIENTE]"
    // Parte 3 (Regular): ", para fins de não retenção de 11% (onze por cento) do valor bruto da nota fiscal ou fatura de prestação de serviços, a que se refere o artigo 31 da Lei nº 8.212 de 1991, com redação dada pela Lei nº 11.933 de 2009, que é regularmente inscrita no Regime Especial Unificado de Arrecadação de Tributos e Contribuições devidos pelas Microempresas e Empresas de Pequeno Porte – Simples Nacional, de que trata o art. 12 da Lei Complementar nº 123, de 14 de dezembro de 2006, não sendo tributada na forma do Anexo IV da referida Lei e sim pelo ANEXO III."
    const corpoParagrafo1 = texto.paragrafo1

    const linhasP1 = wrapTextByFont(corpoParagrafo1, this.contentWidth, this.fontRegular, 10.5)
    for (const linha of linhasP1) {
      page.drawText(sanitizeWinAnsiText(linha), {
        x: this.margin,
        y: curY,
        size: 10.5,
        font: this.fontRegular,
        color: PALETTE.slateDark,
        lineHeight: 16,
      })
      curY -= 17.5
    }

    curY -= 16

    // =========================================================================
    // 4. SEGUNDO PARÁGRAFO: RESPONSABILIDADE LEGAL & PENALIDADES (VERBATIM)
    // =========================================================================
    const corpoParagrafo2 = texto.paragrafo2

    const linhasP2 = wrapTextByFont(corpoParagrafo2, this.contentWidth, this.fontRegular, 10.5)
    for (const linha of linhasP2) {
      page.drawText(sanitizeWinAnsiText(linha), {
        x: this.margin,
        y: curY,
        size: 10.5,
        font: this.fontRegular,
        color: PALETTE.slateDark,
        lineHeight: 16,
      })
      curY -= 17.5
    }

    curY -= 28

    // =========================================================================
    // 5. DATA POR EXTENSO
    // =========================================================================
    const dataExtenso = texto.dataExtenso
    page.drawText(sanitizeWinAnsiText(dataExtenso), {
      x: this.margin,
      y: curY,
      size: 10.5,
      font: this.fontBold,
      color: PALETTE.navyDark,
    })

    curY -= 48

    // =========================================================================
    // 6. DUAS LINHAS DE ASSINATURA EM BRANCO (VERBATIM CONFORME MODELO IMPRESSO)
    // Assinatura 1: R.D.E. DE ALMEIDA ENGENHARIA & SEGURANÇA
    // Assinatura 2: NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES MOREIRA
    // =========================================================================
    const lineWidth = 340
    const lineX = this.margin + (this.contentWidth - lineWidth) / 2

    // Linha 1: Empresa
    page.drawLine({
      start: { x: lineX, y: curY },
      end: { x: lineX + lineWidth, y: curY },
      thickness: 0.8,
      color: PALETTE.slateLine,
    })
    curY -= 14

    const sign1Line1 = texto.assinatura1Nome
    const sign1Line1W = this.fontBold.widthOfTextAtSize(sign1Line1, 10)
    page.drawText(sign1Line1, {
      x: lineX + (lineWidth - sign1Line1W) / 2,
      y: curY,
      size: 10,
      font: this.fontBold,
      color: PALETTE.navyDark,
    })
    curY -= 13

    // CNPJ original com grafia preservada do modelo
    const sign1Line2 = texto.assinatura1Cnpj
    const sign1Line2W = this.fontBold.widthOfTextAtSize(sign1Line2, 9.5)
    page.drawText(sign1Line2, {
      x: lineX + (lineWidth - sign1Line2W) / 2,
      y: curY,
      size: 9.5,
      font: this.fontBold,
      color: PALETTE.slateDark,
    })

    curY -= 52

    // Linha 2: Contador
    page.drawLine({
      start: { x: lineX, y: curY },
      end: { x: lineX + lineWidth, y: curY },
      thickness: 0.8,
      color: PALETTE.slateLine,
    })
    curY -= 14

    const sign2Line1 = texto.assinatura2Nome
    const sign2Line1W = this.fontBold.widthOfTextAtSize(sign2Line1, 10)
    page.drawText(sign2Line1, {
      x: lineX + (lineWidth - sign2Line1W) / 2,
      y: curY,
      size: 10,
      font: this.fontBold,
      color: PALETTE.navyDark,
    })
    curY -= 13

    const sign2Line2 = texto.assinatura2Responsavel
    const sign2Line2W = this.fontBold.widthOfTextAtSize(sign2Line2, 9.5)
    page.drawText(sanitizeWinAnsiText(sign2Line2), {
      x: lineX + (lineWidth - sign2Line2W) / 2,
      y: curY,
      size: 9.5,
      font: this.fontBold,
      color: PALETTE.slateDark,
    })

    // Rodapé do bloco contábil — linhas constantes do gabarito (dados da NOBILIS),
    // sem assinatura própria: identificação abaixo do contador.
    curY -= 20
    for (const linha of texto.rodapeContabilidade) {
      page.drawText(sanitizeWinAnsiText(linha), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: PALETTE.slateDark,
      })
      curY -= 11
    }

    // =========================================================================
    // 7. RODAPÉ INSTITUCIONAL DISCRETO COM IDENTIFICAÇÃO DA FATURA / NFS-E
    // =========================================================================
    const footerY = 24
    page.drawLine({
      start: { x: this.margin, y: footerY + 12 },
      end: { x: this.margin + this.contentWidth, y: footerY + 12 },
      thickness: 0.5,
      color: PALETTE.slateBorder,
    })

    const refInfo = texto.rodape

    page.drawText(sanitizeWinAnsiText(refInfo), {
      x: this.margin,
      y: footerY,
      size: 7.5,
      font: this.fontRegular,
      color: PALETTE.slateMuted,
    })

    page.drawText('Página 1 de 1', {
      x: this.margin + this.contentWidth - 50,
      y: footerY,
      size: 7.5,
      font: this.fontRegular,
      color: PALETTE.slateMuted,
    })

    return await this.pdfDoc.save()
  }
}

/**
 * Carrega dependências (cliente e configurações da empresa) e gera o Blob PDF da Carta de Isenção.
 */
export async function generateCartaIsencaoPdfBlob(options: CartaIsencaoOptions): Promise<Blob> {
  let client = options.client || null
  let company = options.company || null

  try {
    if (!client && options.invoice?.cliente) {
      client = await pb
        .collection('customers')
        .getOne<CustomerModel>(options.invoice.cliente)
        .catch(() => null)
    }
  } catch (err) {
    console.warn('[cartaIsencaoService] Aviso ao carregar cliente:', err)
  }

  try {
    if (!company) {
      const compRes = await pb
        .collection('company_settings')
        .getFullList<CompanySettingsModel>({
          filter: 'singleton_key = "only"',
          $autoCancel: false,
        })
        .catch(() => [])
      if (compRes && compRes.length > 0) company = compRes[0]
    }
  } catch (err) {
    console.warn('[cartaIsencaoService] Aviso ao carregar configurações da empresa:', err)
  }

  const builder = new CartaIsencaoPdfBuilder()
  const bytes = await builder.build({
    invoice: options.invoice,
    client: client || options.client,
    company,
    nomeCliente: options.nomeCliente,
    dataEmissao: options.dataEmissao || options.invoice?.data_emissao || options.invoice?.created,
  })

  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
}

/**
 * Faz o download direto do PDF da Carta de Isenção no navegador.
 */
export async function downloadCartaIsencaoPdf(
  options: CartaIsencaoOptions,
  customFilename?: string,
): Promise<void> {
  const blob = await generateCartaIsencaoPdfBlob(options)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const baseName =
    customFilename ||
    `Carta_Isencao_${options.invoice?.numero || options.client?.nome_razao || 'Servicos'}.pdf`
  a.href = url
  a.download = baseName.replace(/[/\\?%*:|"<>]/g, '_')
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/**
 * Abre a Carta de Isenção diretamente em uma nova aba do navegador para visualização/impressão.
 */
export async function openCartaIsencaoPdfPreview(options: CartaIsencaoOptions): Promise<void> {
  const blob = await generateCartaIsencaoPdfBlob(options)
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank')
}
