import pb from '@/lib/pocketbase/client'

// Proposta de Cobertura — layouts por parceiro. v0.0.717: os modelos Word
// (.docx) enviados pelo usuário foram EXCLUÍDOS do projeto a pedido dele; o
// layout Protege é gerado NATIVAMENTE (coberturaProtegeNativo.ts) e os demais
// seguem desabilitados até serem reimplementados no mesmo formato.

export type CoberturaParceiro = 'protege' | 'rsfti' | 'ready'

export interface CoberturaParceiroDef {
  id: CoberturaParceiro
  nome: string
  /** false = layout ainda não reimplementado (desabilitado no modal). */
  reimplementado: boolean
  padrao: boolean
}

export const COBERTURA_PARCEIROS: CoberturaParceiroDef[] = [
  {
    id: 'protege',
    nome: 'Protege',
    reimplementado: true,
    padrao: true,
  },
  {
    id: 'rsfti',
    nome: 'RSFTI',
    reimplementado: false,
    padrao: false,
  },
  {
    id: 'ready',
    nome: 'Ready Alarmes',
    reimplementado: false,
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
