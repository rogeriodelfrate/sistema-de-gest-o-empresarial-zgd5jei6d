/**
 * MODELO NOVO da Carta de Isenção — construído em memória (JSZip), v0.0.697.
 *
 * O arquivo antigo (src/assets/carta-de-isencao-escolas-4ac6f.docx) era uma
 * CARTA PRONTA DE EXEMPLO de outra escola ("APM DA EMEF Com Vicente Amato
 * Sobrinho" / "EMEF Prof.ª Neusa Conceição Stinchi", 19 de Junho de 2026) e foi
 * EXCLUÍDO do projeto — regra permanente: modelo substituído = arquivo antigo
 * excluído, nunca deixado ao lado.
 *
 * Este módulo é a FONTE DO MODELO NOVO. O TEXTO é LITERAL (fornecido pelo
 * usuário), com os placeholders entre ASPAS CURVAS exatamente como estão, e o
 * erro de digitação original "Lei nº 11.933 de 1008" preservado — NUNCA
 * corrigir o modelo. Somente 3 pontos mudam na geração (fill-in-place, feito
 * pelo gerador): “Razão Social da Escola” (×2) e “data de emissão”.
 *
 * BLOCO FINAL DE ASSINATURAS: dados do gabarito real (empresa R.D.E DE ALMEIDA
 * ENGENHARIA & SEGURANÇA, CNPJ 34.324.237/0001-40; contabilidade NOBILIS
 * ASSESSORIA CONTÁBIL / ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5). A
 * ASSINATURA do emissor usa a MESMA FONTE das propostas/OS — o PNG com fundo
 * transparente resolvido por resolverAssinaturaEmissor (company.assinatura_url
 * → /assinatura-rd.png) — embutida em word/media/ e posicionada SOBRE a linha
 * do emissor (mesmo método do RDDocumentLayout: imagem acima da linha, caixa
 * 200×75 px). O carimbo digitalizado (carimbo.pdf-68567.jpg, fundo cinza com
 * CNPJ/endereço carimbados) NÃO entra no documento. Nenhum nome/CNPJ/CRC é
 * hardcoded fora daqui.
 *
 * RODAPÉ NOBILIS (v0.0.705): entre o bloco da empresa (linha + R.D.E + CNPJ) e
 * o bloco do contador entra a IMAGEM do rodapé da assessoria contábil (logo +
 * dados juntos, fundo branco) — asset ÚNICO importado abaixo, vindo do modelo
 * de referência; NUNCA transcrita em texto. ASSINATURAS (v0.0.706): o usuário
 * achou as caixas de 1,4 cm pequenas demais — a altura máxima subiu para
 * ~2,3 cm (ASSINATURA_DOCX_EMU_ALTURA_MAX, proporção preservada, cap de
 * largura mantido); os espaçamentos verticais do bloco final continuam os
 * reduzidos da v0.0.705 e a carta continua em 1 página A4.
 *
 * CARIMBO DA CONTABILIDADE (v0.0.707): company_settings.carimbo_contabilidade_url
 * (data URL PNG gravada pelo SignatureUploadField em Configurações → Empresa)
 * é embutida SOBRE A LINHA DO CONTADOR — entre o rodapé NOBILIS e a assinatura
 * do contador. Decodificação via dataUrlParaBytes (atob) — fetch(data:) FALHA,
 * nunca usar. Só entra PNG VÁLIDO (IHDR); vazio/inválido → sai só o texto
 * (nunca imagem quebrada). Altura máx. COMPARTILHADA com as assinaturas
 * (ASSINATURA_DOCX_EMU_ALTURA_MAX), aspect ratio preservado.
 */
import JSZip from 'jszip'
import {
  ASSINATURA_DOCX_H_PX,
  ASSINATURA_DOCX_W_PX,
  resolverAssinaturaContador,
  resolverAssinaturaEmissor,
} from '@/services/assinaturaEmissor'
import NOBILIS_RODAPE_BYTES from '@/assets/screenshot20261119-070216wps-office-73564.png'

/** Placeholders literais do modelo (aspas curvas — exatamente como no texto). */
export const PLACEHOLDER_RAZAO = '“Razão Social da Escola”'
export const PLACEHOLDER_DATA = '“data de emissão”'

