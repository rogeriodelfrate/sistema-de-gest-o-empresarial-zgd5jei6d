import pb from '@/lib/pocketbase/client'

/**
 * v0.0.725 — PERFIS DE EMPRESA PARCEIRA da Cobertura.
 * Um perfil por empresa parceira (ex.: "Protege", "Ready Alarmes"); o gerador
 * de cada layout lê automaticamente o perfil marcado para ele. Compatibilidade:
 * sem perfil para o layout, o chamador mostra aviso claro (nunca gera com
 * dados errados) — ver carregarDadosParceiroDoLayout em coberturaParceiroDados.
 */

/** Layouts de cobertura que podem apontar para um perfil. */
export type CoberturaLayoutId = 'protege' | 'ready'

/** Registro da collection parceiro_perfis (PocketBase mescla com schema+id). */
export interface ParceiroPerfil {
  id: string
  rotulo: string
  layouts: CoberturaLayoutId[]
  nome: string
  cnpj: string
  endereco: string
  contato_nome: string
  contato_info: string
  assinatura_url: string
  logomarca_url: string
  ativo: boolean
  created?: string
  updated?: string
  [key: string]: unknown
}

/** Formulário/estado de edição (dados antes de virar registro). */
export interface ParceiroPerfilForm {
  rotulo: string
  layouts: CoberturaLayoutId[]
  nome: string
  cnpj: string
  endereco: string
  contato_nome: string
  contato_info: string
  assinatura_url: string
  logomarca_url: string
  ativo?: boolean
}

export const PARCEIRO_PERFIL_VAZIO: ParceiroPerfilForm = {
  rotulo: '',
  layouts: [],
  nome: '',
  cnpj: '',
  endereco: '',
  contato_nome: '',
  contato_info: '',
  assinatura_url: '',
  logomarca_url: '',
  ativo: true,
}

/** Lista todos os perfis (mais recentes primeiro). */
export async function listarParceiroPerfis(): Promise<ParceiroPerfil[]> {
  const res = await pb.collection('parceiro_perfis').getList<ParceiroPerfil>(1, 50, {
    sort: '-created',
    filter: 'ativo = true',
  })
  return res.items
}

/** Busca o perfil marcado para um layout — null se nenhum existir. */
export async function buscarPerfilDoLayout(
  layout: CoberturaLayoutId,
): Promise<ParceiroPerfil | null> {
  const res = await pb.collection('parceiro_perfis').getList<ParceiroPerfil>(1, 1, {
    sort: '-created',
    filter: `layouts ?~ "${layout}"`,
  })
  return res.items[0] ?? null
}
