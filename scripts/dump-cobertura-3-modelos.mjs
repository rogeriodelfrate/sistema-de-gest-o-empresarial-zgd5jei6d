/**
 * TEMPORÁRIO (etapa 1 — dump dos 3 modelos de Cobertura; exclusão após uso).
 * Lê os 3 .docx de src/assets (JSZip, buffer de Node) e grava em
 * scripts/cobertura-dumps/: (a) texto puro (<w:t>); (b) XML de word/document.xml;
 * (c) lista de mídias (word/media/*, nome + tamanho em bytes).
 * A execução via `node` não é possível aqui; roda na fase de PREBUILD do QA
 * (chamado por scripts/prebuild-sync.mjs) e o log vai para scripts/qa-log.txt.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import JSZip from 'jszip'

const MODELOS = [
  'src/assets/cobertura-protege-aa440.docx',
  'src/assets/p-233-26-cobertura-ready-94a1b.docx',
  'src/assets/rsfti-cobertura-d7c59.docx',
]

const SAIDA = 'scripts/cobertura-dumps'
mkdirSync(SAIDA, { recursive: true })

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

let nOk = 0
try {
  for (const caminho of MODELOS) {
    const nome = basename(caminho, '.docx')
    const zip = await JSZip.loadAsync(readFileSync(resolve(caminho)))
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
    console.log(`OK: ${nome} (${listaMidias.length} mídias, xml ${xml.length} chars)`)
    nOk++
  }
  console.log(`dumps gravados em scripts/cobertura-dumps/ (${nOk}/3 modelos)`)
} catch (e) {
  console.warn('[dump-3-modelos] falhou:', String(e && e.stack ? e.stack : e))
}
