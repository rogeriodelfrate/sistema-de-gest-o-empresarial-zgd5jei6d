// TEMP: dump do modelo da carta p/ desenhar o gerador — será excluído nesta rodada.
import JSZip from 'jszip'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CAMINHO = resolve(__dirname, '../assets/carta-de-isencao-escolas-4ac6f.docx')

describe('TEMP dump', () => {
  it('dumpa document.xml', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const doc = zip.file('word/document.xml')
    const xml = await doc!.async('string')
    writeFileSync(resolve(__dirname, './tmp_carta_xml.txt'), xml)
    console.log('XML_LEN', xml.length)
  })
})
