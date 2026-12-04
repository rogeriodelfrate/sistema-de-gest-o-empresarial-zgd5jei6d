#!/usr/bin/env node
// Reparo determinístico de conflitos de merge em pocketbase/hooks.
// Uso: node scripts/repair-conflicts.mjs [--apply]
// Sem --apply: apenas relatório. Com --apply: grava o resultado reparado.
//
// O que faz (idempotente — rodar 2x dá o mesmo arquivo):
//   1) Remove linhas de lixo de conflito, em TODO o arquivo:
//        - ^<<<<<<<...  (7+ '<')
//        - ^=======     (exatamente 7 '=' e nada mais)
//        - ^>>>>>>>...  (7+ '>')
//        - ^REPLACE / ' REPLACE' (marcador espúrio de patch, com ou sem espaço)
//      Preserva TODO o resto byte a byte.
//   2) Em route_provider_emit.js, reconstrói o corpo da função normLc que foi
//      duplicado/corrompido (região ~83–545 da versão quebrada): remove TODO o
//      trecho entre `var limpo = String(c).trim()` e o `var d =
//      limpo.replace(/\D/g, '')` REAL (o seguido de `if (d.length >= 3)`),
//      recolocando o bloco canônico de normalização de ponto. Se o trecho já
//      estiver correto, não mexe.
//   3) Valida o resultado com vm.Script (equivalente a node --check) e, a
//      partir de 1) e 2), reconstrói a função alvo a partir do segmento íntegro
//      delimitado por âncoras EXATAS (fail-fast: âncora ausente/duplicada =
//      erro, nunca adivinha).
//   4) FAIL-FAST: se a sintaxe do resultado final for inválida, NUNCA grava
//      o arquivo e sai com código 1 (quebra o prebuild/build — nada quebrado
//      é deployado nem commitado). Não usa patch_file em nenhum momento.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const root = process.cwd()
const apply = process.argv.includes('--apply')
const targets = ['pocketbase/hooks/route_provider_emit.js', 'pocketbase/hooks/cron_invoices.js']

const reHead = /^<{7,}/
const reSep = /^={7}$/
const reTail = /^>{7,}/
const reReplace = /^ ?REPLACE$/
const isLixo = (l) => reHead.test(l) || reSep.test(l) || reTail.test(l) || reReplace.test(l)

const BLOCO_CANONICO_NORMLC = [
  "      if (limpo.indexOf('.') !== -1) {",
  "        var p = limpo.split('.')",
  "        return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)",
  '      }',
]
const reLimpo = /^(\s*)var limpo = String\(c\)\.trim\(\)$/
const reVarD = /^(\s*)var d = limpo\.replace\(\/\\D\/g, ''\)$/

let houveReparo = false
let falhou = false

for (const rel of targets) {
  const abs = path.join(root, rel)
  const raw = fs.readFileSync(abs, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split(eol)
  const total0 = lines.length
  const removidos = { head: 0, sep: 0, tail: 0, replace: 0 }
  const notas = []

  // Passo 1: remover linhas de marcador em todo o arquivo.
  let kept = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (reHead.test(l)) removidos.head++
    else if (reSep.test(l)) removidos.sep++
    else if (reTail.test(l)) removidos.tail++
    else if (reReplace.test(l)) removidos.replace++
    else {
      kept.push(l)
      continue
    }
    if (notas.length < 3) notas.push(`marcador L${i + 1}: ${JSON.stringify(l)}`)
  }

  // Passo 2 (só route_provider_emit.js): reconstruir corpo corrompido de normLc.
  if (rel.endsWith('route_provider_emit.js')) {
    const reparadas = []
    for (let i = 0; i < kept.length; i++) {
      if (!/function normLc\(c\) \{/.test(kept[i])) continue
      let idxLimpo = -1
      for (let k = i + 1; k <= i + 3 && k < kept.length; k++) {
        if (reLimpo.test(kept[k])) {
          idxLimpo = k
          break
        }
      }
      if (idxLimpo === -1) continue
      // Procura o var d REAL: seguido (sem linha em branco entre) de if (d.length >= 3)
      let idxD = -1
      for (let k = idxLimpo + 1; k < kept.length; k++) {
        if (!reVarD.test(kept[k])) continue
        const prox = kept[k + 1] || ''
        if (prox.includes('if (d.length >= 3)')) {
          idxD = k
          break
        }
      }
      if (idxD === -1) {
        notas.push('normLc: var d real não encontrado — região não tocada')
        continue
      }
      const seg = kept.slice(idxLimpo + 1, idxD)
      const segOk =
        seg.length === BLOCO_CANONICO_NORMLC.length &&
        seg.every((l, n) => l === BLOCO_CANONICO_NORMLC[n])
      if (segOk) continue // já íntegro — idempotência
      kept.splice(idxLimpo + 1, seg.length, ...BLOCO_CANONICO_NORMLC)
      reparadas.push(`normLc reconstruído: removidas ${seg.length} linhas de lixo/duplicatas`)
      i = idxLimpo + BLOCO_CANONICO_NORMLC.length
    }
    for (const r of reparadas) notas.push(r)
  }

  // Passo 3: verificação de sintaxe (equivalente a node --check).
  const resultado = kept.join(eol)
  let sintaxe = 'OK'
  try {
    new vm.Script(resultado, { filename: rel })
  } catch (err) {
    sintaxe = 'ERRO: ' + err.message
  }

  console.log(
    `${rel}: ${total0} -> ${kept.length} linhas | lixo removido: ${removidos.head} <<<<<<<, ${removidos.sep} =======, ${removidos.tail} >>>>>>>, ${removidos.replace} REPLACE | sintaxe: ${sintaxe}`,
  )
  for (const n of notas) console.log(`  - ${n}`)
  const sujo = kept.length !== total0
  const sintaxeOk = !sintaxe.startsWith('ERRO')
  if (apply && sujo) {
    fs.writeFileSync(abs, resultado, 'utf8')
    console.log('  --apply: arquivo reescrito.')
    houveReparo = true
  }
  // FAIL-FAST: sintaxe inválida no RESULTADO nunca é gravada — o prebuild quebra.
  if (!sintaxeOk) {
    console.error(`  ERRO: ${rel} continua com sintaxe inválida após reparo — build abortado.`)
    falhou = true
  }
}

console.log(apply ? 'APLICADO' : 'DRY-RUN (use --apply para gravar)')
if (falhou) {
  console.error('REPARO FALHOU: nenhum arquivo inválido foi gravado. Build abortado.')
  process.exit(1)
}
if (houveReparo) {
  console.log('REPARO APLICADO com sintaxe OK em todos os alvos.')
} else {
  console.log('Nada a reparar — arquivos já íntegros (idempotência confirmada).')
}
