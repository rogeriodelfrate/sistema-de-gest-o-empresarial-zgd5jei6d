/**
 * Verificação funcional do algoritmo point-in-polygon do Rodízio Municipal de SP.
 * - Extrai os vértices [lat, lon] do módulo real (src/lib/rodizioSp.ts) por regex
 * - Garante que nenhum vértice contenha expressão condicional acidental (ex: "-23.518 ? -46.702 : 0")
 * - Garante coordenadas plausíveis dentro da região de São Paulo
 * - Reimplementa o ray-casting idêntico ao módulo e valida pontos conhecidos dentro/fora da área
 *
 * FORA DO CAMINHO DO BUILD (v0.0.712): o prebuild é APENAS sync de versão/backend-config/sw.
 * Este script roda somente sob flag manual — RODE COM:
 *   VERIFICACOES_DEV=1 node scripts/verify-rodizio.mjs
 * Sem a flag, sai como no-op (exit 0) e o build não toca em dados geográficos.
 */
import fs from 'node:fs'
import path from 'node:path'

if (process.env.VERIFICACOES_DEV !== '1') {
  console.log(
    '[verify-rodizio] pulado no build — verificação manual: VERIFICACOES_DEV=1 node scripts/verify-rodizio.mjs',
  )
  process.exit(0)
}

const src = fs.readFileSync(path.resolve('src/lib/rodizioSp.ts'), 'utf8')

// Extrai os pares [lat, lon] do polígono SP_CENTRO_EXPANDIDO_POLYGON diretamente do arquivo real
const start = src.indexOf('SP_CENTRO_EXPANDIDO_POLYGON')
const end = src.indexOf(']', src.indexOf('Fechamento', start))
const block = src.slice(start, end)
const matches = [...block.matchAll(/\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/g)]
const polygon = matches.map((m) => [parseFloat(m[1]), parseFloat(m[2])])

function fail(msg) {
  console.error('FAIL: ' + msg)
  process.exit(1)
}

if (polygon.length < 3) fail(`polígono extraído tem menos de 3 vértices (${polygon.length})`)

// Garante que não há expressão condicional acidental (" ? ") em nenhum vértice do polígono
if (block.includes('?')) {
  fail('expressão condicional encontrada no bloco do polígono (possível no-constant-condition)!')
}

// Garante coordenadas plausíveis (região de São Paulo: lat ~-24..-23, lon ~-47..-46)
const todasValidas = polygon.every(([lat, lon]) => lat < -23 && lat > -24 && lon < -46 && lon > -47)
if (!todasValidas) fail('existem vértices com coordenadas implausíveis (fora da região de SP)!')

console.log(
  `Polígono do Centro Expandido extraído com ${polygon.length} vértices válidos [lat, lon].`,
)

// ---- Implementação idêntica ao isPointInPolygon do módulo real (ray-casting) ----
function isPointInPolygon(lat, lon, poly) {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return false
  let inside = false
  const n = poly.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i][0]
    const yi = poly[i][1]
    const xj = poly[j][0]
    const yj = poly[j][1]
    const intersect =
      yi > lon !== yj > lon && lat < ((xj - xi) * (lon - yi)) / (yj - yi + 0.0000000001) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const casos = [
  { nome: 'Av. Paulista, 1000 (dentro)', lat: -23.5614, lon: -46.6559, esperadoDentro: true },
  { nome: 'Praça da Sé (dentro)', lat: -23.5505, lon: -46.6333, esperadoDentro: true },
  { nome: 'Vila Mariana (dentro)', lat: -23.5905, lon: -46.6401, esperadoDentro: true },
  {
    nome: 'Lapa / Água Branca (dentro, próximo ao Cebolinha)',
    lat: -23.525,
    lon: -46.695,
    esperadoDentro: true,
  },
  {
    nome: 'Aeroporto de Congonhas (fora — sul)',
    lat: -23.6266,
    lon: -46.6554,
    esperadoDentro: false,
  },
  { nome: 'Santana (fora — norte do Tietê)', lat: -23.4766, lon: -46.6254, esperadoDentro: false },
  {
    nome: 'Morumbi / Giovanni Gronchi (fora — sudoeste)',
    lat: -23.6186,
    lon: -46.7186,
    esperadoDentro: false,
  },
  { nome: 'Itaquera (fora — leste)', lat: -23.5405, lon: -46.4657, esperadoDentro: false },
  { nome: 'Santo Amaro (fora — sul)', lat: -23.6529, lon: -46.7095, esperadoDentro: false },
]

let falhas = 0
for (const c of casos) {
  const dentro = isPointInPolygon(c.lat, c.lon, polygon)
  const passou = dentro === c.esperadoDentro
  console.log(
    `${passou ? 'PASS' : 'FAIL'} — ${c.nome}: dentro=${dentro}, esperado=${c.esperadoDentro}`,
  )
  if (!passou) falhas++
}

console.log(`\nVerificação do Rodízio SP concluída: ${casos.length - falhas} PASS, ${falhas} FAIL`)
if (falhas > 0) process.exit(1)