/** Bloco final de assinaturas (linhas fixas do gabarito, na ordem do modelo) —
 * v0.0.703: nomes do contador/contabilidade CORRIGIDOS conforme texto literal
 * do usuário (o bloco anterior tinha nomes antigos, errados — ver memory):
 *   R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA / CNPJ: 34.324.237/0001-40
 *   NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5
 * Layout (linhas de assinatura, espaçamentos, ordem) permanece byte a byte. */
export const TEXTO_EMPRESA_LINHA = 'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA'
export const TEXTO_CNPJ_LINHA = 'CNPJ: 34.324.237/0001-40'
export const TEXTO_CONTABILIDADE_LINHA = 'NOBILIS ASSESSORIA CONTÁBIL'
export const TEXTO_CONTADOR_LINHA = 'ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5'

export const BLOCO_ASSINATURAS: string[] = [
  '________________________________________',
  TEXTO_EMPRESA_LINHA,
  TEXTO_CNPJ_LINHA,
  '',
  '________________________________________',
  TEXTO_CONTABILIDADE_LINHA,
  TEXTO_CONTADOR_LINHA,
]

/**
 * Bytes do RODAPÉ NOBILIS (logo + dados da assessoria em UMA imagem, fundo
 * branco) — asset ÚNICO do modelo novo; nunca transcritos em texto.
 */
export const NOBILIS_RODAPE_PNG: Uint8Array = new Uint8Array(
  NOBILIS_RODAPE_BYTES as unknown as ArrayLike<number>,
)

/** Texto LITERAL do modelo novo — parágrafos, na ordem (sem o bloco de assinaturas). */
export const PARAGRAFOS_MODELO: string[] = [
  'Ilmo,',
  PLACEHOLDER_RAZAO,
  'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA, com sede R ANTONIO DE SOUZA CAMPOS, 22 SALA 3, inscrita sob o CNPJ 34.324.237/0001-40 DECLARA à ' +
    PLACEHOLDER_RAZAO +
    ' , para fins de não retenção de 11% (onze por cento) do valor bruto da nota fiscal ou fatura de prestação de serviços, a que se refere o artigo 31 da Lei nº 8.212 de 1991, com redação dada pela Lei nº 11.933 de 1008, que é regularmente inscrita no Regime Especial Unificado de Arrecadação de Tributos e Contribuições devidos pelas Microempresas e Empresas de Pequeno Porte – Simples Nacional, de que trata o art. 12 da Lei Complementar nº 123, de 14 de dezembro de 2006, não sendo tributada na forma do Anexo IV da referida Lei e sim pelo ANEXO III. ',
  'O signatário é representante legal desta empresa, assumindo o compromisso de informar à pessoa jurídica pagadora, imediatamente, eventual desenquadramento da presente situação e está ciente de que a falsidade na prestação destas informações, sem prejuízo do disposto no art. 32 da Lei nº 9.430, de 1996, o sujeitará, juntamente com as demais pessoas que para ela concorrem às penalidades previstas na legislação criminal e tributária, relativas à falsidade ideológica (art. 299 do Código Penal) e ao crime contra ordem tributária (art. 1º da Lei nº 8.137, de 27 de dezembro de 1990).',
  '',
  'São Paulo, ' + PLACEHOLDER_DATA,
]

function escapeXml(s: string): string {
  return xmlText(s)
}

function xmlText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Parágrafo OOXML simples (Arial 12, espaçamento simples). */
function p(texto: string): string {
  if (!texto) return '<w:p/>'
  return (
    '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t xml:space="preserve">' +
    xmlText(texto) +
    '</w:t></w:r></w:p>'
  )
}

/**
 * Dimensões reais (largura × altura) de um PNG, lidas do cabeçalho IHDR
 * (bytes 16..24). JS puro — sem decodificar a imagem. null se não for PNG.
 */
export function dimensaoPng(bytes: Uint8Array): { w: number; h: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || !sig.every((b, i) => bytes[i] === b)) return null
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const w = dv.getUint32(16)
  const h = dv.getUint32(20)
  return w > 0 && h > 0 ? { w, h } : null
}

