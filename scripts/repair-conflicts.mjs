#!/usr/bin/env node
// Reparo determinístico de conflitos de merge em pocketbase/hooks.
// Uso: node scripts/repair-conflicts.mjs [--apply]
// Sem --apply: apenas relatório. Com --apply: remove do(s) arquivo(s):
//   - linhas exatamente '<<<<<<<...' (7+ '<')
//   - linhas exatamente '=======' (7 '=' e nada mais)
//   - linhas exatamente '>>>>>>>...' (7+ '>')
//   - a linha literal ' REPLACE' / 'REPLACE' (patch espúrio)
// Preserva TODO o resto byte a byte (inclusive conteúdo interno dos blocos).
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const apply = process.argv.includes('--apply')
const targets = files.length
  ? files
  : ['pocketbase/hooks/route_provider_emit.js', 'pocketbase/hooks/cron_invoices.js']

const reHead = /^<{7,}/
const reSep = /^={7}$/
const reTail = /^>{7,}/
const reReplace = /^ ?REPLACE$/

for (const rel of targets) {
  const abs = path.join(root, rel)
  const raw = fs.readFileSync(abs, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split(eol)
  const kept = []
  const report = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (reHead.test(l) || reSep.test(l) || reTail.test(l) || reReplace.test(l)) {
      report.push({ line: i + 1, text: l })
      continue
    }
    kept.push(l)
  }
  const counts = { head: 0, sep: 0, tail: 0, replace: 0 }
  for (const r of report) {
    if (reHead.test(r.text)) counts.head++
    else if (reSep.test(r.text)) counts.sep++
    else if (reTail.test(r.text)) counts.tail++
    else counts.replace++
  }
  console.log(
    `${rel}: ${report.length} linhas de lixo (${counts.head} <<<<<<<, ${counts.sep} =======, ${counts.tail} >>>>>>>, ${counts.replace} REPLACE); ${lines.length} -> ${kept.length} linhas`,
  )
  if (report.length) {
    console.log(`  primeira: L${report[0].line}: ${JSON.stringify(report[0].text)}`)
    console.log(
      `  última:   L${report[report.length - 1].line}: ${JSON.stringify(report[report.length - 1].text)}`,
    )
  }
  if (apply) {
    fs.writeFileSync(abs, kept.join(eol), 'utf8')
    console.log(`  --apply: arquivo reescrito.`)
  }
}
console.log(apply ? 'APLICADO' : 'DRY-RUN (use --apply para gravar)')
