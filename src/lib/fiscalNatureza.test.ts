/**
 * Espelho em vitest das asserções de `scripts/test-fiscal-natureza.mjs`
 * (motor fiscal por natureza, v0.0.630). Executa a lib do hook EXATAMENTE
 * como na VM Goja do PocketBase (sandbox sem $app/routerAdd) e roda no QA.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, it, expect } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(
  join(here, '..', '..', 'pocketbase', 'hooks', 'lib_fiscal_natureza.js'),
  'utf8',
)

// Executa a lib num sandbox: sem $app/routerAdd -> sem hooks; expoe __libFiscalNatureza
function loadLib() {
  const g: Record<string, unknown> = {}
  // eslint-disable-next-line no-new-func
  const sandbox = new Function('globalThis', src)
  sandbox(g)
  return g.__libFiscalNatureza as {
    resolverNaturezaItem: (it: unknown) => string
    perfilDaNatureza: (nat: string) => Record<string, unknown>
    resolverCIndOpPorNatureza: (contrato: unknown, itens: unknown) => string | null
    agruparItensPorNatureza: (itens: unknown[]) => { natureza: string; valor: number; itens: unknown[] }[]
    PERFIS: Record<string, Record<string, unknown>>
  } | null
}

describe('Motor fiscal por natureza (lib_fiscal_natureza.js)', () => {
  const lib = loadLib()

  it('lib exposta no sandbox', () => {
    expect(lib).not.toBeNull()
  })

  it('perfis: manutencao 100301/14.01/07498; locacao 010103; software 02800/2,9%', () => {
    expect(lib!.PERFIS.manutencao.codigo_municipal).toBe('07498')
    expect(lib!.PERFIS.manutencao.cIndOp).toBe('100301')
    expect(lib!.PERFIS.locacao.cIndOp).toBe('010103')
    expect(lib!.PERFIS.software.codigo_municipal).toBe('02800')
    expect(lib!.PERFIS.software.aliquota_iss_fixa).toBe(2.9)
    expect(lib!.PERFIS.software.cIndOp).toBe('100301')
    expect(lib!.PERFIS.software.lc116).toBe('1.05')
et  })
