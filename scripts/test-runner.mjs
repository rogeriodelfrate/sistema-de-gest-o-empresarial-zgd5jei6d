import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'

let saida = ''
try {
  saida = execFileSync('node', ['scripts/dump-cobertura-3-modelos.mjs'], {
    encoding: 'utf8',
    cwd: process.cwd(),
  })
} catch (e) {
  saida = `ERRO stdout: ${String(e && e.stdout)}\nERRO stderr: ${String(e && e.stderr)}\n${String(e)}`
}
let prova = ''
try {
  const xmlPath = 'scripts/cobertura-dumps/cobertura-protege-aa440-document.xml'
  prova = existsSync(xmlPath)
    ? 'XML PROTEGE PRESENTE, ' + readFileSync(xmlPath, 'utf8').length + ' chars'
    : 'XML PROTEGE AUSENTE'
} catch (e) {
  prova = 'prova falhou: ' + String(e)
}
writeFileSync('scripts/qa-log.txt', saida + '\n' + prova, 'utf8')
