// Repara a região corrompida do classifyItemIsServico em route_provider_emit.js
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'pocketbase/hooks/route_provider_emit.js'
const lines = readFileSync(path, 'utf8').split('\n')

let start = -1
let end = -1
for (let i = 0; i < lines.length; i++) {
  const t = lines[i].trim()
  if (
    start === -1 &&
    (t === 'if (hasNcm && !hasServiceCodes) return false' ||
      t === 'if (hasServiceCodes) return true') &&
    lines[i - 1] &&
    lines[i - 1].trim().endsWith(')')
  ) {
    start = i // 0-based: primeira linha suja
  }
}
for (let i = Math.max(start, 0); i < lines.length; i++) {
  if (lines[i] === '    if (items.length > 0) {') {
    end = i // 0-based: primeira linha boa depois da sujeira
    break
  }
}
if (start === -1 || end === -1 || end <= start) {
  console.error('Não encontrei limites: start=' + (start + 1) + ' end=' + (end + 1))
  process.exit(1)
}
console.log('Região suja: linhas ' + (start + 1) + ' a ' + end + ' (substituindo)')

const cleanBlock = [
  '      if (hasServiceCodes) return true',
  '      if (hasNcm && !hasServiceCodes) return false',
  '',
  "      const lower = String(itName || '')",
  '        .toLowerCase()',
  '        .trim()',
  '      if (',
  "        lower.startsWith('instala') ||",
  "        lower.startsWith('manuten') ||",
  "        lower.startsWith('configura') ||",
  "        lower.startsWith('visita') ||",
  "        lower.startsWith('serviço') ||",
  "        lower.startsWith('servico') ||",
  "        lower.startsWith('mão de obra') ||",
  "        lower.startsWith('mao de obra') ||",
  "        lower.includes('reparação') ||",
  "        lower.includes('reparacao')",
  '      ) {',
  '        return true',
  '      }',
  '      return false',
  '    }',
  '',
]

const out = lines.slice(0, start).concat(cleanBlock, lines.slice(end))
writeFileSync(path, out.join('\n'))
console.log('OK — classifyItemIsServico reescrito de forma limpa.')
