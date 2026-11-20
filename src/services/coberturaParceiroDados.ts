import pb from '@/lib/pocketbase/client'
import { buscarPerfilDoLayout, type CoberturaLayoutId, type ParceiroPerfil } from './parceiroPerfis'

/**
 * v0.0.725 — Dados da EMPRESA PARCEIRA que entram nos layouts de Cobertura.
 * Fonte canônica agora é o PERFIL (parceiro_perfis) do layout escolhido —
 * escolha do usuário ("perfis reutilizáveis", um por empresa parceira). Os
 * campos parceiro_* de company_settings ficam como fallback legado (v0.0.724).
 */

export interface CoberturaDadosParceiro {
  nome: string
  cnpj: string
  endereco: string
  /** Nome do responsável + cargo/e-mail, ex.: "Paulo Roberto — Depto Comercial · a@b.com" */
  contato: string
  /** Cargo do responsável (legado v0.0.724); ausente nos perfis — gerador usa fallback. */
  cargo?: string
  assinaturaUrl: string
  logomarcaUrl: string
}

export const PARCEIRO_VAZIO: CoberturaDadosParceiro = {
  nome: '',
  cnpj: '',
  endereco: '',
  contato: '',
  assinaturaUrl: '',
  logomarcaUrl: '',
}

/** Registro company_settings (campos parceiro_* — migration 1784900000078/099). */
export interface CompanySettingsParceiroCampos {
  nome?: string
  parceiro_nome?: string
  parceiro_cnpj?: string
  parceiro_endereco?: string
  parceiro_contato_nome?: string
  parceiro_contato_info?: string
  parceiro_assinatura_url?: string
  parceiro_logomarca_url?: string
}

/**
 * Converte company_settings em dados do parceiro. O nome da parceira vem de
 * parceiro_nome — NUNCA do nome da RD (nome): sem parceiro_nome, sai vazio.
 */
export function dadosParceiroFromSettings(
  cs: CompanySettingsParceiroCampos,
): CoberturaDadosParceiro {
  return {
    nome: cs.parceiro_nome || '',
    cnpj: cs.parceiro_cnpj || '',
    endereco: cs.parceiro_endereco || '',
    contato: [cs.parceiro_contato_nome, cs.parceiro_contato_info]
      .filter((v) => v && v.trim() !== '')
      .join(' — '),
    assinaturaUrl: cs.parceiro_assinatura_url || '',
    logomarcaUrl: cs.parceiro_logomarca_url || '',
  }
}

export type ParceiroOrigem = 'perfil' | 'legado' | 'vazio'

export interface ParceiroResolvido {
  dados: CoberturaDadosParceiro
  origem: ParceiroOrigem
  rotuloPerfil: string
}

function perfilParaDados(p: ParceiroPerfil): CoberturaDadosParceiro {
  return {
    ...PARCEIRO_VAZIO,
    nome: p.nome || '',
    cnpj: p.cnpj || '',
    endereco: p.endereco || '',
    contato: [p.contato_nome, p.contato_info].filter((v) => v && v.trim() !== '').join(' — '),
    assinaturaUrl: p.assinatura_url || '',
    logomarcaUrl: p.logomarca_url || '',
  }
}

/**
 * Carrega os dados da parceira de acordo com o LAYOUT escolhido no modal.
 * Prioridade: 1) PERFIL marcado para o layout; 2) fallback LEGADO
 * (company_settings, comportamento da v0.0.724); 3) VAZIO — nem perfil nem
 * dados legados: o chamador mostra aviso claro e bloqueia a geração (nunca
 * gera com dados errados).
 */
export async function carregarDadosParceiroDoLayout(
  layout: CoberturaLayoutId,
): Promise<ParceiroResolvido> {
  let perfil: ParceiroPerfil | null = null
  try {
    perfil = await buscarPerfilDoLayout(layout)
  } catch (err) {
    // Collection ainda não migrada / sem regra de leitura: cai no legado.
    console.warn('parceiro_perfis indisponível, usando fallback company_settings:', err)
  }
  if (perfil) {
    return { dados: perfilParaDados(perfil), origem: 'perfil', rotuloPerfil: perfil.rotulo }
  }
  try {
    const res = await pb.collection('company_settings').getList(1, 1)
    const cs = res.items[0] as unknown as CompanySettingsParceiroCampos | undefined
    if (cs) {
      const dados = dadosParceiroFromSettings(cs)
      const temAlgo = Object.values(dados).some((v) => String(v || '').trim() !== '')
      if (temAlgo) return { dados, origem: 'legado', rotuloPerfil: '' }
    }
  } catch (err) {
    console.warn('company_settings indisponível para fallback do parceiro:', err)
  }
  return { dados: { ...PARCEIRO_VAZIO }, origem: 'vazio', rotuloPerfil: '' }
}
