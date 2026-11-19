/**
 * Teste de âncoras do gerador .docx da Carta de Isenção (v0.0.707).
 *
 * Garante, byte a byte sobre o .docx gerado:
 *   1. Texto do modelo intocado (Ilmo, escola ×2, data da baixa dd/mm/aaaa,
 *      "Lei nº 11.933 de 1008" — grafia do modelo, NUNCA corrigida);
 *   2. AS 4 IMAGENS embutidas na ORDEM REAL do documento: assinatura do
 *      emissor → rodapé NOBILIS (imagem única do asset) → carimbo da
 *      contabilidade → assinatura do contador — o carimbo SOBRE A LINHA DO
 *      CONTADOR (entre o rodapé e a assinatura); rodapé ENTRE o bloco
 *      R.D.E./empresa e o bloco NOBILIS/ALEXANDRE/CRC;
 *   3. Bloco NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES MOREIRA CRC
 *      1SP256327-O5 (constantes, v0.0.699);
 *   4. Cotas de assinatura/carimbo: altura máx. 2,3 cm (828000 EMU, v0.0.706 —
 *      antes 1,4 cm), largura cap 3810000 EMU, proporção preservada;
 *   5. Fallback: sem carimbo válido → 3 imagens (texto do contador permanece).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { XMLParser } from 'fast-xml-parser'
import {
  montarZipModeloCarta,
  ASSINATURA_DOCX_EMU_ALTURA_MAX,
  ASSINATURA_DOCX_EMU_MAX_W,
  EMU_POR_CM,
  dataUrlParaBytes,
  dimensaoPng,
  caixaCarimboContabilidadeEmu,
} from './cartaIsencaoTemplateDocx'
import { gerarCartaIsencaoDocx, SUBSTITUICOES } from './cartaIsencaoDocxGenerator'
import { LOCAL_FIXTURES, PNG_1PX_DATA_URL } from './cartaIsencaoTemplateDocx.testutil'

const RODAPE_NOBILIS_ASSET = path.resolve(
  __dirname,
  '../assets/screenshot20261119-070216wps-office-73564.png',
)

interface XmlDoc {
  [k: string]: unknown
}

function parseXml(xml: string): XmlDoc {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })
  return parser.parse(xml) as XmlDoc
}

/** Coleta todos os elementos cujo nome é `suffix` (com ou sem prefixo de
 * namespace — ex.: 'blip' casa <a:blip>), busca em profundidade. */
function findAll(node: unknown, suffix: string, out: unknown[] = []): unknown[] {
  if (node == null || typeof node !== 'object') return out
  for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
    if (key === suffix || key.endsWith(':' + suffix)) out.push(val)
    findAll(val, suffix, out)
  }
  return out
}

/** Textos concatenados de todos os <w:t> do documento. */
function allText(doc: XmlDoc): string {
  const texts: string[] = []
  const walk = (n: unknown) => {
    if (n == null || typeof n !== 'object') return
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      if (k === '#text' && typeof v === 'string') texts.push(v)
      else walk(v)
    }
  }
  walk(doc)
  return texts.join('')
}

