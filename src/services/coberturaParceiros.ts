import pb from '@/lib/pocketbase/client'
import templateProtege from '@/assets/c-377-26-cobertura-protege-d9340.docx?url'
import templateRsfti from '@/assets/rsfti-cobertura-d7c59.docx?url'
import templateReady from '@/assets/p-233-26-cobertura-ready-94a1b.docx?url'

// Proposta de Cobertura — modelos Word (.docx) do usuário, um por parceiro.
// Cada modelo tem o cabeçalho/assinatura da parceira JÁ FIXOS: o sistema preenche
// somente os dados variáveis (cliente, endereço, contato, ref, nº/data, itens, condições).

export type CoberturaParceiro = 'protege' | 'rsfti' | 'ready'

export interface CoberturaParceiroDef {
  id: CoberturaParceiro
  nome: string
  templateUrl: string
  padrao: boolean
}

export const COBERTURA_PARCEIROS: CoberturaParceiroDef[] = [
  {
    id: 'protege',
    nome: 'Protege',
    padrao: true,
    templateUrl: templateProtege,
  },
  {
    id: 'rsfti',
    nome: 'RSFTI',
    padrao: false,
    templateUrl: templateRsfti,
  },
  {
    id: 'ready',
    nome: 'Ready Alarmes',
    padrao: false,
    templateUrl: templateReady,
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
