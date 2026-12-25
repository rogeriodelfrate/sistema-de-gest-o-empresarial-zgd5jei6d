#!/usr/bin/env node
// Reparo determinístico do cabeçalho corrompido de src/pages/financial/InvoicesList.tsx
// (colisão de patch_file com linha '=======' — mesma classe de dano já reparada
// em pocketbase/hooks; aqui o alvo é um arquivo .tsx de 236 KB, grande demais
// para write_file, e uma linha '=======' literal que patch_file não consegue tocar).
//
// Uso: node scripts/repair-invoiceslist-header.mjs [--apply]
// Sem --apply: apenas relatório. Com --apply: grava o resultado reparado.
//
// O que faz (idempotente):
//   1) Localiza a janela de dano por âncoras EXATAS (nunca por número de linha):
//      início = linha 1 do arquivo ('import React, { useState...'), fim = a linha
//      'import { Link } from 'react-router-dom'' REAL (linha 7 hoje).
//      Tudo entre elas é lixo da colisão (imports truncados, '=======', '}', '...from 'react'').
//   2) Recoloca o cabeçalho canônico:
//        import React, { useState, useEffect, useMemo, useRef } from 'react'
//   3) Remove TODA linha '=======' literal que reste no arquivo (defensiva;
//      em arquivo íntegro remove 0 linhas).
//   4) FAIL-FAST: valida sintaxe do resultado com o parser oxc ANTES de gravar;
//      nunca grava arquivo quebrado; sai com código 1 se ficar inválido.
//      (vm.Script não compila TSX/ESM-tipado — oxc-parser, já em devDependencies,
//       é o mesmo parser do oxlint.)
//   5) Não usa patch_file em nenhum momento.
import fs from 'node:fs'
import path from 'node:path'
import { parseSync } from 'oxc-parser'

const root = process.cwd()
const apply = process.argv.includes('--apply')
const rel = 'src/pages/financial/InvoicesList.tsx'
const abs = path.join(root, rel)

const LINHA_REACT = "import React, { useState, useEffect, useMemo, useRef } from 'react'"
// Âncora do Link: aceita também imports combinados (ex.: useLocation junto),
// adicionados por edições legítimas do arquivo — o que importa é a presença
// de um import de react-router-dom trazendo Link.
const reAncoraLink = /^import \{ ?Link(?:,| ?\})[^']*'react-router-dom'$/
const ANCORA_LINK = "import { Link } from 'react-router-dom'"
const MARCADORES = [/^<{7,}$/, /^={7}$/, /^>{7,}$/, /^ ?REPLACE$/]
const isMarcador = (l) => MARCADORES.some((r) => r.test(l))

const raw = fs.readFileSync(abs, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(eol)

// Janela de dano: da linha 1 até a âncora do import do Link (exclusive).
let iLink = lines.findIndex((l) => reAncoraLink.test(l))
if (iLink === -1) iLink = lines.findIndex((l) => l === ANCORA_LINK)
if (iLink === -1) {
  console.error(
    `ERRO: âncora '${ANCORA_LINK}' (ou import combinado com Link) ausente em ${rel} — nada feito.`,
  )
  process.exit(1)
}

const janela = lines.slice(0, iLink)
const corrompida = janela.some((l) => isMarcador(l) || l === LINHA_REACT) || janela.length !== 1

if (!corrompida) {
  console.log(`${rel}: cabeçalho íntegro — nada a reparar (idempotência confirmada).`)
  process.exit(0)
}

const kept = [LINHA_REACT, ...lines.slice(iLink)]

// Passada defensiva: remove qualquer marcador de conflito restante no arquivo.
const marcadoresRemovidos = []
const keptLimpo = kept.filter((l) => {
  if (isMarcador(l)) {
    marcadoresRemovidos.push(l)
    return false
  }
  return true
})

const resultado = keptLimpo.join(eol)

// Fail-fast: valida sintaxe do RESULTADO (TSX) antes de gravar.
let sintaxe = 'OK'
try {
  parseSync(rel, resultado)
} catch (err) {
  sintaxe = 'ERRO: ' + (err && err.message ? err.message.split('\n')[0] : String(err))
}

console.log(
  `${rel}: ${lines.length} -> ${keptLimpo.length} linhas | janela de dano: linhas 1–${iLink} ` +
    `(${iLink} linhas de lixo recolocadas por 1 cabeçalho canônico) | ` +
    `marcadores restantes removidos: ${marcadoresRemovidos.length} | sintaxe: ${sintaxe}`,
)
if (!sintaxe.startsWith('OK')) {
  console.error('REPARO FALHOU: resultado com sintaxe inválida — nada gravado. Build abortado.')
  process.exit(1)
}
if (apply) {
  fs.writeFileSync(abs, resultado, 'utf8')
  console.log('--apply: arquivo reescrito com cabeçalho canônico.')
} else {
  console.log('DRY-RUN (use --apply para gravar)')
}