describe('Carta de Isenção .docx — âncoras do modelo (v0.0.707)', () => {
  let zip: JSZip
  let documentXml: string
  let doc: XmlDoc

  beforeAll(async () => {
    const blob = await montarZipModeloCarta(
      LOCAL_FIXTURES.assinaturaEmissor,
      LOCAL_FIXTURES.assinaturaContador,
      LOCAL_FIXTURES.carimboContabilidade,
    )
    const buf = await blob.generateAsync({ type: 'uint8array' })
    zip = await JSZip.loadAsync(buf)
    documentXml = await zip.file('word/document.xml').async('string')
    doc = parseXml(documentXml)
  })

  it('exporta as cotas v0.0.706 (altura 2,3 cm; largura cap 3810000)', () => {
    expect(ASSINATURA_DOCX_EMU_ALTURA_MAX).toBe(828000)
    expect(ASSINATURA_DOCX_EMU_ALTURA_MAX / EMU_POR_CM).toBeCloseTo(2.3, 1)
    expect(ASSINATURA_DOCX_EMU_MAX_W).toBe(3810000)
  })

  it('tem EXATAMENTE 4 imagens embutidas (emissor, rodapé, carimbo, contador)', () => {
    const media = Object.keys(zip.files).filter((n) => n.startsWith('word/media/'))
    expect(media).toHaveLength(4)
    expect(media).toContain('word/media/assinatura.png')
    expect(media).toContain('word/media/assinatura-contador.png')
    expect(media).toContain('word/media/rodape-nobilis.png')
    expect(media).toContain('word/media/carimbo-contabilidade.png')
  })

  it('ordem dos blips: emissor → rodapé NOBILIS → carimbo → contador', () => {
    const blips = findAll(doc, 'blip')
    expect(blips).toHaveLength(4)
    const rels = documentXml
    // os 4 <a:blip> referenciam os 4 rels distintos
    const relIds = [...rels.matchAll(/r:embed="([^"]+)"/g)].map((m) => m[1])
    expect(relIds).toEqual([
      'rIdAssinatura1',
      'rIdRodapeNobilis',
      'rIdCarimboContabilidade',
      'rIdAssinatura2',
    ])
  })

  it('ordem real no documento: data → emissor → R.D.E./CNPJ → rodapé → carimbo → contador → NOBILIS', () => {
    const texto = documentXml
    const idxData = texto.indexOf('São Paulo, ')
    // A linha da empresa aparece 2× (parágrafo 3 do corpo e bloco final) —
    // o teste de ordem usa a do BLOCO DE ASSINATURAS (última ocorrência).
    const idxEmpresa = texto.lastIndexOf('R.D.E DE ALMEIDA ENGENHARIA &amp; SEGURANÇA')
    const idxCnpjLinha = texto.indexOf('CNPJ: 34.324.237/0001-40')
    const idxBlip1 = nthIndexOf(texto, '<a:blip', 0)
    const idxBlip2 = nthIndexOf(texto, '<a:blip', 1)
    const idxBlip3 = nthIndexOf(texto, '<a:blip', 2)
    const idxBlip4 = nthIndexOf(texto, '<a:blip', 3)
    const idxNobilis = texto.indexOf('NOBILIS ASSESSORIA CONTÁBIL')
    const idxContador = texto.indexOf('ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5')

    expect(idxData).toBeGreaterThan(-1)
    expect(idxEmpresa).toBeGreaterThan(-1)
    expect(idxCnpjLinha).toBeGreaterThan(-1)
    expect(idxNobilis).toBeGreaterThan(-1)
    expect(idxContador).toBeGreaterThan(-1)
    // Ordem real: data "São Paulo, dd/mm/aaaa" → assinatura emissor (blip 1)
    // sobre a linha → linha+empresa → CNPJ → rodapé NOBILIS (blip 2) →
    // carimbo da contabilidade (blip 3, SOBRE A LINHA DO CONTADOR) →
    // assinatura contador (blip 4) → 2ª linha → NOBILIS → contador.
    // idxCnpjLinha é a 1ª ocorrência (parágrafo 3 do corpo, ANTES do bloco);
    // a do bloco vem depois — ambos precedem o rodapé (blip 2), então a
    // cadeia continua válida para os dois casos.
    expect(idxData).toBeLessThan(idxBlip1)
    expect(idxBlip1).toBeLessThan(idxEmpresa)
    expect(idxEmpresa).toBeLessThan(idxBlip2)
    expect(idxCnpjLinha).toBeLessThan(idxBlip2)
    expect(idxBlip2).toBeLessThan(idxBlip3)
    expect(idxBlip3).toBeLessThan(idxBlip4)
    expect(idxBlip4).toBeLessThan(idxNobilis)
    expect(idxNobilis).toBeLessThan(idxContador)
  })

  it('gerador fill-in-place mantém a ordem das 4 imagens e preenche cliente+data', async () => {
    const resultado = await gerarCartaIsencaoDocx({
      company: {
        assinatura_url: LOCAL_FIXTURES.assinaturaEmissor,
        assinatura_contador_url: LOCAL_FIXTURES.assinaturaContador,
        carimbo_contabilidade_url: LOCAL_FIXTURES.carimboContabilidade,
      },
      nomeCliente: 'APM DA EMEF PROFESSOR CARLOS PASQUALE',
      dataEmissao: new Date('2026-11-11T12:00:00'),
    })
    const buf = await resultado.blob.arrayBuffer()
    const zipGerado = await JSZip.loadAsync(buf)
    const xmlGerado = await zipGerado.file('word/document.xml').async('string')
    const docGerado = parseXml(xmlGerado)
    const t = allText(docGerado)
    expect(t).toContain('APM DA EMEF PROFESSOR CARLOS PASQUALE')
    expect(t).toContain('São Paulo, 11/11/2026')
    expect(t).not.toContain('“Razão Social da Escola”')
    expect(t).not.toContain('“data de emissão”')
    expect(findAll(docGerado, 'blip')).toHaveLength(4)
  })

  it('fallback: sem carimbo válido → 3 imagens, bloco do contador permanece', async () => {
    const zipSemCarimbo = await montarZipModeloCarta(
      LOCAL_FIXTURES.assinaturaEmissor,
      LOCAL_FIXTURES.assinaturaContador,
      'data:image/png;base64,NAO_E_PNG', // inválido — deve ser ignorado
    )
    const media = Object.keys(zipSemCarimbo.files).filter((n) => n.startsWith('word/media/'))
    expect(media).toHaveLength(3)
    expect(media).not.toContain('word/media/carimbo-contabilidade.png')
    const xmlSemCarimbo = await zipSemCarimbo.file('word/document.xml').async('string')
    expect(xmlSemCarimbo).toContain('NOBILIS ASSESSORIA CONTÁBIL')
    expect(xmlSemCarimbo).toContain('ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5')
    expect(xmlSemCarimbo.match(/<a:blip/g) || []).toHaveLength(3)
  })

  it('texto do modelo intocado (Ilmo, escola ×2, data da baixa, Lei 1008 byte a byte)', () => {
    const t = allText(doc)
    expect(t).toContain('Ilmo,')
    const ocorrenciasEscola = t.split('APM DA EMEF PROFESSOR CARLOS PASQUALE').length - 1
    expect(ocorrenciasEscola).toBe(2)
    expect(t).toContain('Lei nº 11.933 de 1008')
    expect(t).toContain('NOBILIS ASSESSORIA CONTÁBIL')
    expect(t).toContain('ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5')
  })

  it('SUBSTITUICOES mantém âncoras literais com aspas curvas', () => {
    const chaves = SUBSTITUICOES.map((s) => s.de)
    expect(chaves.some((k) => k.includes('“Razão Social da Escola”'))).toBe(true)
    expect(chaves.some((k) => k.includes('“data de emissão”'))).toBe(true)
  })

  it('asset do rodapé NOBILIS existe e é um PNG real (IHDR)', () => {
    expect(fs.existsSync(RODAPE_NOBILIS_ASSET)).toBe(true)
    const bytes = fs.readFileSync(RODAPE_NOBILIS_ASSET)
    expect(dimensaoPng(new Uint8Array(bytes))).not.toBeNull()
  })

  it('LOCAL_FIXTURES fornece data URLs PNG válidas (2 assinaturas + carimbo)', () => {
    for (const chave of [
      'assinaturaEmissor',
      'assinaturaContador',
      'carimboContabilidade',
    ] as const) {
      const bytes = dataUrlParaBytes(LOCAL_FIXTURES[chave])
      expect(bytes).not.toBeNull()
      expect(dimensaoPng(bytes!)).not.toBeNull()
      // mesma cota da assinatura: altura máx. 2,3 cm, aspect ratio preservado
      const caixa = caixaCarimboContabilidadeEmu(bytes!)
      expect(caixa.cy).toBeLessThanOrEqual(ASSINATURA_DOCX_EMU_ALTURA_MAX)
    }
    // o carimbo fixture é a data URL 1×1 real (não a repetida grande)
    expect(LOCAL_FIXTURES.carimboContabilidade).toBe(PNG_1PX_DATA_URL)
  })
})

function nthIndexOf(haystack: string, needle: string, n: number): number {
  let i = -1
  for (let k = 0; k <= n; k++) {
    i = haystack.indexOf(needle, i + 1)
    if (i === -1) return -1
  }
  return i
}
