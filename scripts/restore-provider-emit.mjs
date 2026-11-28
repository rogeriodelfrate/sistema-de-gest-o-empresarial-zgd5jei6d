/**
 * RESTAURAÇÃO DO HOOK DE EMISSÃO FISCAL (route_provider_emit.js)
 *
 * O corpo original do hook foi perdido por corrupção do working tree e substituído
 * por um placeholder 503. A fonte íntegra (v0.0.839, provada em produção) existe no
 * GitHub do projeto, em commit público. Este script baixa o conteúdo VERBATIM da URL
 * bruta, confere a hash git-blob (sha1('blob <size>\\0' + conteúdo)) e só então
 * substitui o placeholder no working tree.
 *
 * Idempotente: se o arquivo local já tem a hash esperada, não faz nada.
 * À prova de inferência: se o download falhar ou a hash NÃO bater, o script falha
 * com exit 1 e NÃO escreve nada — proibido reconstruir por inferência (decisão do
 * projeto: divergência silenciosa em endpoint fiscal é pior que indisponibilidade).
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const COMMIT = '50e67cfda9073a192b5170afb52dc3b82cf109bf'
const RAW_URL =
  'https://raw.githubusercontent.com/rogeriodelfrate/sistema-de-gest-o-empresarial-zgd5jei6d/' +
  COMMIT +
  '/pocketbase/hooks/route_provider_emit.js'
const API_URL =
  'https://api.github.com/repos/rogeriodelfrate/sistema-de-gest-o-empresarial-zgd5jei6d/contents/' +
  'pocketbase/hooks/route_provider_emit.js?ref=' +
  COMMIT

// Hash git-blob do arquivo íntegro (via API contents: campo "sha", size 215352).
const EXPECTED_GIT_BLOB_SHA1 = '4c9cc02c11d5c3d82314b2be86489e458ba2ee0d'
const EXPECTED_SIZE = 215352

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = path.join(ROOT, 'pocketbase', 'hooks', 'route_provider_emit.js')

function gitBlobSha1(buf) {
  const header = Buffer.from('blob ' + buf.length + '\0', 'utf8')
  return crypto
    .createHash('sha1')
    .update(Buffer.concat([header, buf]))
    .digest('hex')
}

async function fetchRaw(url, asJson) {
  const res = await fetch(url, {
    headers: asJson
      ? { 'User-Agent': 'skip-restore-hook', Accept: 'application/vnd.github+json' }
      : { 'User-Agent': 'skip-restore-hook' },
    signal: AbortSignal.timeout(60000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' em ' + url)
  return asJson ? res.json() : new Uint8Array(await res.arrayBuffer())
}

async function obterConteudoIntegro() {
  // 1ª via: raw.githubusercontent (bytes exatos, sem base64).
  try {
    const bytes = await fetchRaw(RAW_URL, false)
    if (
      bytes.length === EXPECTED_SIZE &&
      gitBlobSha1(Buffer.from(bytes)) === EXPECTED_GIT_BLOB_SHA1
    ) {
      return bytes
    }
    console.log(
      '[restore-provider-emit] raw veio com tamanho/hash inesperada (' +
        bytes.length +
        ' bytes) — tentando via API contents (base64).',
    )
  } catch (err) {
    console.log('[restore-provider-emit] raw falhou (' + err.message + ') — tentando API contents.')
  }

  // 2ª via: API contents pública, campo "content" em base64.
  const meta = await fetchRaw(API_URL, true)
  if (!meta || typeof meta.content !== 'string' || meta.encoding !== 'base64') {
    throw new Error('API contents não retornou content base64 como esperado')
  }
  if (meta.sha !== EXPECTED_GIT_BLOB_SHA1 || meta.size !== EXPECTED_SIZE) {
    throw new Error('API contents devolveu sha/size inesperados: ' + meta.sha + ' / ' + meta.size)
  }
  return Buffer.from(meta.content.replace(/\n/g, ''), 'base64')
}

function verificarIntegridade(texto) {
  const erros = []
  const linhas = texto.split('\n')
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    if (l.startsWith('<<<<<<<') || l.startsWith('>>>>>>>') || /^=======\s*$/.test(l)) {
      erros.push('marca de conflito na linha ' + (i + 1) + ': ' + l.slice(0, 60))
    }
  }
  const exigidos = [
    "routerAdd('POST', '/backend/v1/fiscal/emit'",
    '__inlineDeterminarRetencaoIss',
    'buildNfseNacionalTributoCampos',
  ]
  for (const e of exigidos) {
    if (texto.indexOf(e) === -1) erros.push('símbolo exigido ausente: ' + e)
  }
  const proibidos = ['HOOK_FISCAL_EM_RESTAURACAO']
  for (const p of proibidos) {
    if (texto.indexOf(p) !== -1) erros.push('resto de placeholder presente: ' + p)
  }
  if (!texto.startsWith('// pocketbase/hooks/route_provider_emit.js')) {
    erros.push('primeira linha não bate com o cabeçalho da fonte íntegra')
  }
  return erros
}

async function main() {
  const existe = fs.existsSync(TARGET)
  const atual = existe ? fs.readFileSync(TARGET) : null
  if (atual && gitBlobSha1(atual) === EXPECTED_GIT_BLOB_SHA1) {
    console.log(
      '[restore-provider-emit] route_provider_emit.js já está íntegro (blob ' +
        EXPECTED_GIT_BLOB_SHA1.slice(0, 12) +
        ') — nada a fazer.',
    )
    return
  }

  console.log(
    '[restore-provider-emit] arquivo atual difere da fonte íntegra (placeholder?) — restaurando de ' +
      COMMIT.slice(0, 9) +
      '…',
  )

  const bytes = await obterConteudoIntegro()
  if (bytes.length !== EXPECTED_SIZE || gitBlobSha1(bytes) !== EXPECTED_GIT_BLOB_SHA1) {
    throw new Error(
      'conteúdo baixado NÃO confere com a hash esperada (size ' +
        bytes.length +
        ', blob ' +
        gitBlobSha1(bytes) +
        ') — nada será escrito.',
    )
  }

  const texto = Buffer.from(bytes).toString('utf8')
  const erros = verificarIntegridade(texto)
  if (erros.length > 0) {
    throw new Error('integridade estrutural falhou: ' + erros.join(' | '))
  }

  // Escrita atômica: tmp + rename, nunca truncando o alvo em caso de falha.
  const tmp = TARGET + '.tmp-restauracao'
  fs.writeFileSync(tmp, bytes)
  fs.renameSync(tmp, TARGET)

  const posRouter = texto.indexOf("routerAdd('POST', '/backend/v1/fiscal/emit'")
  const linhas = texto.split('\n').length
  console.log(
    '[restore-provider-emit] RESTAURADO: ' +
      bytes.length +
      ' bytes, ' +
      linhas +
      ' linhas, blob sha1 ' +
      EXPECTED_GIT_BLOB_SHA1.slice(0, 12) +
      ', routerAdd do emit na linha ' +
      texto.slice(0, posRouter).split('\n').length +
      '.',
  )
}

main().catch((err) => {
  console.error('[restore-provider-emit] FALHA: ' + err.message)
  console.error(
    '[restore-provider-emit] Nada foi escrito. Emissão permanece indisponível (placeholder).',
  )
  process.exit(1)
})
