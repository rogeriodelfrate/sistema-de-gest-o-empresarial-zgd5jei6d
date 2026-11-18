/**
 * Inspeciona o modelo Protege novo (src/assets/cobertura-protege-aa440.docx):
 * imprime cada parágrafo de word/document.xml (texto concatenado dos runs)
 * e a estrutura da(s) tabela(s). Uso: node scripts/inspect-cobertura-template.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'

const docx = path.resolve('src/assets/cobertura-protege-aa440.docx')

const zip = await JSZip.loadAsync(fs.readFileSync(docx))
const docFile = zip.file('word/document.xml')
if (!docFile) throw new Error('word/document.xml não encontrado')
const xml = await docFile.async('string')
const stylesFile = zip.file('word/styles.xml')
const stylesXml = stylesFile ? await stylesFile.async('string') : ''
console.log('styles.xml vazio?', stylesXml.length === 0)
// Normalizações de texto: espaços/nbsp reais para comparação com as buscas do gerador
console.log('contém nbsp?', xml.includes('\u00a0'), '| contém \\u2011?', xml.includes('\u2011'))
console.log('bytes xml:', xml.length)
console.log('document.xml.raw (primeiros 400):', JSON.stringify(xml.slice(0, 400)))

// Parágrafos
const paragrafos = [...xml.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)].map((m) => m[0])
console.log(`== PARAGRAFOS (${paragrafos.length}) ==`)
for (const p of paragrafos) {
  const texto = [...p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')
  if (texto.trim()) console.log(JSON.stringify(texto))
}

// Tabelas
const tabelas = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map((m) => m[0])
console.log(`\n== TABELAS (${tabelas.length}) ==`)
tabelas.forEach((tbl, ti) => {
  const linhas = [...tbl.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)].map((m) => m[0])
  console.log(`-- tabela ${ti}: ${linhas.length} linhas`)
  linhas.forEach((tr, ri) => {
    const celulas = [...tr.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((m) =>
      [...m[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((x) => x[1]).join(''),
    )
    console.log(`  linha ${ri}: ${JSON.stringify(celulas)}`)
  })
})

// Imagens / drawings
const drawings = [
  ...xml.matchAll(
    /<w:drawing\b[\s\S]*?<\/w:drawing>|<w:pict\b[\s\S]*?<\/w:pict>|<w:object\b[\s\S]*?<\/w:object>/g,
  ),
]
console.log(`\n== DRAWINGS/PICT/OBJECT: ${drawings.length} ==`)
console.log('== FIM ==')
