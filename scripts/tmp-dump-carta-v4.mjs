// TEMPORÁRIO (apagado antes do commit): extrai o texto visível do modelo da carta
import JSZip from 'jszip'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CAMINHO = resolve(__dirname, '../src/assets/carta-de-isencao-escolas-4ac6f.docx')

const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
const xml = await zip.file('word/document.xml').async('string')
writeFileSync(
  resolve(__dirname, 'tmp-carta-paragrafos.txt'),
  [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
    .map((m, i) =>
      [
        `${i}:`,
        JSON.stringify(
          [...m[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
            .map((t) => t[1])
            .join('')
            .replace(/&amp;/g, '&'),
        ),
      ].join(' '),
    )
    .join('\n'),
  'utf8',
)
console.log('ok')
