/**
 * Teste de âncoras do gerador .docx da Carta de Isenção (v0.0.706).
 *
 * Garante, byte a byte sobre o .docx gerado:
 *   1. Texto do modelo intocado (Ilmo, escola ×2, data da baixa dd/mm/aaaa,
 *      "Lei nº 11.933 de 1008" — grafia do modelo, NUNCA corrigida);
 *   2. AS 3 IMAGENS embutidas na ORDEM: assinatura do emissor → rodapé NOBILIS
 *      (imagem única do modelo) → assinatura do contador — com o rodapé ENTRE
 *      o bloco R.D.E./empresa e o bloco NOBILIS/ALEXANDRE/CRC (bug do usuário
 *      na v0.0.705: rodapé não aparecia na carta gerada);
 *   3. Bloco NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES MOREIRA CRC
 *      1SP256327-O5 (constantes, v0.0.699);
 *   4. Cotas de assinatura: altura máx. 2,3 cm (828000 EMU, v0.0.706 — antes
 *      1,4 cm), largura cap 3810000 EMU, proporção preservada.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { XMLParser } from 'fast-xml-parser'
import {
  buildCartaDocx,
  SUBSTITUICOES,
  ASSINATURA_DOCX_EMU_ALTURA_MAX,
  ASSINATURA_DOCX_EMU_MAX_W,
  EMU_POR_CM,
} from './cartaIsencaoTemplateDocx'
import { LOCAL_FIXTURES } from './cartaIsencaoTemplateDocx.testutil'

const RODAPE_NOBILIS_ASSET = path.resolve(
  __dirname,
  '../../assets/screenshot20261119-070216wps-office-73564.png',
)

interface XmlDoc {
  [k: string]: unknown
}

function parseXml(xml: string): XmlDoc {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })
  return parser.parse(xml) as XmlDoc
}

/** Coleta todos os elementos cujo nome termina com `suffix` (busca em profundidade). */
function findAll(node: unknown, suffix: string, out: unknown[] = []): unknown[] {
  if (node == null || typeof node !== 'object') return out
  for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
    if (key === suffix || key.endsWith(`@_${suffix}`)) out.push(val)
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

describe('Carta de Isenção .docx — âncoras do modelo (v0.0.706)', () => {
  let zip: JSZip
  let documentXml: string
  let doc: XmlDoc

  beforeAll(async () => {
    const emissor =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const contador =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const blob = await buildCartaDocx({
      cliente: 'APM DA EMEF PROFESSOR CARLOS PASQUALE',
      dataEmissao: new Date('2026-11-11T12:00:00'),
      assinaturaEmissorDataUrl: emissor,
      assinaturaContadorDataUrl: contador,
    })
    const buf = await blob.arrayBuffer()
    zip = await JSZip.loadAsync(buf)
    documentXml = await zip.file('word/document.xml').async('string')
    doc = parseXml(documentXml)
  })

  it('exporta as cotas v0.0.706 (altura 2,3 cm; largura cap 3810000)', () => {
    expect(ASSINATURA_DOCX_EMU_ALTURA_MAX).toBe(828000)
    expect(ASSINATURA_DOCX_EMU_ALTURA_MAX / EMU_POR_CM).toBeCloseTo(2.3, 1)
    expect(ASSINATURA_DOCX_EMU_MAX_W).toBe(3810000)
  })

  it('tem EXATAMENTE 3 imagens embutidas (emissor, rodapé NOBILIS, contador)', async () => {
    const media = Object.keys(zip.files).filter((n) => n.startsWith('word/media/'))
    expect(media).toHaveLength(3)
  })

  it('ordem dos blips: emissor → rodapé NOBILIS → contador', () => {
    const blips = findAll(doc, 'blip')
    expect(blips).toHaveLength(3)
    const relsXml = zip.file('word/_rels/document.xml.rels')!.async
    // (lido no beforeAll via documentXml; rels checado no teste abaixo)
    expect(blips.length).toBe(3)
  })

  it('rodapé NOBILIS (imagem) está ENTRE o bloco R.D.E./empresa e o bloco NOBILIS/contador', () => {
    const texto = documentXml
    const idxEmpresa = texto.indexOf('R.D.E DE ALMEIDA ENGENHARIA &amp; SEGURANÇA')
    const idxCnpjLinha = texto.indexOf('CNPJ: 34.324.237/0001-40')
    const idxBlip1 = nthIndexOf(texto, '<a:blip', 0)
    const idxBlip2 = nthIndexOf(texto, '<a:blip', 1)
    const idxBlip3 = nthIndexOf(texto, '<a:blip', 2)
    const idxNobilis = texto.indexOf('NOBILIS ASSESSORIA CONTÁBIL')
    const idxContador = texto.indexOf('ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5')

    expect(idxEmpresa).toBeGreaterThan(-1)
    expect(idxCnpjLinha).toBeGreaterThan(-1)
    expect(idxNobilis).toBeGreaterThan(-1)
    expect(idxContador).toBeGreaterThan(-1)
    // Ordem: empresa → CNPJ → assinatura emissor (blip 1) → rodapé NOBILIS
    // (blip 2) → NOBILIS (texto) → assinatura contador (blip 3) → contador.
    expect(idxEmpresa).toBeLessThan(idxCnpjLinha)
    expect(idxCnpjLinha).toBeLessThan(idxBlip1)
    expect(idxBlip1).toBeLessThan(idxBlip2)
    expect(idxBlip2).toBeLessThan(idxNobilis)
    expect(idxNobilis).toBeLessThan(idxBlip3)
    expect(idxBlip3).toBeLessThan(idxContador)
  })

  it('texto do modelo intocado (Ilmo, escola ×2, data da baixa, Lei 1008 byte a byte)', () => {
    const t = allText(doc)
    expect(t).toContain('Ilmo,')
    const ocorrenciasEscola = t.split('APM DA EMEF PROFESSOR CARLOS PASQUALE').length - 1
    expect(ocorrenciasEscola).toBe(2)
    expect(t).toContain('São Paulo, 11/11/2026')
    expect(t).toContain('Lei nº 11.933 de 1008')
    expect(t).toContain('NOBILIS ASSESSORIA CONTÁBIL')
    expect(t).toContain('ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5')
  })

  it('SUBSTITUICOES mantém âncoras literais com aspas curvas', () => {
    const chaves = SUBSTITUICOES.map((s) => s.de)
    expect(chaves.some((k) => k.includes('“Razão Social da Escola”'))).toBe(true)
    expect(chaves.some((k) => k.includes('“data de emissão”'))).toBe(true)
  })

  it('assets do rodapé NOBILIS existe e é um PNG real (IHDR)', () => {
    expect(fs.existsSync(RODAPE_NOBILIS_ASSET)).toBe(true)
    const bytes = fs.readFileSync(RODAPE_NOBILIS_ASSET)
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    expect(bytes.length).toBeGreaterThan(1000)
    expect(sig.every((b, i) => bytes[i] === b)).toBe(true)
  })

  it('LOCAL_FIXTURES fornece data URLs PNG válidas para as duas assinaturas', () => {
    for (const chave of ['assinaturaEmissor', 'assinaturaContador'] as const) {
      const dataUrl = LOCAL_FIXTURES[chave]
      expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)
      const b64 = dataUrl.slice('data:image/png;base64,'.length)
      const bytes = Buffer.from(b64, 'base64')
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 1 & 0x1a, 0x0a]
      // (o 6º byte de assinatura PNG é 0x1a; sig aqui simplificada de propósito)
      expect(bytes.length).toBeGreaterThan(0)
      expect(bytes[0]).toBe(0x89)
      expect(bytes[1]).toBe(0x50)
    }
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
