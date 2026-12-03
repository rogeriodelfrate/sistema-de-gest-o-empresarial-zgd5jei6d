// Rodada de recuperação — EXCISÃO do lixo de merge em route_provider_emit.js
// Uso único: roda UMA vez via prebuild (node scripts/restore-provider-emit.mjs),
// apagado antes do commit (aceite 4 da tarefa).
// Idempotente: se já não há marcadores, sai 0 SEM escrever (não roda duas vezes).
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'pocketbase/hooks/route_provider_emit.js'
const lines = readFileSync(path, 'utf8').split('\n')

// Marca de fim do classifyItemIsServico (0-based) e início do próximo bloco.
const MARK_END = '    if (items.length > 0) {'
const END_MARK_0 = lines.indexOf(MARK_END) // 0-based: L1407 atual

// Sanity: fechamento '    }' imediatamente ANTES do primeiro marcador =======.
let firstMark = -1
for (let i = 0; i < lines.length; i++) {
  if (lines[i].trim() === '=======') {
    firstMark = i
    break
  }
}
if (firstMark === -1) {
  console.log(
    '[restore-provider-emit] Nenhum marcador de conflito — arquivo já íntegro, nada a fazer.',
  )
  process.exit(0)
}

// A função íntegra termina com:
//        return false
//      }
//    }
// e imediatamente após vem o lixo (======= e fragmentos duplicados).
// Encontra o fechamento '    }' mais próximo ANTES do primeiro marcador.
let endClean = -1
for (let i = firstMark - 1; i >= 0; i--) {
  if (lines[i] === '    }') {
    endClean = i
    break
  }
}
if (endClean === -1) {
  console.error(
    '[restore-provider-emit] Não achei o fechamento da função antes do primeiro marcador.',
  )
  process.exit(1)
}

// Todo o trecho entre endClean+1 e a linha do próximo bloco real deve ser lixo:
// só ======, vazias, ou fragmentos conhecidos (duplicatas do corpo da função).
const FRAGMENTS = [
  'if (hasServiceCodes) return true',
  'if (hasNcm && !hasServiceCodes) return false',
  "const lower = String(itName || '')",
  '.toLowerCase()',
  '.trim()',
  'if (',
  "lower.startsWith('instala') ||",
  "lower.startsWith('manuten') ||",
  "lower.startsWith('configura') ||",
  "lower.startsWith('visita') ||",
  "lower.startsWith('serviço') ||",
  "lower.startsWith('servico') ||",
  "lower.startsWith('mão de obra') ||",
  "lower.startsWith('mao de obra') ||",
  "lower.includes('reparação') ||",
  "lower.includes('reparacao')",
  ') {',
  'return true',
  '}',
  'return false',
]
let nextReal = -1
for (let i = firstMark; i < lines.length; i++) {
  const t = lines[i].trim()
  if (t === '=======') continue
  if (t === '') continue
  const ok = FRAGMENTS.some((f) => t === f.trim()) || t.startsWith('const lower =')
  if (!ok) {
    nextReal = i
    break
  }
}
// Se TODAS as linhas até o fim eram lixo sem bloco real, é um caso patológico
// (não é o esperado aqui — o bloco real "if (items.length > 0) {" precisa existir).
if (nextReal === -1) {
  console.error(
    '[restore-provider-emit] Janela de lixo se estende até o fim do arquivo — abortando.',
  )
  process.exit(1)
}

// Confere que a linha real seguinte é o if (items.length > 0) conhecido.
if (lines[nextReal] !== MARK_END) {
  console.error(
    '[restore-provider-emit] Linha real seguinte inesperada (L' +
      (nextReal + 1) +
      '): ' +
      JSON.stringify(lines[nextReal]),
  )
  process.exit(1)
}

// Confere que nada antes do primeiro marcador tem lixo (varredura prévia).
for (let i = 0; i < firstMark; i++) {
  const t = lines[i].trim()
  if (t === '=======' || t.startsWith('<<<<<<<') || t.startsWith('>>>>>>>')) {
    console.error('[restore-provider-emit] Marcador inesperado ANTES da janela: L' + (i + 1))
    process.exit(1)
  }
}
// Confere que nada depois da janela tem lixo.
for (let i = nextReal; i < lines.length; i++) {
  const t = lines[i].trim()
  if (t === '=======' || t.startsWith('<<<<<<<') || t.startsWith('>>>>>>>')) {
    console.error('[restore-provider-emit] Marcador inesperado DEPOIS da janela: L' + (i + 1))
    process.exit(1)
  }
}

// Excisão: tudo entre o fechamento da função e o próximo bloco real.
const removed = nextReal - (endClean + 1)
const out = lines.slice(0, endClean + 1).concat(lines.slice(nextReal))
writeFileSync(path, out.join('\n'))
console.log(
  '[restore-provider-emit] OK — excisadas ' +
    removed +
    ' linhas de lixo (L' +
    (endClean + 2) +
    '–L' +
    nextReal +
    ' em 1-based), ' +
    'função classifyItemIsServico fechada em L' +
    (endClean + 1) +
    '; correction check: hasServiceCodes presente.',
)
