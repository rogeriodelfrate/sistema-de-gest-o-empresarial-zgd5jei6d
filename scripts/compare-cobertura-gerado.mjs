/**
 * DIAGNÓSTICO — abre o .docx REAL gravado no registro de cobertura
 * (proposal_coberturas 2ym5ok4ynjyqy23) e o modelo NOVO em src/assets,
 * e escreve um dump comparativo em scripts/cobertura-gerado-dump.txt.
 * Uso: node scripts/compare-cobertura-gerado.mjs <url-do-arquivo>
 */
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'

const url = process.argv[2]

const textoDe = (xml) =>
  [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')

async function dumpDocx(bytes, titulo, linhas) {
  linhas.push(`===== ${titulo} =====`)
  const zip = await JSZip.loadAsync(bytes)
  for (const nome of Object.keys(zip.files)) {
    if (nome.startsWith('word/') && nome.endsWith('.xml')) {
      linhas.push(`[parte] ${nome}`)
    }
  }
  const xml = await zip.file('word/document.xml').async('string')
  linhas.push(`bytes document.xml: ${xml.length}`)
  const body = xml.slice(xml.indexOf('<w:body>'))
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
  linhas.push(`===== FIM ${titulo} =====\n`)
}

let geradoBuf = null
if (url) {
  const res = await fetch(url)
  if (!res.ok) {
    console.error(`Falha ao baixar (${res.status}): ${url}`)
    process.exit(1)
  }
  geradoBuf = Buffer.from(await res.arrayBuffer())
} else {
  console.error('uso: node scripts/compare-cobertura-gerado.mjs <url-do-docx>')
  process.exit(1)
}

const linhas = []
await dumpDocx(geradoBuf, `GERADO (registro 2ym5ok4ynjyqy23, ${geradoBuf.length} bytes)`, linhas)
await dumpDocx(
  fs.readFileSync(path.resolve('src/assets/cobertura-protege-aa440.docx')),
  'MODELO NOVO (src/assets/cobertura-protege-aa440.docx)',
  linhas,
)
fs.writeFileSync(path.resolve('scripts/cobertura-gerado-dump.txt'), linhas.join('\n'), 'utf8')
console.log('dump escrito em scripts/cobertura-gerado-dump.txt')
