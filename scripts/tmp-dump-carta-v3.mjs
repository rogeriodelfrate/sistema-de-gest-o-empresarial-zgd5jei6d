// TEMP: dump do modelo da carta p/ desenhar o gerador — será excluído nesta rodada.
import JSZip from 'jszip'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CAMINHO = resolve(process.cwd(), 'src/assets/carta-de-isencao-escolas-4ac6f.docx')

async function main() {
  const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
  const doc = zip.file('word/document.xml')
  if (!doc) throw new Error('word/document.xml ausente')
  const xml = await doc.async('string')
  writeFileSync(resolve(process.cwd(), 'src/services/tmp_carta_xml.txt'), xml)
  console.log('XML_LEN', xml.length)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
