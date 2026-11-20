/**
 * GERADOR NATIVO do layout Protege — Cobertura (v0.0.717)
 *
 * Constrói o .docx DO ZERO (sem modelo externo): monta word/document.xml
 * programaticamente com os textos fixos copiados BYTE A BYTE do dump real do
 * modelo (scripts/cobertura-dumps/cobertura-protege-aa440-document.xml) e
 * preenche os dados variáveis com:
 *  - dados da COBERTURA (cliente, nº, itens, condições — v0.0.689);
 *  - dados da EMPRESA PARCEIRA (formulário Configurações → Empresa:
 *    nome, contato, CNPJ, endereço, logomarca e assinatura).
 *
 * Logomarca/assinatura: data URLs decodificadas DIRETO via atob
 * (dataUrlParaBytes — fetch(data:) FALHA, método validado da Carta de Isenção).
 */
import JSZip from 'jszip'
import {
  ASSINATURA_EMU_H_MAX,
  LOGOMARCA_EMU_W_MAX,
  caixaImagemEmu,
  dataUrlParaBytes,
} from '@/services/coberturaImagens'
import type { CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'
import { nomeArquivoCobertura, getCoberturaParceiro } from '@/services/coberturaParceiros'

// ---------------------------------------------------------------------------
// Formatação (mesmas regras do gerador fill-in-place anterior — v0.0.714)
// ---------------------------------------------------------------------------

/** Arredonda para centavos. */
export function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** Data ISO (aaaa-mm-dd) → dd/mm/aaaa; já em dd/mm/aaaa passa direto. */
export function fmtDataEmissao(iso: string): string {
  if (!iso) return ''
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso)) return iso
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

/** Monetário pt-BR sem prefixo (ex.: 1.089,90). */
export function fmtMoeda(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(v))
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Quantidade pt-BR (inteiro sem decimais; se tiver, mostra com vírgula). */
function fmtQtd(qtd: number): string {
  const r = round2(qtd)
  return Number.isInteger(r) ? String(r) : String(r).replace('.', ',')
}

// ---------------------------------------------------------------------------
// DTOs rígidos (mesmos do gerador anterior — coberturaDadosProposta consome)
// ---------------------------------------------------------------------------

export interface CoberturaItemEntrada {
  descricao: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
}

export interface CoberturaDadosEntrada {
  clienteNome: string
  clienteEndereco: string
  clienteContato: string
  propostaRef: string
  numeroProposta: string
  dataEmissao: string
  itens: CoberturaItemEntrada[]
  totalGeral: number
  condicoesPagamento: string
  condicoesForma?: string
  condicoesValidade: string
}

export interface CoberturaDocxResultado {
  blob: Blob
  nomeArquivo: string
}

// ---------------------------------------------------------------------------
// Imagens do parceiro (atob — nunca fetch(data:))
// ---------------------------------------------------------------------------

export interface CoberturaImagemParceiro {
  rid: string
  /** Caminho dentro do zip, ex.: word/media/image1.png */
  caminho: string
  bytes: Uint8Array
  mime: string
  extensao: string
}

const RID_LOGO = 'rIdImg1'
const RID_ASSINATURA = 'rIdImg2'

/**
 * Prepara as imagens do PARCEIRO (logomarca + assinatura) para embutir.
 * Data URL decodificada via atob; inválida/vazia → imagem simplesmente não
 * entra (fallback seguro, nada quebra).
 */
export function prepararImagensParceiro(parc?: CoberturaDadosParceiro): CoberturaImagemParceiro[] {
  const imagens: CoberturaImagemParceiro[] = []
  const logo = dataUrlParaBytes(parc?.logomarcaUrl || '')
  if (logo) {
    imagens.push({
      rid: RID_LOGO,
      caminho: 'word/media/image1.png',
      bytes: logo,
      mime: 'image/png',
      extensao: 'png',
    })
  }
  const assinatura = dataUrlParaBytes(parc?.assinaturaUrl || '')
  if (assinatura) {
    imagens.push({
      rid: RID_ASSINATURA,
      caminho: 'word/media/image2.png',
      bytes: assinatura,
      mime: 'image/png',
      extensao: 'png',
    })
  }
  return imagens
}

// ---------------------------------------------------------------------------
// Montagem do word/document.xml
// ---------------------------------------------------------------------------

