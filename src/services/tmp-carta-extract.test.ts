// TEMPORÁRIO — âncoras REAIS do modelo da carta (será apagado antes do commit)
import { describe, it } from 'vitest'
import JSZip from 'jszip'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CAMINHO = resolve(__dirname, '../assets/carta-de-isencao-escolas-4ac6f.docx')

describe('dump modelo carta', () => {
  it('extrai parágrafos', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const xml = await zip.file('word/document.xml')!.async('string')
    writeFileSync(
      resolve(__dirname, 'tmp-carta-paragrafos.txt'),
      [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
        .map((m) =>
          [...m[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
            .map((t) => t[1])
            .join('')
            .replace(/&amp;/g, '&'),
        )
        .map((t, i) => `${i}: ${JSON.stringify(t)}`)
        .join('\n'),
      'utf8',
    )
    writeFileSync(resolve(__dirname, 'tmp-carta-document.xml'), xml, 'utf8')
  })
})
