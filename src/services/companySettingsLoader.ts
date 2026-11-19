/**
 * Leitura FRESH de company_settings (singleton_key = "only") — usado pela
 * geração de documentos (Carta de Isenção). O estado em telas de faturas é
 * carregado na abertura; se o usuário salvar uma assinatura em Configurações →
 * Empresa e gerar a carta sem recarregar, a versão nova TEM que entrar no
 * .docx — por isso os call sites de geração relem no clique.
 */
import pb from '@/lib/pocketbase/client'
import { CompanySettingsModel } from '@/types/erp'

export async function carregarCompanySettings(): Promise<CompanySettingsModel | null> {
  try {
    const comps = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
      filter: 'singleton_key = "only"',
    })
    return comps[0] ?? null
  } catch (_) {
    return null
  }
}