const R = (texto: string, o: { bold?: boolean; sz?: number; cor?: string } = {}): string => {
  const props = [
    o.bold ? '<w:b/>' : '',
    o.cor ? `<w:color w:val="${o.cor}"/>` : '',
    o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '',
  ]
    .filter(Boolean)
    .join('')
  const rPr = props ? `<w:rPr>${props}</w:rPr>` : ''
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(texto)}</w:t></w:r>`
}

const P = (
  conteudo: string,
  o: { jc?: 'center'; ind173?: boolean; after0?: boolean } = {},
): string => {
  const pPr = `<w:pPr>${o.after0 ? '<w:spacing w:after="0"/>' : ''}${
    o.ind173 ? '<w:ind w:left="173"/>' : ''
  }${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>`
  return `<w:p>${pPr}${conteudo}</w:p>`
}

/** Parágrafo vazio com a mesma marcação do corpo do dump (Numerada/ind 173). */
const PVAZIA = '<w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="173"/></w:pPr></w:p>'

/** Título "Proposta Comercial  N° " (byte a byte do dump) com cara de Título 1. */
function tituloProposta(numeroProposta: string): string {
  return P(
    R(`Proposta Comercial  N° ${numeroProposta || '—'}`, {
      bold: true,
      sz: 32,
      cor: '2E74B5',
    }),
  )
}

const BORDAS_TABELA =
  '<w:tblBorders>' +
  '<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '</w:tblBorders>'

/** Grade da tabela de itens, byte a byte do dump (4925/1072/1417/1418, ind 173). */
const COLS_LARG = [4925, 1072, 1417, 1418]

function celula(
  largura: number,
  texto: string,
  o: { centro?: boolean; bold?: boolean } = {},
): string {
  const pPr = `<w:pPr><w:spacing w:after="0"/>${o.centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>`
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr><w:p>${pPr}${R(
    texto,
    o,
  )}</w:p></w:tc>`
}

function celulaVazia(largura: number, centro = false): string {
  const pPr = `<w:pPr><w:spacing w:after="0"/>${centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>`
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr><w:p>${pPr}</w:p></w:tc>`
}

function tabelaItens(itens: CoberturaItemEntrada[], totalGeral: number): string {
  const linhas: string[] = []
  // Cabeçalho — textos byte a byte do dump: Descrição / Qde / Valor Unit / Valor Total
  linhas.push(
    '<w:tr>' +
      celula(COLS_LARG[0], 'Descrição', { centro: true, bold: true }) +
      celula(COLS_LARG[1], 'Qde', { centro: true, bold: true }) +
      celula(COLS_LARG[2], 'Valor Unit', { bold: true }) +
      celula(COLS_LARG[3], 'Valor Total', { bold: true }) +
      '</w:tr>',
  )
  for (const item of itens) {
    linhas.push(
      '<w:tr>' +
        celula(COLS_LARG[0], item.descricao || '—') +
        celula(COLS_LARG[1], fmtQtd(item.quantidade), { centro: true }) +
        celula(COLS_LARG[2], fmtMoeda(item.preco_unitario)) +
        celula(COLS_LARG[3], fmtMoeda(item.subtotal)) +
        '</w:tr>',
    )
  }
  // Linha de total (o dump não traz total — espaço em branco preenchido pelo gerador)
  linhas.push(
    '<w:tr>' +
      celula(COLS_LARG[0], 'Valor Total', { bold: true }) +
      celulaVazia(COLS_LARG[1], true) +
      celulaVazia(COLS_LARG[2], true) +
      celula(COLS_LARG[3], fmtMoeda(totalGeral), { bold: true }) +
      '</w:tr>',
  )
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblInd w:w="173" w:type="dxa"/>' +
    BORDAS_TABELA +
    '</w:tblPr><w:tblGrid>' +
    COLS_LARG.map((w) => `<w:gridCol w:w="${w}"/>`).join('') +
    '</w:tblGrid>' +
    linhas.join('') +
    '</w:tbl>'
  )
}

/** <w:drawing> inline de um PNG embutido (mesma estrutura do dump, r:embed). */
function drawingPng(rid: string, cx: number, cy: number, docId: number): string {
  return (
    '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docId}" name="Imagem ${docId}"/>` +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>' +
    '</wp:cNvGraphicFramePr>' +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:nvPicPr><pic:cNvPr id="${docId}" name=""/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
    '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
  )
}

/**
 * Monta o document.xml do layout Protege. Exportado para o teste de âncoras
 * validar os textos fixos contra o dump gravado do modelo real.
 */
