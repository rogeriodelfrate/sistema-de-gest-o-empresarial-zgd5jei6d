/**
 * Prova da v0.0.1058: a descrição do projeto sai no bloco DADOS DO PROJETO da
 * Lista de Materiais. Rodar: node scripts/verify-materials-pdf-description.mjs
 *
 * Importa o módulo REAL (proposalMaterialsPdfExport.ts) com tsx, gera o PDF em
 * Node com pb mockado (igual aos testes .ts do projeto) e extrai os operadores
 * de texto do PDF bruto, decodificando strings literais entre parênteses.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
require('tsx/cjs')

process.env.VITE_BACKEND_URL_BASE = process.env.VITE_BACKEND_URL_BASE || 'https://pb.example'

const pbStub = {
  collection(name) {
    return {
      async getOne(id, opts) {
        if (name === 'proposals') {
          // Caso do usuário: proposal.descricao VAZIA, descrição no orçamento
          if (id === 'proposta-sem-descricao') {
            return {
              id,
              numero: 'PRP-0001/25',
              descricao: '',
              cliente: 'cli1',
              orcamento_origem: 'orc1',
              endereco_execucao: '',
              expand: {
                orcamento_origem: { id: 'orc1', ambiente: 'Ampliação do sistema de CFTV' },
              },
            }
          }
          // Caso padrão: descrição na própria proposta
          return {
            id,
            numero: 'PRP-0002/25',
            descricao: 'Implantação de controle de acesso - Bloco B',
            cliente: 'cli1',
            orcamento_origem: 'orc2',
            endereco_execucao: '',
            expand: {},
          }
        }
        if (name === 'customers') return { id: id, nome_razao: 'Cliente Exemplo LTDA' }
        return {}
      },
      async getFullList(opts) {
        if (name === 'quote_items') {
          return [
            {
              id: 'i1',
              nome_item: 'Câmera IP Dome 4MP',
              quantidade: 8,
              expand: { produto: { nome: 'Câmera IP Dome 4MP' } },
            },
            {
              id: 'i2',
              nome_item: 'Cabo de rede Cat 6 (m)',
              quantidade: 300,
              expand: {},
            },
          ]
        }
        if (name === 'company_settings') return []
        return []
      },
    }
  },
}

// Substituir a instância exportada pb pelo stub antes de importar o exportador
// (client.ts exporta `export const pb = new PocketBase(...)` — bindings ES vivos,
// o getter no namespace cobre todos os importadores que leem pb depois).
const pbClientMod = await import('../src/lib/pocketbase/client.ts')
Object.defineProperty(pbClientMod, 'pb', {
  configurable: true,
  get() {
    return pbStub
  },
})

const mod = await import('../src/services/proposalMaterialsPdfExport.ts')
const { generateProposalMaterialsPdfBlob } = mod

let failures = 0
function check(label, cond) {
  console.log(`${cond ? 'OK ' : 'FALHOU'} - ${label}`)
  if (!cond) failures++
}

function extractPdfText(bytes) {
  const raw = Buffer.from(bytes).toString('latin1')
  const texts = []
  const re = /\((?:[^()\\]|\\.)*\)\s*Tj/g
  for (const m of raw.matchAll(re)) {
    const inner = m[0].slice(1, m[0].lastIndexOf(')'))
    texts.push(inner.replace(/\\([()\\])/g, '$1').replace(/\\n/g, ' '))
  }
  return texts.join('\n')
}

for (const [caseId, expect, expectEmpty] of [
  [
    'proposta-sem-descricao',
    ['Cliente Exemplo LTDA', 'Ampliação do sistema de CFTV', 'Câmera IP Dome 4MP'],
    [],
  ],
  [
    'proposta-com-descricao',
    [
      'Cliente Exemplo LTDA',
      'Implantação de controle de acesso - Bloco B',
      'Cabo de rede Cat 6 (m)',
    ],
    [],
  ],
]) {
  const blob = await generateProposalMaterialsPdfBlob(caseId)
  const buf = new Uint8Array(await blob.arrayBuffer())
  const text = extractPdfText(buf)
  check(`${caseId}: PDF gerado não vazio (${buf.length} bytes)`, buf.length > 1000)
  for (const s of expect) check(`${caseId}: contém "${s}"`, text.includes(s))
  check(`${caseId}: sem valores no PDF`, !/\bR\$\s?[\d.]+,\d{2}\b/.test(text))
}

realPb // manter referência
process.exit(failures ? 1 : 0)
