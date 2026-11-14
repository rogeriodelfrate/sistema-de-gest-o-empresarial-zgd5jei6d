/**
 * Teste local do motor fiscal por natureza (v0.0.630) — puro Node, sem deps:
 *   node scripts/test-fiscal-natureza.mjs
 * Valida: perfis fiscais, natureza por texto, separação de notas por natureza
 * (CON-006: 3 notas), cIndOp pela natureza (incl. ignorar item sintético Misto R1).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, '..', 'pocketbase', 'hooks', 'lib_fiscal_natureza.js'), 'utf8')

// Executa a lib num sandbox: sem $app/routerAdd → sem hooks; expõe __libFiscalNatureza
const g = {}
// eslint-disable-next-line no-new-func
const sandbox = new Function('globalThis', src)
sandbox(g)
const lib = g.__libFiscalNatureza
if (!lib) {
  console.error('FALHA: lib __libFiscalNatureza não exposta')
  process.exit(1)
}

let falhas = 0
const check = (nome, got, esperado) => {
  const ok = JSON.stringify(got) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log((ok ? 'OK   ' : 'FALHA') + ' | ' + nome + ' → ' + JSON.stringify(got))
}

// Perfis
check('perfil manutenção', lib.PERFIS.manutencao.codigo_municipal, '07498')
check('perfil locação cIndOp', lib.PERFIS.locacao.cIndOp, '010103')
check('perfil software código', lib.PERFIS.software.codigo_municipal, '02800')
check('perfil software alíquota', lib.PERFIS.software.aliquota_iss_fixa, 2.9)

// Natureza por texto
check(
  'natureza locação por nome',
  lib.resolverNaturezaItem({ nome: 'Locação de motores' }),
  'locacao',
)
check(
  'natureza manutenção por nome',
  lib.resolverNaturezaItem({ nome: 'Manutenção preventiva' }),
  'manutencao',
)
check(
  'natureza software por nome',
  lib.resolverNaturezaItem({ nome: 'Licenciamento Condfy' }),
  'software',
)

// Separação de notas CON-006 (3 naturezas)
const con006 = [
  { nome: 'Manutenção preventiva motores', natureza: 'manutencao', quantidade: 1, subtotal: 7220 },
  { nome: 'Locação motores', natureza: 'locacao', quantidade: 1, subtotal: 1200 },
  { nome: 'Condfy', natureza: 'software', quantidade: 1, subtotal: 500 },
]
const grupos = lib.agruparItensPorNatureza(con006)
check(
  'CON-006 grupos (3 notas)',
  grupos.map((x) => [x.natureza, x.valor]),
  [
    ['manutencao', 7220],
    ['locacao', 1200],
    ['software', 500],
  ],
)

// cIndOp pela natureza
check('cIndOp CON-006 (misto → 100301)', lib.resolverCIndOpPorNatureza(null, con006), '100301')
check(
  'cIndOp locação pura',
  lib.resolverCIndOpPorNatureza(null, [{ nome: 'Locação', subtotal: 1000 }]),
  '010103',
)
check(
  'cIndOp por componentes_json (ignora sintético)',
  lib.resolverCIndOpPorNatureza({
    componentes_json: JSON.stringify(con006),
    itens_json: JSON.stringify([
      { nome: 'Componente principal: Manutenção (R$ 7220)', sintetico: 'true', subtotal: 8920 },
    ]),
  }),
  '100301',
)
check(
  'cIndOp contrato de locação pura (fallback contrato)',
  lib.resolverCIndOpPorNatureza({ valor_locacao_mensal: 1000 }, null),
  '010103',
)
check(
  'CON-006 locação isolada em nota própria → 010103',
  lib.resolverCIndOpPorNatureza(null, [
    { nome: 'Locação motores', natureza: 'locacao', subtotal: 1200 },
  ]),
  '010103',
)

console.log(falhas === 0 ? 'TODOS OS TESTES PASSARAM' : falhas + ' TESTE(S) FALHARAM')
process.exit(falhas === 0 ? 0 : 1)
