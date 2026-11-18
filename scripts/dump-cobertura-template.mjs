/**
 * TEMPORÁRIO — dump FOCADO do modelo Protege novo. REMOVER antes do commit.
 * Imprime: (a) XML cru de cada <w:p> com texto, (b) XML cru da 1ª linha da tabela,
 * (c) XML cru dos parágrafos Pagamento/Forma/Validade — para fixar marcadores exatos.
 */
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'

const docx = path.resolve('src/assets/cobertura-protege-aa440.docx')
const out = path.resolve('scripts/cobertura-template-dump.txt')
const linhas = []
const log = (s) => linhas.push(String(s))
const textoDe = (xml) =>
  [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')

try {
  const zip = await JSZip.loadAsync(fs.readFileSync(docx))
  const xml = await (await zip.file('word/document.xml')).async('string')
  const body = xml.slice(xml.indexOf('<w:body>'))
  const tokens = [...body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)]
  for (const tok of tokens) {
    const s = tok[0]
    if (s.startsWith('<w:tbl>')) {
      log('== TABELA ==')
      const trs = [...s.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)]
      log('L0 RAW: ' + trs[0][0])
      log('L1 RAW: ' + trs[1][0])
      log('tblPr RAW: ' + (s.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/) || [''])[0])
      log('fim TABELA')
    } else {
      const t = textoDe(s)
      if (
        /Cliente:|Endereço:|Contato:|Assunto:|Proposta Comercial|Pagamento:|Forma de Pagamento:|Validade/.test(
          t,
        )
      ) {
        log('P RAW: ' + s)
      }
    }
  }
} catch (e) {
  log('ERRO: ' + String(e && e.stack ? e.stack : e))
}
fs.writeFileSync(out, linhas.join('\n'), 'utf8')
