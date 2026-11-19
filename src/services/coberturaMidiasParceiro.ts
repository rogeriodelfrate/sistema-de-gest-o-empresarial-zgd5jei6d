/**
 * EMBUTIMENTO DE MÍDIAS DO PARCEIRO — Cobertura (v0.0.714)
 *
 * Módulo importado pelo gerador (coberturaDocxGenerator) como
 * `@/services/coberturaMidiasParceiro`. A lógica de decodificação
 * (atob/IHDR/caixa EMU) vive em coberturaImagens.ts — este módulo só monta
 * os XMLs e grava os arquivos no zip (mesma técnica validada da Carta de
 * Isenção, cartaIsencaoTemplateDocx.ts).
 *
 * Regras:
 *  - Data URL decodificada direto via atob — NUNCA fetch(data:) (falha
 *    silenciosamente).
 *  - Logomarca: substitui o PNG referenciado por rId12 em word/document.xml
 *    (dump: image1.png, logo do layout Protege). Assinatura: rId11
 *    (image2.jpeg, junto ao bloco "Paulo Roberto / Depto Comercial").
 *  - Sem mídia válida → zip fica intocado (fallback: nada quebra).
 */
import type JSZip from 'jszip'
import { caixaImagemEmu, dataUrlParaBytes } from '@/services/coberturaImagens'
import type { CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'

/** rId da LOGOMARCA no document.xml do layout Protege (dump v0.0.710). */
export const PROTEGE_RID_LOGOMARCA = 'rId12'
/** rId da ASSINATURA no document.xml do layout Protege (dump v0.0.710). */
export const PROTEGE_RID_ASSINATURA = 'rId11'

/** Nome-alvo da logomarca dentro de word/media/ (rel alvo de rId12). */
const MEDIA_LOGOMARCA = 'word/media/image1.png'
/** Nome-alvo da assinatura dentro de word/media/ (rel alvo de rId11). */
const MEDIA_ASSINATURA = 'word/media/image2.jpeg'

interface MidiaEntrada {
  rid: string
  caminhoMedia: string
  bytes: Uint8Array
  mime: string
  extensao: string
}

/** Lê o alvo (Target) de um rId no rels informado. null se não achar. */
function alvoDoRid(relsXml: string, rid: string): string | null {
  const re = new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*>`, 'i')
  const m = re.exec(relsXml)
  if (!m) return null
  const t = /Target="([^"]+)"/i.exec(m[0])
  if (!t) return null
  let alvo = t[1]
  if (/^https?:/i.test(alvo)) return null
  if (alvo.startsWith('/')) alvo = alvo.slice(1)
  if (!alvo.startsWith('word/')) alvo = `word/${alvo}`
  return alvo
}

/** Garante que o [Content_Types].xml declara a extensão (Default). */
async function garantirExtensaoContentTypes(
  zip: JSZip,
  extensao: string,
  mime: string,
): Promise<void> {
  const caminho = '[Content_Types].xml'
  const arquivo = zip.file(caminho)
  if (!arquivo) return
  const xml = (await arquivo.async('string')) as string
  if (new RegExp(`Extension="${extensao}"`, 'i').test(xml)) return
  const novo = xml.replace(
    /<Types\b([^>]*)>/i,
    `<Types$1><Default Extension="${extensao}" ContentType="${mime}"/>`,
  )
  zip.file(caminho, novo)
}

/**
 * Embute logomarca + assinatura do parceiro no layout. Pode ser chamada com o
 * document.xml JÁ PREENCHIDO (xmlDoc) — nesse caso grava-o UMA vez no final
 * (nunca duas gravações do mesmo caminho: zip.file duplicado corrompe o zip).
 * Sem data URL PNG válida, o zip fica como está (modelo byte a byte).
 *
 * Layouts READY e RSFTI (sem rIds mapeados): nada é gravado — o xml pré-
 * preenchido continua sendo gravado (cota de mídia não se aplica).
 */
export async function embutirMidiasParceiro(
  zip: JSZip,
  xmlDoc: string,
  parc?: CoberturaDadosParceiro,
  rids?: { logomarcaRid?: string; assinaturaRid?: string },
): Promise<void> {
  const entradas: MidiaEntrada[] = []

  const logomarca = dataUrlParaBytes(parc?.logomarcaUrl || '')
  const assinatura = dataUrlParaBytes(parc?.assinaturaUrl || '')

  const relsFile = zip.file('word/_rels/document.xml.rels')
  const relsXml = relsFile ? ((await relsFile.async('string')) as string) : ''

  if (logomarca) {
    const rid = rids?.logomarcaRid || PROTEGE_RID_LOGOMARCA
    const alvo = alvoDoRid(relsXml, rid) || MEDIA_LOGOMARCA
    entradas.push({ rid, caminhoMedia: alvo, bytes: logomarca, mime: 'image/png', extensao: 'png' })
  }
  if (assinatura) {
    const rid = rids?.assinaturaRid || PROTEGE_RID_ASSINATURA
    const alvo = alvoDoRid(relsXml, rid) || MEDIA_ASSINATURA
    entradas.push({
      rid,
      caminhoMedia: alvo,
      bytes: assinatura,
      mime: 'image/png',
      extensao: 'png',
    })
  }

  // Sem mídia embutível: grava o document.xml preenchido e encerra.
  if (entradas.length === 0) {
    zip.file('word/document.xml', xmlDoc)
    return
  }

  // Substitui os bytes das mídias-alvo (mantém nome/rel — zero mudança de XML).
  for (const e of entradas) {
    zip.file(e.caminhoMedia, e.bytes)
    await garantirExtensaoContentTypes(zip, e.extensao, e.mime)
  }

  // Reescreve as cotas de tamanho (extent/a:ext) das imagens referenciadas,
  // preservando proporção real do PNG novo (nitidez) — caps por papel — e
  // grava o document.xml preenchido UMA ÚNICA vez.
  let xml = xmlDoc
  for (const e of entradas) {
    const caixa = caixaImagemEmu(e.bytes, LOGOMARCA_W, ASSINATURA_H)
    xml = reescreverCotasDoBlip(xml, e.rid, caixa.cx, caixa.cy)
  }
  zip.file('word/document.xml', xml)
}

// caps por tipo (mesmos valores exportados em coberturaImagens.ts)
const LOGOMARCA_W = 2160000
const ASSINATURA_H = 828000

/**
 * Reescreve wp:extent/@cx|cy e a:ext/@cx|cy do ÚNICO bloco <w:drawing> cujo
 * <a:blip r:embed="rid"> casa. Sem o blip no documento, não faz nada.
 */
function reescreverCotasDoBlip(xml: string, rid: string, cx: number, cy: number): string {
  const idxBlip = xml.indexOf(`r:embed="${rid}"`)
  if (idxBlip === -1) return xml
  const ini = xml.lastIndexOf('<w:drawing', idxBlip)
  if (ini === -1) return xml
  const fim = xml.indexOf('</w:drawing>', idxBlip)
  if (fim === -1) return xml
  const bloco = xml.slice(ini, fim)

  let novo = bloco
  // wp:extent
  novo = novo.replace(
    /<wp:extent\s+cx="\d+"\s+cy="\d+"\s*\/>/,
    `<wp:extent cx="${cx}" cy="${cy}"/>`,
  )
  // a:ext (dentro de a:xfrm)
  novo = novo.replace(/<a:ext\s+cx="\d+"\s+cy="\d+"\s*\/>/, `<a:ext cx="${cx}" cy="${cy}"/>`)
  return xml.slice(0, ini) + novo + xml.slice(fim)
}
