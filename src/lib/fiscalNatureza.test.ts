/**
 * Espelho em vitest das asserções de `scripts/test-fiscal-natureza.mjs`
 * (motor fiscal por natureza, v0.0.630). Executa a lib do hook EXATAMENTE
 * como na VM Goja do PocketBase (sandbox sem $app/routerAdd) e roda no QA.
 *
 * Espelha também `scripts/test-fiscal-natureza.mjs` (puro Node, sem deps):
 *   node scripts/test-fiscal-natureza.mjs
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
    agruparItensPorNatureza: (
      itens: unknown[],
    ) => { natureza: string; valor: number; itens: unknown[] }[]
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
  })

  it('natureza por texto: locacao / manutencao / software', () => {
    expect(lib!.resolverNaturezaItem({ nome: 'Locação de motores' })).toBe('locacao')
    expect(lib!.resolverNaturezaItem({ nome: 'Manutenção preventiva' })).toBe('manutencao')
    expect(lib!.resolverNaturezaItem({ nome: 'Licenciamento Condfy' })).toBe('software')
  })

  it('CON-006: agruparItensPorNatureza separa 3 notas', () => {
    const con006 = [
      {
        nome: 'Manutenção preventiva motores',
        natureza: 'manutencao',
        quantidade: 1,
        subtotal: 7220,
      },
      { nome: 'Locação motores', natureza: 'locacao', quantidade: 1, subtotal: 1200 },
      { nome: 'Condfy', natureza: 'software', quantidade: 1, subtotal: 500 },
    ]
    const grupos = lib!.agruparItensPorNatureza(con006)
    expect(grupos.map((x) => [x.natureza, x.valor])).toEqual([
      ['manutencao', 7220],
      ['locacao', 1200],
      ['software', 500],
    ])
  })

  it('cIndOp pela natureza (itens, componentes_json e fallback contrato)', () => {
    const con006 = [
      { nome: 'Manutenção preventiva motores', natureza: 'manutencao', subtotal: 7220 },
      { nome: 'Locação motores', natureza: 'locacao', subtotal: 1200 },
      { nome: 'Condfy', natureza: 'software', subtotal: 500 },
    ]
    // Nota mista (qualquer outra natureza presente) -> 100301
    expect(lib!.resolverCIndOpPorNatureza(null, con006)).toBe('100301')
    // Nota exclusiva de locação -> 010103
    expect(lib!.resolverCIndOpPorNatureza(null, [{ nome: 'Locação', subtotal: 1000 }])).toBe(
      '010103',
    )
    // componentes_json manda; item sintético do Misto R1 é ignorado
    expect(
      lib!.resolverCIndOpPorNatureza(
        {
          componentes_json: JSON.stringify(con006),
          itens_json: JSON.stringify([
            {
              nome: 'Componente principal: Manutenção (R$ 7220)',
              sintetico: 'true',
              subtotal: 8920,
            },
          ]),
        },
        null,
      ),
    ).toBe('100301')
    // Locação pura pelo contrato (fallback tipo_contrato)
    expect(lib!.resolverCIndOpPorNatureza({ valor_locacao_mensal: 1000 }, null)).toBe('010103')
    // Locação isolada em nota própria -> 010103
    expect(
      lib!.resolverCIndOpPorNatureza(null, [
        { nome: 'Locação motores', natureza: 'locacao', subtotal: 1200 },
      ]),
    ).toBe('010103')
  })
})
