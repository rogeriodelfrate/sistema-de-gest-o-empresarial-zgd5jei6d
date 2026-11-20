/**
 * Dados da EMPRESA PARCEIRA (v0.0.713) — vindos do formulário parceiro_* em
 * Configurações → Empresa (company_settings). O gerador de cobertura relem no
 * clique (carregarDadosParceiro) e preenche o cabeçalho do layout escolhido.
 */
import { carregarCompanySettings } from '@/services/companySettingsLoader'
import type { CompanySettingsModel } from '@/types/erp'

export interface CoberturaDadosParceiro {
  nome: string
  endereco: string
  cnpj: string
  contato: string
  /** Cargo do responsável no rodapé do documento (default: "Depto Comercial"). */
  cargo?: string
  assinaturaUrl: string
  logomarcaUrl: string
}

export const PARCEIRO_VAZIO: CoberturaDadosParceiro = {
  nome: '',
  endereco: '',
  cnpj: '',
  contato: '',
  assinaturaUrl: '',
  logomarcaUrl: '',
}

export function dadosParceiroFromSettings(
  settings: Partial<CompanySettingsModel> | null | undefined,
): CoberturaDadosParceiro {
  if (!settings) return { ...PARCEIRO_VAZIO }
  return {
    // v0.0.723: nome PRÓPRIO da parceira (parceiro_nome). Fallback = campo nome
    // antigo, só para não sair vazio em settings legados ainda sem o campo.
    nome: settings.parceiro_nome || settings.nome || '',
    endereco: settings.parceiro_endereco || '',
    cnpj: settings.parceiro_cnpj || '',
    contato: [settings.parceiro_contato_nome, settings.parceiro_contato_info]
      .filter(Boolean)
      .join(' — '),
    assinaturaUrl: settings.parceiro_assinatura_url || '',
    logomarcaUrl: settings.parceiro_logomarca_url || '',
  }
}

/**
 * Releitura FRESH de company_settings no clique de gerar (mesma fonte/método
 * da Carta de Isenção) — a versão salva em Configurações entra no .docx mesmo
 * sem recarregar a tela.
 */
export async function carregarDadosParceiro(): Promise<CoberturaDadosParceiro> {
  const settings = await carregarCompanySettings()
  return dadosParceiroFromSettings(settings)
}
