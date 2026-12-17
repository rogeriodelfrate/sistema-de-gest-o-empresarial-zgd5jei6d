/**
 * Prova da correção v0.0.1058 (descrição do projeto na Lista de Materiais).
 * Rodar: npx vitest run src/services/proposalMaterialsPdfExport.test.ts
 *
 * Importa o módulo REAL com `pb` mockado e gera o PDF em Node; depois extrai
 * os textos do PDF bruto (operadores `(...) Tj`, strings escapadas PDF) e
 * verifica o bloco DADOS DO PROJETO. Não toca no gerador oficial.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/pocketbase/client', () => ({ default: { autoCancellation: () => {} } }))

import { generateProposalMaterialsPdfBlob } from './proposalMaterialsPdfExport'
import pb from '@/lib/pocketbase/client'

const mockedPb = vi.mocked(pb, true)

function extractPdfText(bytes: Uint8Array): string {
  // Estrutura do PDF gerado: cada objeto tem um stream binário (sempre com
  // comprimento declarado), então ler como latin1 e filtrar por operadores Tj
  // é seguro — nenhum byte de stream sobra após /\)\s*Tj/.
  const raw = Buffer.from(bytes).toString('latin1')
  const texts: string[] = []
  for (const m of raw.matchAll(/\((?:[^()\\]|\\.)*\)\s*Tj/g)) {
    const inner = m[0].slice(1, m[0].lastIndexOf(')'))
    texts.push(inner.replace(/\\([()\\])/g, '$1').replace(/\\n/g, ' '))
  }
  return texts.join('\n')
}

describe('proposalMaterialsPdfExport — descrição do projeto no bloco DADOS DO PROJETO', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('imprime a descrição vinda da própria proposta (proposal.descricao)', async () => {
    ;(mockedPb.collection as any).mockImplementation((name: string) => ({
      async getOne(id: string) {
        if (name === 'proposals')
          return {
            id,
            numero: 'PRP-0002/25',
            descricao: 'Implantação de controle de acesso - Bloco B',
            cliente: 'cli1',
            orcamento_origem: 'orc2',
            endereco_execucao: null,
            expand: {},
          }
        if (name === 'customers') return { id, nome_razao: 'Cliente Exemplo LTDA' }
        if (name === 'client_addresses') return null
        return {}
      },
      async getFullList() {
        if (name === 'quote_items')
          return [{ id: 'i1', nome_item: 'Cabo de rede Cat 6 (m)', quantidade: 300, expand: {} }]
        if (name === 'company_settings') return []
        return []
      },
    }))

    const blob = await generateProposalMaterialsPdfBlob('p1')
    const text = extractPdfText(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('DADOS DO PROJETO')
    expect(text).toContain('Cliente: Cliente Exemplo LTDA')
    expect(text).toContain('Projeto: Implantacao de controle de acesso - Bloco B')
  })

  it('cai para quotes.ambiente quando proposal.descricao vem vazia (caso relatado)', async () => {
    ;(mockedPb.collection as any).mockImplementation((name: string) => ({
      async getOne(id: string) {
        if (name === 'proposals')
          return {
            id,
            numero: 'PRP-0001/25',
            descricao: '',
            cliente: 'cli1',
            orcamento_origem: 'orc1',
            endereco_execucao: null,
            expand: {
              orcamento_origem: { id: 'orc1', ambiente: 'Ampliação do sistema de CFTV' },
            },
          }
        if (name === 'customers') return { id, nome_razao: 'Cliente Exemplo LTDA' }
        if (name === 'client_addresses') return null
        return {}
      },
      async getFullList() {
        if (name === 'quote_items')
          return [{ id: 'i1', nome_item: 'Câmera IP Dome 4MP', quantidade: 8, expand: {} }]
        if (name === 'company_settings') return []
        return []
      },
    }))

    const blob = await generateProposalMaterialsPdfBlob('p1')
    const text = extractPdfText(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('DADOS DO PROJETO')
    expect(text).toContain('Cliente: Cliente Exemplo LTDA')
    expect(text).toContain('Projeto: Ampliacao do sistema de CFTV')
  })

  it('sem descrição em lugar nenhum: bloco sai sem a linha Projeto, sem quebrar', async () => {
    ;(mockedPb.collection as any).mockImplementation((name: string) => ({
      async getOne(id: string) {
        if (name === 'proposals')
          return {
            id,
            numero: 'PRP-0003/25',
            descricao: '',
            cliente: 'cli1',
            orcamento_origem: 'orc1',
            endereco_execucao: null,
            expand: { orcamento_origem: { id: 'orc1', ambiente: '' } },
          }
        if (name === 'customers') return { id, nome_razao: 'Cliente Exemplo LTDA' }
        if (name === 'client_addresses') return null
        return {}
      },
      async getFullList() {
        if (name === 'quote_items') return []
        if (name === 'company_settings') return []
        return []
      },
    }))

    const blob = await generateProposalMaterialsPdfBlob('p1')
    const text = extractPdfText(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('DADOS DO PROJETO')
    expect(text).toContain('Cliente: Cliente Exemplo LTDA')
    expect(text).not.toContain('Projeto:')
    expect(blob.size).toBeGreaterThan(1000)
  })

  it('endereço resolvido pelo orçamento de origem continua saindo (regressão)', async () => {
    ;(mockedPb.collection as any).mockImplementation((name: string) => ({
      async getOne(id: string) {
        if (name === 'proposals')
          return {
            id,
            numero: 'PRP-0004/25',
            descricao: 'Manutenção preventiva CFTV',
            cliente: 'cli1',
            orcamento_origem: 'orc1',
            endereco_execucao: null,
            expand: {
              orcamento_origem: {
                id: 'orc1',
                ambiente: '',
                expand: { endereco_execucao: { nome_unidade: 'Matriz' } },
              },
            },
          }
        if (name === 'customers') return { id, nome_razao: 'Cliente Exemplo LTDA' }
        if (name === 'client_addresses') return null
        return {}
      },
      async getFullList() {
        if (name === 'quote_items') return []
        if (name === 'company_settings') return []
        return []
      },
    }))

    const blob = await generateProposalMaterialsPdfBlob('p1')
    const text = extractPdfText(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('Unidade: Matriz')
    expect(text).toContain('Projeto: Manutencao preventiva CFTV')
  })
})
