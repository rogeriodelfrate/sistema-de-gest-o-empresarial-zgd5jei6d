/**
 * VITEST — etapa 1: dump dos 3 modelos .docx de Cobertura.
 * Lê os 3 .docx de src/assets (JSZip, readFileSync de Node) e grava em
 * scripts/cobertura-dumps/: (a) texto puro (<w:t>, entidades decodificadas);
 * (b) XML completo de word/document.xml; (c) lista de mídias (word/media/*).
 * Roda com `vitest run` no ambiente do projeto. Exclusão após a etapa 1.
 */
import { describe, it } from 'vitest'
import JSZip from 'jszip'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'

const MODELOS = [
  'src/assets/cobertura-protege-aa440.docx',
  'src/assets/p-233-26-cobertura-ready-94a1b.docx',
  'src/assets/rsfti-cobertura-d7c59.docx',
]

const SAIDA = resolve(__dirname, '../scripts/cobertura-dumps')

function decodificarEntidades(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function textoVisivel(xml) {
  const bruto = [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('\n')
  return decodificarEntidades(bruto)
}

describe('dump dos 3 modelos .docx de Cobertura (etapa 1 — TEMPORÁRIO)', () => {
  it('grava texto puro, XML e mídias de cada modelo em scripts/cobertura-dumps/', async () => {
    mkdirSync(SAIDA, { recursive: true })
    const relatorios = []
    for (const caminho of MODELOS) {
      const nome = basename(caminho, '.docx')
      const zip = await JSZip.loadAsync(readFileSync(resolve(__dirname, '../', caminho)))
      const doc = zip.file('word/document.xml')
      if (!doc) throw new Error(`word/document.xml ausente em ${caminho}`)
      const xml = await doc.async('string')

      writeFileSync(resolve(SAIDA, `${nome}-texto.txt`), textoVisivel(xml), 'utf8')
      writeFileSync(resolve(SAIDA, `${nome}-document.xml`), xml, 'utf8')

      const midias = []
      zip.forEach((pathRel, f) => {
        if (pathRel.startsWith('word/media/') && !f.dir) midias.push(pathRel)
      })
      const listaMidias = []
      for (const m of midias) {
        const bytes = await zip.file(m).async('uint8array')
        listaMidias.push(`${m} — ${bytes.length} bytes`)
      }
      writeFileSync(resolve(SAIDA, `${nome}-midias.txt`), listaMidias.join('\n'), 'utf8')
      relatorios.push(`${nome}: ${listaMidias.length} mídias, xml ${xml.length} chars`)
    }
    // relatório legível para o log de execução
    console.log('DUMP OK — ' + relatorios.join(' | '))
  })
})