export function montarDocumentXmlCoberturaProtege(
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
  imagens: CoberturaImagemParceiro[],
  parceiro?: CoberturaDadosParceiro,
): string {
  const parceiroDef: CoberturaDadosParceiro = parceiro ?? {
    nome: '',
    endereco: '',
    cnpj: '',
    contato: '',
    assinaturaUrl: '',
    logomarcaUrl: '',
  }
  const logo = imagens.find((i) => i.rid === RID_LOGO)
  const assinatura = imagens.find((i) => i.rid === RID_ASSINATURA)
  const logoCaixa = logo
    ? caixaImagemEmu(logo.bytes, LOGOMARCA_EMU_W_MAX, ASSINATURA_EMU_H_MAX)
    : null
  // Assinatura (v0.0.723): 50% maior que antes, mantendo 1 página.
  const assCaixa = assinatura
    ? caixaImagemEmu(
        assinatura.bytes,
        Math.round(LOGOMARCA_EMU_W_MAX * 1.5),
        Math.round(ASSINATURA_EMU_H_MAX * 1.5),
      )
    : null

  const partes: string[] = []
  // Cabeçalho (v0.0.723): LOGOMARCA no topo e, ABAIXO dela, nome, CNPJ e
  // endereço da parceira (dados do formulário Configurações → Empresa), com
  // espaçamento vertical maior antes do título da proposta.
  if (logo && logoCaixa) {
    partes.push(P(drawingPng(logo.rid, logoCaixa.cx, logoCaixa.cy, 1), { jc: 'center' }))
  }
  if (parceiroDef.nome)
    partes.push(P(R(parceiroDef.nome, { bold: true }), { jc: 'center', after0: true }))
  if (parceiroDef.cnpj)
    partes.push(P(R(`CNPJ: ${parceiroDef.cnpj}`), { jc: 'center', after0: true }))
  if (parceiroDef.endereco) partes.push(P(R(parceiroDef.endereco), { jc: 'center', after0: true }))
  partes.push(PVAZIA, PVAZIA)
  partes.push(tituloProposta(numeroProposta))

  partes.push(P(R(`Cliente: ${dados.clienteNome || '—'}`), { ind173: true, after0: true }))
  partes.push(P(R(`Endereço: ${dados.clienteEndereco || '—'}`), { ind173: true, after0: true }))
  partes.push(P(R(`Contato: ${dados.clienteContato || '—'}`), { ind173: true, after0: true }))
  partes.push(P(R(`Assunto: ${dados.propostaRef || '—'}`), { ind173: true, after0: true }))
  partes.push(PVAZIA)

  partes.push(tabelaItens(dados.itens, dados.totalGeral))

  partes.push(P(R(`Pagamento: ${dados.condicoesPagamento || '—'}`), { ind173: true, after0: true }))
  partes.push(
    P(R(`Forma de Pagamento: ${dados.condicoesForma || '—'}`), { ind173: true, after0: true }),
  )
  partes.push(P(R(`Validade da Proposta: ${dados.condicoesValidade || '—'}`), { ind173: true }))

  // Data de emissão (dd/mm/aaaa — nunca ISO), antes do bloco de assinatura.
  partes.push(
    P(R(`Data de emissão: ${fmtDataEmissao(dados.dataEmissao) || '—'}`), { ind173: true }),
  )

  partes.push(PVAZIA, PVAZIA)

  // Bloco do PARCEIRO (formulário Configurações → Empresa): assinatura, nome
  // do responsável, cargo, NOME DA EMPRESA PARCEIRA (nunca o nome da RD —
  // v0.0.723), CNPJ e endereço. Contato (e-mail) continua do formulário.
  if (assinatura && assCaixa) {
    partes.push(P(drawingPng(assinatura.rid, assCaixa.cx, assCaixa.cy, 2)))
  }
  if (parceiroDef) {
    const nomeResponsavel = parceiroDef.contato.split(' — ')[0] || '—'
    partes.push(P(R(nomeResponsavel), { after0: true }))
    partes.push(P(R(parceiroDef.cargo || 'Depto Comercial'), { after0: true }))
    if (parceiroDef.nome) partes.push(P(R(parceiroDef.nome), { after0: true }))
    if (parceiroDef.cnpj) partes.push(P(R(`CNPJ: ${parceiroDef.cnpj}`), { after0: true }))
    if (parceiroDef.endereco) partes.push(P(R(parceiroDef.endereco), { after0: true }))
    const contatoInfo = parceiroDef.contato.split(' — ').slice(1).join(' — ')
    if (contatoInfo) partes.push(P(R(contatoInfo), { after0: true }))
  }

  // sectPr — A4 e margens byte a byte do dump (pgSz 11906×16838, top 3600).
  partes.push(
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838" w:code="9"/>' +
      '<w:pgMar w:top="3600" w:right="1080" w:bottom="720" w:left="1080" ' +
      'w:header="720" w:footer="720" w:gutter="0"/>' +
      '<w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>',
  )

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document ' +
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' +
    partes.join('') +
    '</w:body></w:document>'
  )
}

// ---------------------------------------------------------------------------
// Geração do .docx (zip mínimo, todos os membros gerados aqui)
// ---------------------------------------------------------------------------

function contentTypesXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>'
  )
}

function relsRaiz(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>'
  )
}

function relsDocument(imagens: CoberturaImagemParceiro[]): string {
  const rels = imagens
    .map(
      (im) =>
        `<Relationship Id="${im.rid}" ` +
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" ' +
        `Target="media/${im.caminho.split('/').pop()}"/>`,
    )
    .join('')
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
  )
}

/** Gera o .docx do layout Protege nativamente (dados da cobertura + parceiro). */
export async function gerarCoberturaProtegeDocx(
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
  parceiro?: CoberturaDadosParceiro,
): Promise<CoberturaDocxResultado> {
  const imagens = prepararImagensParceiro(parceiro)
  const zip = new JSZip()
  zip.file('[Content_Types].xml', contentTypesXml())
  zip.file('_rels/.rels', relsRaiz())
  zip.file(
    'word/document.xml',
    montarDocumentXmlCoberturaProtege(numeroProposta, dados, imagens, parceiro),
  )
  zip.file('word/_rels/document.xml.rels', relsDocument(imagens))
  for (const im of imagens) zip.file(im.caminho, im.bytes)

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
  return {
    blob,
    nomeArquivo: nomeArquivoCobertura(getCoberturaParceiro('protege'), numeroProposta),
  }
}
