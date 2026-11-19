/**
 * GERADOR NATIVO do layout READY ALARMES — Cobertura (v0.0.722)
 *
 * Mesmo molde do Protege (coberturaProtegeNativo.ts): monta o .docx DO ZERO
 * (sem modelo externo), com os textos fixos copiados BYTE A BYTE do dump real
 * do modelo Ready (scripts/cobertura-dumps/p-233-26-cobertura-ready-94a1b-*) e
 * os dados variáveis preenchidos com:
 *  - dados da COBERTURA (cliente, nº, itens, condições);
 *  - dados da EMPRESA PARCEIRA (formulário Configurações → Empresa:
 *    nome, CNPJ, endereço, contato, logomarca e assinatura).
 *
 * Regras herdadas do Protege: valor não resolvido mantém '—' (nunca
 * placeholder); imagens via dataUrlParaBytes (atob — fetch(data:) FALHA);
 * round2 POR ITEM; nenhum caminho lê .docx de modelo.
 */
import JSZip from 'jszip'
import {
  ASSINATURA_EMU_H_MAX,
  LOGOMARCA_EMU_W_MAX,
  caixaImagemEmu,
} from '@/services/coberturaImagens'
import type { CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'
import {
  escapeXml,
  fmtDataEmissao,
  fmtMoeda,
  prepararImagensParceiro,
  round2,
  type CoberturaDadosEntrada,
  type CoberturaDocxResultado,
  type CoberturaImagemParceiro,
  type CoberturaItemEntrada,
} from '@/services/coberturaProtegeNativo'
import { nomeArquivoCobertura, getCoberturaParceiro } from '@/services/coberturaParceiros'

// Textos fixos byte a byte do dump do modelo Ready (p-233-26).
export const READY_TEXTO_RAZAO_SOCIAL = 'READY SYSTEM-SISTEMAS DEALARMESE CAMERASLTDA'
export const READY_TEXTO_TITULO = 'PROPOSTA COMERCIAL'
export const READY_TEXTO_OBJETIVO = 'Objetivo'
export const READY_TEXTO_ITENS = 'Intens que constituem essa proposta'
export const READY_TEXTO_CONDICOES = 'Condições'
export const READY_TEXTO_PAGAMENTO = 'Pagamento: '
export const READY_TEXTO_EXECUCAO = 'Execução: '
export const READY_TEXTO_VALIDADE = 'Validade da Proposta: '
export const READY_TEXTO_DATA = 'Data: '
export const READY_COR_FAIXA = 'E00041'

const RID_LOGO = 'rIdReadyLogo'
const RID_ASSINATURA = 'rIdReadyAss'

function fmtQtd(qtd: number): string {
  const r = round2(qtd)
  return Number.isInteger(r) ? String(r) : String(r).replace('.', ',')
}

const R = (
  texto: string,
  o: { bold?: boolean; sz?: number; cor?: string; branco?: boolean } = {},
): string => {
  const props = [
    o.bold ? '<w:b/>' : '',
    o.cor ? `<w:color w:val="${o.cor}"/>` : '',
    o.branco ? '<w:color w:val="FFFFFF"/>' : '',
    o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '',
  ]
    .filter(Boolean)
    .join('')
  const rPr = props
    ? `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${props}</w:rPr>`
    : ''
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(texto)}</w:t></w:r>`
}

const P = (conteudo: string, o: { jc?: 'center'; after0?: boolean } = {}): string => {
  const pPr = `<w:pPr>${o.after0 ? '<w:spacing w:after="0"/>' : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>`
  return `<w:p>${pPr}${conteudo}</w:p>`
}

const PVAZIA = '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>'

const BORDAS_TABELA =
  '<w:tblBorders>' +
  '<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
  '</w:tblBorders>'

const COLS_LARG = [4925, 1072, 1417, 1418]

function celula(
  largura: number,
  texto: string,
  o: { centro?: boolean; bold?: boolean } = {},
): string {
  const pPr = `<w:pPr><w:spacing w:after="0"/>${o.centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>`
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr><w:p>${pPr}${R(texto, o)}</w:p></w:tc>`
}

function celulaVazia(largura: number, centro = false): string {
  const pPr = `<w:pPr><w:spacing w:after="0"/>${centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>`
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr><w:p>${pPr}</w:p></w:tc>`
}

function tabelaItens(itens: CoberturaItemEntrada[], totalGeral: number): string {
  const linhas: string[] = []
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
  linhas.push(
    '<w:tr>' +
      celula(COLS_LARG[0], 'Valor Total', { bold: true }) +
      celulaVazia(COLS_LARG[1], true) +
      celulaVazia(COLS_LARG[2], true) +
      celula(COLS_LARG[3], fmtMoeda(totalGeral), { bold: true }) +
      '</w:tr>',
  )
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' +
    BORDAS_TABELA +
    '</w:tblPr><w:tblGrid>' +
    COLS_LARG.map((w) => `<w:gridCol w:w="${w}"/>`).join('') +
    '</w:tblGrid>' +
    linhas.join('') +
    '</w:tbl>'
  )
}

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

/** Linha de contato do cabeçalho: ícone-texto à esquerda, valor à direita. */
function linhaContato(rotulo: string, valor: string): string {
  return `<w:tr><w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr><w:p>${R(rotulo, { bold: true })}</w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="8353" w:type="dxa"/></w:tcPr><w:p>${R(valor || '—')}</w:p></w:tc></w:tr>`
}

/** Bloco de contato do PARCEIRO (dados do formulário Configurações → Empresa). */
function tabelaContatoParceiro(parceiro: CoberturaDadosParceiro): string {
  const contatoNome = parceiro.contato.split(' — ')[0] || ''
  const contatoInfo = parceiro.contato.split(' — ').slice(1).join(' — ')
  const linhas = [
    linhaContato('Contato:', contatoNome),
    linhaContato('Telefone / E-mail:', contatoInfo),
    linhaContato('Endereço:', parceiro.endereco),
  ].join('')
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid>' +
    '<w:gridCol w:w="2400"/><w:gridCol w:w="8353"/>' +
    `</w:tblGrid>${linhas}</w:tbl>`
  )
}

/**
 * Monta o document.xml do layout READY ALARMES. Exportado para o teste de
 * âncoras validar os textos fixos contra o dump gravado do modelo real.
 */
export function montarDocumentXmlCoberturaReady(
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
  const assCaixa = assinatura
    ? caixaImagemEmu(assinatura.bytes, LOGOMARCA_EMU_W_MAX, ASSINATURA_EMU_H_MAX)
    : null

  const partes: string[] = []

  // Faixa vermelha do cabeçalho (E00041 no modelo): logomarca, nome, razão social, CNPJ.
  const faixa = [
    logo && logoCaixa ? P(drawingPng(logo.rid, logoCaixa.cx, logoCaixa.cy, 1)) : '',
    P(R(parceiroDef.nome || 'Ready Alarmes', { bold: true, sz: 32, cor: READY_COR_FAIXA }), {
      after0: true,
    }),
    P(R(READY_TEXTO_RAZAO_SOCIAL, { sz: 20 }), { after0: true }),
    P(R(`CNPJ ${parceiroDef.cnpj || '—'}`, { sz: 20 })),
  ]
  partes.push(
    '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:shd w:val="clear" w:color="auto" ' +
      `w:fill="${READY_COR_FAIXA}"/></w:tblPr><w:tblGrid><w:gridCol w:w="10753"/></w:tblGrid>` +
      `<w:tr><w:tc><w:tcPr><w:tcW w:w="10753" w:type="dxa"/></w:tcPr>${faixa.join('')}</w:tc></w:tr></w:tbl>`,
  )

  partes.push(PVAZIA)
  partes.push(
    P(R(`${READY_TEXTO_TITULO}  ${numeroProposta || '—'}`, { bold: true, sz: 28 }), {
      jc: 'center',
    }),
  )
  partes.push(PVAZIA)

  // Objetivo + dados do cliente (destino da cobertura).
  partes.push(
    P(R(`${READY_TEXTO_OBJETIVO}      ${dados.propostaRef || 'CLIENTE'}`, { bold: true, sz: 24 }), {
      after0: true,
    }),
  )
  partes.push(tabelaContatoParceiro(parceiroDef))
  partes.push(PVAZIA)

  partes.push(P(R(dados.clienteNome || '—', { bold: true }), { after0: true }))
  partes.push(P(R(dados.clienteEndereco || '—'), { after0: true }))
  partes.push(P(R(`A/C: ${dados.clienteContato || '—'}`)))
  partes.push(PVAZIA)

  // Itens + condições (textos byte a byte do dump).
  partes.push(P(R(READY_TEXTO_ITENS, { bold: true, sz: 26 }), { after0: true }))
  partes.push(tabelaItens(dados.itens, dados.totalGeral))
  partes.push(PVAZIA)
  partes.push(P(R(READY_TEXTO_CONDICOES, { bold: true, sz: 32 }), { after0: true }))
  partes.push(P(R(`${READY_TEXTO_PAGAMENTO}${dados.condicoesPagamento || '—'}`), { after0: true }))
  partes.push(P(R(`${READY_TEXTO_VALIDADE}${dados.condicoesValidade || '—'}`), { after0: true }))
  partes.push(P(R(`${READY_TEXTO_DATA}${fmtDataEmissao(dados.dataEmissao) || '—'}`)))
  partes.push(PVAZIA, PVAZIA)

  // Assinatura do PARCEIRO no lugar certo + responsável.
  if (assinatura && assCaixa) {
    partes.push(P(drawingPng(assinatura.rid, assCaixa.cx, assCaixa.cy, 2)))
  }
  if (parceiroDef) {
    const nomeResponsavel = parceiroDef.contato.split(' — ')[0] || parceiroDef.nome || '—'
    partes.push(P(R(nomeResponsavel), { after0: true }))
    if (parceiroDef.cargo) partes.push(P(R(parceiroDef.cargo), { after0: true }))
  }

  // sectPr — A4 e margens byte a byte do dump Ready (top 576, lateral 720).
  partes.push(
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838" w:code="9"/>' +
      '<w:pgMar w:top="576" w:right="720" w:bottom="576" w:left="720" ' +
      'w:header="144" w:footer="432" w:gutter="0"/>' +
      '<w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>',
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

/** Reetiqueta as imagens do parceiro com os rIds do gerador Ready. */
function imagensReady(parc?: CoberturaDadosParceiro): CoberturaImagemParceiro[] {
  return prepararImagensParceiro(parc).map((im, idx) => ({
    ...im,
    rid: idx === 0 ? RID_LOGO : RID_ASSINATURA,
  }))
}

/** Gera o .docx do layout Ready Alarmes nativamente (dados da cobertura + parceiro). */
export async function gerarCoberturaReadyDocx(
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
  parceiro?: CoberturaDadosParceiro,
): Promise<CoberturaDocxResultado> {
  const imagens = imagensReady(parceiro)
  const zip = new JSZip()
  zip.file('[Content_Types].xml', contentTypesXml())
  zip.file('_rels/.rels', relsRaiz())
  zip.file(
    'word/document.xml',
    montarDocumentXmlCoberturaReady(numeroProposta, dados, imagens, parceiro),
  )
  zip.file('word/_rels/document.xml.rels', relsDocument(imagens))
  for (const im of imagens) zip.file(im.caminho, im.bytes)

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
  return {
    blob,
    nomeArquivo: nomeArquivoCobertura(getCoberturaParceiro('ready'), numeroProposta),
  }
}
