import pb from '@/lib/pocketbase/client'

// Proposta de Cobertura — layouts por parceiro. v0.0.717: os modelos Word
// (.docx) enviados pelo usuário foram EXCLUÍDOS do projeto a pedido dele; os
// layouts são gerados NATIVAMENTE (coberturaProtegeNativo.ts e
// coberturaReadyNativo.ts). v0.0.722: RSFTI EXCLUÍDO em definitivo a pedido do
// usuário ("Rsfti pode excluir em definitivo pois não poderá ser usado") —
// restam exatamente DOIS layouts: Protege e Ready Alarmes.

export type CoberturaParceiro = 'protege' | 'ready'

export interface CoberturaParceiroDef {
  id: CoberturaParceiro
  nome: string
  padrao: boolean
}

export const COBERTURA_PARCEIROS: CoberturaParceiroDef[] = [
  {
    id: 'protege',
    nome: 'Protege',
    padrao: true,
  },
  {
    id: 'ready',
    nome: 'Ready Alarmes',
    padrao: false,
  },
]

export interface CoberturaRecord {
  id: string
  proposta: string
  parceiro: CoberturaParceiro
  parceiro_nome?: string
  percentual?: number
  data_emissao?: string
  numero_cobertura?: string
  proposta_referencia_numero?: string
  total_geral?: number
  arquivo: string
  gerado_por?: string
  gerado_por_nome?: string
  created?: string
  updated?: string
}

export function getCoberturaParceiro(id: CoberturaParceiro): CoberturaParceiroDef {
  const def = COBERTURA_PARCEIROS.find((p) => p.id === id)
  if (!def) throw new Error(`Parceiro de cobertura desconhecido: ${id}`)
  return def
}

export function nomeArquivoCobertura(
  parceiro: CoberturaParceiroDef,
  numeroProposta: string,
): string {
  const numero = (numeroProposta || 'proposta').replace(/[\\/:*?"<>|]/g, '').trim()
  return `Cobertura ${parceiro.nome} - ${numero}.docx`
}

export function resolveCoberturaUrl(rec: CoberturaRecord): string {
  if (!rec.arquivo) return ''
  return pb.files.getURL({ id: rec.id, collectionName: 'proposal_coberturas' }, rec.arquivo)
}

export async function listCoberturasByProposal(propostaId: string): Promise<CoberturaRecord[]> {
  if (!propostaId) return []
  try {
    const list = await pb.collection('proposal_coberturas').getFullList({
      filter: `proposta = "${propostaId}"`,
      sort: '-created',
    })
    return list as unknown as CoberturaRecord[]
  } catch (err) {
    console.warn('Erro ao listar coberturas da proposta:', err)
    return []
  }
}
