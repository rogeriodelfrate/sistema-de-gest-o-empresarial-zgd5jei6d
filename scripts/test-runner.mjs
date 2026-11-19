/**
 * Fora do caminho do build (v0.0.712): o antigo test-runner invocava o dump de
 * .docx (dump-cobertura-3-modelos.mjs, já excluído do projeto) e lia o XML do
 * dump — mesma classe de problema que derrubou o build com exit 137.
 *
 * O dump já está gravado em scripts/cobertura-dumps/ e é a fonte do teste de
 * âncoras (src/services/coberturaModeloAnchors.test.ts). Este runner permanece
 * apenas como registro do log de QA e como no-op seguro.
 */
import { writeFileSync } from 'node:fs'
import { existsSync, readFileSync } from 'node:fs'

let prova = ''
try {
  const xmlPath = 'scripts/cobertura-dumps/cobertura-protege-aa440-document.xml'
  prova = existsSync(xmlPath)
    ? 'XML PROTEGE PRESENTE, ' + readFileSync(xmlPath, 'utf8').length + ' chars'
    : 'XML PROTEGE AUSENTE'
} catch (e) {
  prova = 'prova falhou: ' + String(e)
}
writeFileSync(
  'scripts/qa-log.txt',
  '[test-runner] no-op (dump saiu do caminho do build)\n' + prova,
  'utf8',
)
