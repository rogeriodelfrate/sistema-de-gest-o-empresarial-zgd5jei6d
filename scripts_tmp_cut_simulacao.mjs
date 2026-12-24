// One-off surgical cut — run with: node scripts_tmp_cut_simulacao.mjs
import fs from 'node:fs'
const path = 'pocketbase/hooks/route_simulacao_emissao.js'
const lines = fs.readFileSync(path, 'utf8').split('\n')
const a = (i) => String(lines[i - 1] ?? '')
const fail = (msg) => {
  console.error('ANCHOR FAIL: ' + msg)
  process.exit(1)
}
// Valid handler ends at 877 (FIM DA BATERIA), 878 blank
if (!a(877).includes('FIM DA BATERIA conteúdo INLINADA')) fail('877: ' + JSON.stringify(a(877)))
if (a(878).trim() !== '') fail('878 not blank: ' + JSON.stringify(a(878)))
// Garbage starts at 879
if (a(879).trim() !== 'let passaram = 0') fail('879: ' + JSON.stringify(a(879)))
// Real tail: 1884 = unique valid call, 1885 blank, 1886 comment, 1901 closes handler
if (a(1884).trim() !== 'const relatorio = simExecutarBateria()')
  fail('1884: ' + JSON.stringify(a(1884)))
if (a(1885).trim() !== '') fail('1885 not blank')
if (!a(1886).includes('Cópia literal sem spread')) fail('1886: ' + JSON.stringify(a(1886)))
if (a(1901).trim() !== '})') fail('1901: ' + JSON.stringify(a(1901)))
// Cron section untouched below
if (!a(1921).includes("cronAdd('sim_emissao_prova'")) fail('1921: ' + JSON.stringify(a(1921)))
// Delete garbage 879..1883 (keep 1..878 + 1884..end)
const out = lines.slice(0, 878).concat(lines.slice(1883))
const text = out.join('\n')
const bad = text.split('\n').filter((l) => l.trim() === '=======')
if (bad.length > 0) fail(bad.length + ' conflict markers remain')
const relCalls = (text.match(/const relatorio = simExecutarBateria\(\)/g) || []).length
if (relCalls !== 1) fail('simExecutarBateria() call count = ' + relCalls + ' (expected 1)')
fs.writeFileSync(path, text)
console.log(
  'OK: cut lines 879-1883. Old lines:',
  lines.length,
  'New lines:',
  out.length,
  '| relCalls:',
  relCalls,
)
