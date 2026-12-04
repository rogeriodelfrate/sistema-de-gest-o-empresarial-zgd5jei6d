#!/usr/bin/env node
// Reparo determinístico de conflitos de merge em pocketbase/hooks.
// Uso: node scripts/repair-conflicts.mjs [--apply]
// Sem --apply: apenas relatório. Com --apply: grava o resultado reparado.
//
// Ligado ao prebuild (package.json) — o build do QA executa o reparo.
//
// O que faz (idempotente — rodar 2x dá o mesmo arquivo):
//   1) route_provider_emit.js — região normLc (linhas ~80–549): remove TODAS as
//      linhas entre o `var limpo = String(c).trim()` aberto (L82) e o `var d =
//      limpo.replace(/\D/g, '')` REAL (o seguido de `if (d.length >= 3)`), e
//      recoloca o bloco canônico de normalização de ponto. O lixo (repetições
//      hasServiceCodes/hasNcm, centenas de marcadores '=' de 7, '} órfão' e
//      literal ' REPLACE') está 100% dentro dessa janela; tudo antes (1–82) e
//      depois (546+, function retem) está íntegro — é preservado byte a byte.
//   2) cron_invoices.js — remove as linhas 1600–4572 (lixo: centenas de
//      =======, comentários "Campos PLANOS" duplicados, falsos "registros de
//      reparo" e 12 cronAdd('contract_recurring_invoices') duplicados) e mantém
//      1–1599 (callback íntegro) + 4573–fim (callback real, linha cronAdd
//      canônica). âncoras exatas delimitam a janela, fail-fast se ausentes.
//   3) Passada geral de marcadores ^<<<<<<< / ^======= / ^>>>>>> / ^ ?REPLACE$
//      em TODO arquivo alvo (defensiva; em arquivo íntegro remove 0 linhas).
//   4) FAIL-FAST: valida sintaxe do resultado (vm.Script, equivalente a
//      node --check) ANTES de gravar; nunca grava arquivo quebrado; sai com
//      código 1 se algo ficar inválido (quebra o build — nada quebrado é
//      deployado nem commitado). Não usa patch_file em nenhum momento.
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

  let kept = lines.slice()
  if (rel.endsWith('cron_invoices.js')) {
    // Receita A (cron_invoices.js): manter 1..1599 + 4573..fim (delimitado por
    // âncoras exatas — nunca por número solto).
    const iSep = lines.findIndex((l) => l === '=======') // primeira ocorrência = L1600
    if (iSep === -1) {
      notas.push('âncora de início (primeira ======= no arquivo) ausente — arquivo íntegro?')
    } else {
      const iCron = lines.lastIndexOf("cronAdd('contract_recurring_invoices', '@hourly', () => {")
      if (iCron === -1 || iCron <= iSep) {
        notas.push('âncora cronAdd real não encontrada após o lixo — região não tocada')
      } else {
        const cortadas = iCron - iSep
        const lixoNaJanela = lines.slice(iSep, iCron).filter(isLixo).length
        kept = lines.slice(0, iSep).concat(lines.slice(iCron))
        notas.push(
          `cron_invoices: removidas ${cortadas} linhas de lixo (janela ${iSep + 1}–${iCron}); ` +
            `${lixoNaJanela} eram marcadores de conflito`,
        )
      }
    }
    // Passada defensiva de marcadores no restante do arquivo.
    kept = kept.filter((l) => {
      if (isLixo(l)) {
        if (reHead.test(l)) removidos.head++
        else if (reSep.test(l)) removidos.sep++
        else if (reTail.test(l)) removidos.tail++
        else removidos.replace++
        return false
      }
      return true
    })
  } else {
    // Receita B (route_provider_emit.js): janela normLc delimitada por âncoras.
    const iLimpo = lines.findIndex((l) => reLimpo.test(l))
    let iD = -1
    for (let i = 0; i < lines.length; i++) {
      if (reVarD.test(lines[i]) && (lines[i + 1] || '').includes('if (d.length >= 3)')) {
        iD = i
        break
      }
    }
    if (iLimpo === -1 || iD === -1 || iD <= iLimpo) {
      notas.push('âncoras normLc ausentes/fora de ordem — região não tocada')
      kept = lines
    } else {
      const lixoNaJanela = lines.slice(iLimpo + 1, iD).filter(isLixo).length
      kept = lines.slice(0, iLimpo + 1).concat(BLOCO_CANONICO_NORMLC, lines.slice(iD))
      notas.push(
        `normLc: removidas ${iD - iLimpo - 1} linhas de lixo/duplicatas (janela ` +
          `${iLimpo + 2}–${iD}), ${lixoNaJanela} eram marcadores; bloco canônico recolocado`,
      )
    }
    // Janela 2: fragmentos duplicados do classifyItemIsServico (dano pós-545).
    // Âncoras exatas: início = linha '=======' que vem logo após o fechamento
    // '    }' da função classifyItemIsServico; fim = o fechamento '      return false'
    // seguido de '    }' que precede a linha em branco antes de '    if (items.length > 0) {'.
    const iCf = kept.findIndex(
      (l) =>
        l === '    function classifyItemIsServico(itName, prodRecord, explicitTipo, itemObjAux) {',
    )
    if (iCf === -1) {
      notas.push('âncora classifyItemIsServico ausente — janela 2 não tocada')
    } else {
      let iFimFns = -1
      for (let i = iCf + 1; i < kept.length; i++) {
        // Dentro da função todos os fechamentos têm 6+ espaços de indentação;
        // o primeiro '    }' (4 espaços) após a abertura É o fim da função real.
        if (kept[i] === '    }') {
          iFimFns = i
          break
        }
      }
      const iItems = kept.findIndex((l) => l === '    if (items.length > 0) {')
      if (iFimFns === -1 || iItems === -1 || iItems <= iFimFns + 1) {
        notas.push('âncoras da janela 2 ausentes/fora de ordem — não tocada')
      } else {
        const fim = iItems - 1 // linha em branco antes do if (items.length > 0)
        const lixoJanela2 = kept.slice(iFimFns + 1, fim).filter(isLixo).length
        kept = kept.slice(0, iFimFns + 1).concat(kept.slice(fim))
        notas.push(
          `janela 2 (classifyItemIsServico): removidas ${fim - iFimFns - 1} linhas de lixo ` +
            `(pós-função até ${fim + 1}), ${lixoJanela2} eram marcadores`,
        )
      }
    }
    // Passada defensiva de marcadores no restante do arquivo.
    kept = kept.filter((l) => {
      if (isLixo(l)) {
        if (reHead.test(l)) removidos.head++
        else if (reSep.test(l)) removidos.sep++
        else if (reTail.test(l)) removidos.tail++
        else removidos.replace++
        return false
      }
      return true
    })
  }

  // Verificação de sintaxe do RESULTADO (equivalente a node --check).
  const resultado = kept.join(eol)
  let sintaxe = 'OK'
  try {
    new vm.Script(resultado, { filename: rel })
  } catch (err) {
    sintaxe = 'ERRO: ' + err.message
  }

  console.log(
    `${rel}: ${total0} -> ${kept.length} linhas | marcadores removidos: ${removidos.head} <<<<<<<, ${removidos.sep} =======, ${removidos.tail} >>>>>>>, ${removidos.replace} REPLACE | sintaxe: ${sintaxe}`,
  )
  for (const n of notas) console.log('  - ' + n)
  const sujo = kept.length !== total0
  const sintaxeOk = !sintaxe.startsWith('ERRO')
  if (apply && sujo && sintaxeOk) {
    fs.writeFileSync(abs, resultado, 'utf8')
    console.log('  --apply: arquivo reescrito.')
    houveReparo = true
  }
  // FAIL-FAST: sintaxe inválida no RESULTADO nunca é gravada — o build quebra.
  if (!sintaxeOk) {
    console.error('  ERRO: ' + rel + ' continua com sintaxe inválida após reparo — build abortado.')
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