/**
 * Caixa EMU da assinatura NO .docx — NITIDEZ (v0.0.700) + COMPACTA (v0.0.705).
 *
 * v0.0.700: a caixa saiu de 200×75 px fixos para ser proporcional à resolução
 * da imagem embutida (nitidez). v0.0.705: altura máx. ~1,4 cm (compacta).
 * v0.0.706: o usuário pediu assinaturas VISIVELMENTE maiores, sem extrapolar
 * a página — a ALTURA MÁXIMA subiu para 828000 EMU ≈ 2,3 cm @96dpi, SEMPRE
 * com o aspect ratio real da imagem preservado (h = w × ratio; nunca
 * achata), com cap de largura mantido (3810000 EMU = 2× 200 px @96dpi).
 * Página A4 (margens 1418 twips): sobra ~9 cm depois do texto legal — as
 * duas assinaturas a 2,3 cm + rodapé a 4 cm continuam em 1 página.
 */
export const ASSINATURA_DOCX_EMU_MAX_W = ASSINATURA_DOCX_W_PX * 2 * 9525 // 3810000
/** Altura máxima da assinatura no .docx: 828000 EMU = 2,3 cm @96dpi (v0.0.706). */
export const ASSINATURA_DOCX_EMU_ALTURA_MAX = 828000
/** EMU por centímetro (OOXML: 1 cm = 360000 EMU) — usado pelo teste de âncoras. */
export const EMU_POR_CM = 360000

export function caixaAssinaturaEmu(bytes: Uint8Array): { cx: number; cy: number } {
  const dim = dimensaoPng(bytes)
  if (!dim) {
    // sem IHDR: proporção padrão do gabarito (200×75), na altura compacta
    const cy = ASSINATURA_DOCX_EMU_ALTURA_MAX
    return { cx: Math.round((cy * ASSINATURA_DOCX_W_PX) / ASSINATURA_DOCX_H_PX), cy }
  }
  const ratio = dim.h / dim.w
  // alvo: altura no MÁXIMO compacto (imagens pequenas são ampliadas até ele)
  let cy = ASSINATURA_DOCX_EMU_ALTURA_MAX
  let cx = Math.round(cy / ratio)
  // cap de largura: nunca estoura o espaço de linha do gabarito
  if (cx > ASSINATURA_DOCX_EMU_MAX_W) {
    cx = ASSINATURA_DOCX_EMU_MAX_W
    cy = Math.max(1, Math.round(cx * ratio))
  }
  return { cx, cy }
}

/**
 * Caixa EMU do RODAPÉ NOBILIS (logo + dados da assessoria em UMA imagem) —
 * largura alvo ~13 cm (v0.0.706: usuário pediu "um pouco maior" — saiu de
 * 10,5 cm para 13 cm; a carta continua cabendo em 1 página A4), aspect ratio
 * preservado, cap de altura por segurança (nunca vira um bloco alto).
 */
export const RODAPE_NOBILIS_EMU_W_MAX = 4680000 // ~13 cm
export const RODAPE_NOBILIS_EMU_H_MAX = 1440000 // ~4 cm

export function caixaRodapeNobilisEmu(bytes: Uint8Array): { cx: number; cy: number } {
  const dim = dimensaoPng(bytes) ?? { w: 1200, h: 260 }
  let cx = Math.min(RODAPE_NOBILIS_EMU_W_MAX, dim.w * 9525)
  let cy = Math.round((cx * dim.h) / dim.w)
  if (cy > RODAPE_NOBILIS_EMU_H_MAX) {
    cy = RODAPE_NOBILIS_EMU_H_MAX
    cx = Math.round((cy * dim.w) / dim.h)
  }
  return { cx: Math.max(1, cx), cy: Math.max(1, cy) }
}

/**
 * Caixa EMU do CARIMBO DA CONTABILIDADE (v0.0.707) — mesma cota compacta das
 * assinaturas (altura máx. ASSINATURA_DOCX_EMU_ALTURA_MAX, hoje 2,3 cm),
 * aspect ratio real do PNG preservado, cap de largura idêntico. Sem IHDR →
 * proporção padrão do gabarito (200×75). Só é chamada com PNG válido.
 */
