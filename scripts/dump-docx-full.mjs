/**
 * DUMP COMPLETO de um .docx (modelo ou gerado): TODAS as partes XML
 * (document, headers, footers), parágrafos e células de tabela.
 * Uso: node scripts/dump-docx-full.mjs <caminho-ou-url> [arquivo-saida]
 */
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'

const fonte = process.argv[2]
const saida = process.argv[3] || 'scripts/docx-dump-out.txt'
if (!fonte) {
  console.error('uso: node scripts/dump-docx-full.mjs <caminho-ou-url> [saida]')
  process.exit(1)
}

const textoDe = (xml) =>
  [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')

let bytes
if (/^https?:\/\//.test(fonte)) {
  const res = await fetch(fonte)
  if (!res.ok) {
    console.error(`Falha ao baixar (${res.status})`)
    process.exit(1)
  }
  bytes = Buffer.from(await res.arrayBuffer())
} else {
  bytes = fs.readFileSync(path.resolve(fonte))
}

const linhas = [`===== ${fonte} (${bytes.length} bytes) =====`]
const zip = await JSZip.loadAsync(bytes)
const xmlParts = Object.keys(zip.files).filter(
  (n) => n.startsWith('word/') && n.endsWith('.xml') && !n.endsWith('.rels'),
)
for (const parte of xmlParts) {
  linhas.push(`\n##### PARTE: ${parte} #####`)
  const xml = await zip.file(parte).async('string')
  const body = xml.slice(xml.indexOf('<w:body>') >= 0 ? xml.indexOf('<w:body>') : 0)
  const tokens = [...body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)]
  for (const tok of tokens) {
    const s = tok[0]
    if (s.startsWith('<w:tbl>')) {
      linhas.push('== TABELA ==')
      const trs = [...s.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)]
      trs.forEach((tr, i) => {
        const celulas = [...tr[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((m) => textoDe(m[0]))
        linhas.push(`  L${i}: ${JSON.stringify(celulas)}`)
      })
      linhas.push('== FIM TABELA ==')
    } else {
      const t = textoDe(s)
      if (t.trim()) linhas.push('P: ' + JSON.stringify(t))
    }
  }
}
fs.writeFileSync(path.resolve(saida), linhas.join('\n'), 'utf8')
console.log(`dump: ${saida} (${linhas.length} linhas)`)