export function caixaCarimboContabilidadeEmu(bytes: Uint8Array): { cx: number; cy: number } {
  return caixaAssinaturaEmu(bytes)
}

/**
 * Parágrafo com a ASSINATURA LIMPA do emissor (mesma fonte das propostas),
 * alinhada à esquerda SOBRE a própria linha de assinatura — o mesmo
 * posicionamento do RDDocumentLayout (imagem acima da linha, até 400 px de
 * largura na impressão, aspect ratio da imagem original preservado).
 */
interface ImagemAssinatura {
  relId: string
  nome: string
  docPrId: number
  caixa: { cx: number; cy: number }
}

function pAssinatura(
  relationshipId: string,
  nomeImagem: string,
  docPrId: number,
  caixa: { cx: number; cy: number },
): string {
  const { cx, cy } = caixa
  return (
    '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:drawing>' +
    '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docPrId}" name="Assinatura ${escapeXml(nomeImagem)}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="Assinatura ${escapeXml(nomeImagem)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  )
}

const NOMES_NO_NS = [
  'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
].join(' ')

function pEspaco(altura: number): string {
  return (
    '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' +
    `<w:rPr><w:sz w:val="${Math.max(2, Math.round(altura))}"/></w:rPr></w:pPr>` +
    '<w:r><w:rPr><w:sz w:val="' +
    Math.max(2, Math.round(altura)) +
    '"/></w:rPr></w:r></w:p>'
  )
}

function documentXml(
  emissor: ImagemAssinatura | null,
  contador: ImagemAssinatura | null,
  rodape: ImagemAssinatura | null,
  carimbo: ImagemAssinatura | null,
): string {
  const corpo: string[] = PARAGRAFOS_MODELO.map(p)
  // data do modelo por último em PARAGRAFOS_MODELO; assinatura do emissor vem
  // entre a data e a PRIMEIRA linha do bloco (sobre a linha da empresa — como
  // no gabarito assinado). v0.0.705: um único espaço estreito entre a data e a
  // assinatura (a imagem compacta já faz o papel do vão do gabarito).
  if (emissor) {
    corpo.push(pEspaco(8))
    corpo.push(pAssinatura(emissor.relId, emissor.nome, emissor.docPrId, emissor.caixa))
  }
  // ORDEM (v0.0.700/705/707): data → assinatura EMISSOR → linha+empresa+CNPJ →
  // RODAPÉ NOBILIS (imagem logo+dados) → CARIMBO DA CONTABILIDADE (v0.0.707,
  // sobre a linha do contador) → assinatura CONTADOR → 2ª linha →
  // NOBILIS/ALEXANDRE/CRC. Cada assinatura fica sobre a PRÓPRIA linha; o
  // rodapé é IMAGEM (nunca texto recriado).
  const IDX_LINHA_CONTADOR = 4 // BLOCO_ASSINATURAS[4] = 2ª linha "____"
  BLOCO_ASSINATURAS.forEach((linha, i) => {
    if (i === IDX_LINHA_CONTADOR) {
      // v0.0.705: o rodapé NOBILIS entra ENTRE o bloco da empresa (CNPJ) e a
      // assinatura do contador — igual à carta de referência.
      if (rodape) {
        corpo.push(pEspaco(6))
        corpo.push(pAssinatura(rodape.relId, rodape.nome, rodape.docPrId, rodape.caixa))
      }
      // v0.0.707: carimbo da contabilidade SOBRE A LINHA DO CONTADOR — depois
      // do rodapé, antes da assinatura do contador.
      if (carimbo) {
        corpo.push(pEspaco(4))
        corpo.push(pAssinatura(carimbo.relId, carimbo.nome, carimbo.docPrId, carimbo.caixa))
      }
      if (contador) {
        corpo.push(pAssinatura(contador.relId, contador.nome, contador.docPrId, contador.caixa))
      }
    }
    corpo.push(p(linha))
  })
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:document ${NOMES_NO_NS}><w:body>` +
    corpo.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1134"/></w:sectPr>' +
    '</w:body></w:document>'
  )
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
  '<Default Extension="jpg" ContentType="image/jpeg"/>' +
  '<Default Extension="png" ContentType="image/png"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '</Types>'

const RELS_RAIZ =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rIdDoc1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>'

function relsDocumento(
  comAssinatura: boolean,
  comContador: boolean,
  comRodape: boolean,
  comCarimbo: boolean,
): string {
  const rels: string[] = []
  if (comAssinatura) {
    rels.push(
      '<Relationship Id="rIdAssinatura1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/assinatura.png"/>',
    )
  }
  if (comContador) {
    rels.push(
      '<Relationship Id="rIdAssinatura2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/assinatura-contador.png"/>',
    )
  }
  // RODAPÉ NOBILIS — asset ÚNICO do projeto (v0.0.705), sempre presente
  if (comRodape) {
    rels.push(
      '<Relationship Id="rIdRodapeNobilis" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/rodape-nobilis.png"/>',
    )
  }
  // CARIMBO DA CONTABILIDADE — data URL gravada em Configurações → Empresa (v0.0.707)
  if (comCarimbo) {
    rels.push(
      '<Relationship Id="rIdCarimboContabilidade" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/carimbo-contabilidade.png"/>',
    )
  }
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rels.join('') +
    '</Relationships>'
  )
}

/**
 * Baixa a imagem de assinatura resolvida (mesma fonte das propostas) e
 * devolve os bytes; null se não puder ser lida (ex.: ambiente de teste).
 * A extensão do arquivo remoto é normalizada para a do alvo em word/media/
 * (assinatura.png) — o Word casa por [Content_Types], não por extensão real.
 */
async function baixarAssinaturaBytes(url: string): Promise<Uint8Array | null> {
  // Baixa os bytes da assinatura resolvida e valida PNG (IHDR) ANTES de embutir.
  // - Data URL (formato gravado em company_settings.assinatura_url /
  //   assinatura_contador_url pelo SignatureUploadField): decodificada DIRETO
  //   via atob (v0.0.706) — nunca via fetch(data:), recusado no ambiente da
  //   carta (era o carimbo do contador sumindo nessa fronteira).
  // - URL de asset/rota: fetch normal. Só embute PNG VÁLIDO — conteúdo não-PNG
  //   (ex.: SVG textual, HTML de erro) NUNCA entra como "assinatura.png" no
  //   pacote: o Word mostraria imagem quebrada. Sem PNG válido → sai sem a
  //   imagem (o texto do bloco permanece, comportamento já previsto).
  try {
    if (url.startsWith('data:')) {
      const bytesData = dataUrlParaBytes(url)
      if (!bytesData || !dimensaoPng(bytesData)) {
        console.warn(
          '[cartaIsencao] data URL de assinatura não é um PNG válido — embutida ignorada.',
        )
        return null
      }
      return bytesData
    }
    const resp = await fetch(url)
    if (!resp.ok) return null
    const bytes = new Uint8Array(await resp.arrayBuffer())
    if (!dimensaoPng(bytes)) {
      console.warn(`[cartaIsencao] assinatura em ${url} não é um PNG válido — embutida ignorada.`)
      return null
    }
    return bytes
  } catch (_) {
    return null
  }
}

/**
 * Decodifica uma data URL PNG (data:image/png;base64,...) para bytes — SEM
 * fetch (v0.0.706). null se não for uma data URL PNG válida.
 */
export function dataUrlParaBytes(dataUrl: string): Uint8Array | null {
  const m = /^data:image\/(?:png|x-png);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim())
  if (!m) return null
  try {
    const bin = atob(m[1].replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  } catch (_) {
    return null
  }
}

/**
 * Monta o .docx do MODELO NOVO (início do pipeline do gerador). O zip sai com
 * o texto literal + bloco de assinaturas + assinatura LIMPA do emissor (mesma
 * fonte das propostas, sobre a linha da empresa) + RODAPÉ NOBILIS (imagem do
 * asset ÚNICO, entre o bloco da empresa e o do contador); o gerador aplica as
 * substituições fill-in-place em word/document.xml sem tocar em nada além das
 * 3 âncoras. Se a imagem não puder ser lida (ex.: ambiente de teste), o modelo
 * sai sem a imagem — o texto do bloco permanece.
 */
export async function montarZipModeloCarta(
  assinaturaUrl?: string | null,
  assinaturaContadorUrl?: string | null,
  carimboContabilidadeUrl?: string | null,
): Promise<JSZip> {
  const zip = new JSZip()

  const alvoEmissor = resolverAssinaturaEmissor({ assinaturaUrl })
  const alvoContador = resolverAssinaturaContador({ assinaturaContadorUrl })
  // CARIMBO DA CONTABILIDADE (v0.0.707): data URL → dataUrlParaBytes (atob,
  // NUNCA fetch(data:)) + validação IHDR dentro de baixarAssinaturaBytes;
  // vazio/inválido → sai só o texto (nunca imagem quebrada).
  const carimboBytes: Uint8Array | null = carimboContabilidadeUrl?.trim()
    ? await baixarAssinaturaBytes(carimboContabilidadeUrl.trim())
    : null
  const [assinaturaBytes, contadorBytes] = await Promise.all([
    alvoEmissor ? baixarAssinaturaBytes(alvoEmissor) : Promise.resolve(null),
    alvoContador ? baixarAssinaturaBytes(alvoContador) : Promise.resolve(null),
  ])

  const comAssinatura = !!assinaturaBytes
  const comContador = !!contadorBytes
  // RODAPÉ NOBILIS: PNG VÁLIDO (IHDR) do asset ÚNICO — inválido, o docx sai
  // sem a imagem (texto do bloco permanece), nunca imagem quebrada no Word.
  const comRodape = !!dimensaoPng(NOBILIS_RODAPE_PNG)
  // Caixa EMU POR IMAGEM (nitidez): proporcional à resolução real do PNG,
  // COMPACTA (v0.0.705): altura máx. 1,4 cm — cada assinatura usa a própria
  // resolução como fonte da caixa, aspect ratio sempre preservado.
  const imagemEmissor: ImagemAssinatura | null =
    comAssinatura && assinaturaBytes
      ? {
          relId: 'rIdAssinatura1',
          nome: 'assinatura.png',
          docPrId: 1,
          caixa: caixaAssinaturaEmu(assinaturaBytes),
        }
      : null
  const imagemContador: ImagemAssinatura | null =
    comContador && contadorBytes
      ? {
          relId: 'rIdAssinatura2',
          nome: 'assinatura-contador.png',
          docPrId: 2,
          caixa: caixaAssinaturaEmu(contadorBytes),
        }
      : null
  const imagemRodape: ImagemAssinatura | null = comRodape
    ? {
        relId: 'rIdRodapeNobilis',
        nome: 'rodape-nobilis.png',
        docPrId: 3,
        caixa: caixaRodapeNobilisEmu(NOBILIS_RODAPE_PNG),
      }
    : null

  const comCarimbo = !!carimboBytes

  const imagemCarimbo: ImagemAssinatura | null =
    comCarimbo && carimboBytes
      ? {
          relId: 'rIdCarimboContabilidade',
          nome: 'carimbo-contabilidade.png',
          docPrId: 4,
          caixa: caixaCarimboContabilidadeEmu(carimboBytes),
        }
      : null

  zip.file('[Content_Types].xml', CONTENT_TYPES)
  zip.folder('_rels')!.file('.rels', RELS_RAIZ)
  zip
    .folder('word')!
    .file('document.xml', documentXml(imagemEmissor, imagemContador, imagemRodape, imagemCarimbo))
  zip
    .folder('word/_rels')!
    .file('document.xml.rels', relsDocumento(comAssinatura, comContador, comRodape, comCarimbo))
  if (comAssinatura && assinaturaBytes) {
    zip.folder('word/media')!.file('assinatura.png', assinaturaBytes)
  }
  if (comContador && contadorBytes) {
    zip.folder('word/media')!.file('assinatura-contador.png', contadorBytes)
  }
  if (comRodape) {
    zip.folder('word/media')!.file('rodape-nobilis.png', NOBILIS_RODAPE_PNG)
  }
  if (comCarimbo && carimboBytes) {
    zip.folder('word/media')!.file('carimbo-contabilidade.png', carimboBytes)
  }
  return zip
}
