import pb from '@/lib/pocketbase/client'
import {
  CommissionPolicyModel,
  CommissionAcceptanceModel,
  CommissionPolicyRules,
} from '@/types/erp'

// Regras padrão de contingência (caso a collection não responda)
export const DEFAULT_COMMISSION_RULES: CommissionPolicyRules = {
  consultor: {
    novo_cliente: 3.0,
    base: 1.0,
  },
  executivo: {
    novo_cliente: 5.0,
    base: 1.5,
  },
  gerente: {
    novo_cliente: 5.0,
    base: 1.5,
    override_equipe: 1.0,
    recorrente_override_equipe: 10.0,
  },
  desconto_penalidade: {
    por_um_porcento_novo: 0.3,
    por_um_porcento_base: 0.1,
  },
  max_parcelas: 3,
}

export type UserCommissionProfile = 'consultor' | 'executivo' | 'gerente' | 'admin'

/**
 * Busca a política de comissões ativa vigente no momento.
 * Fail-open: se falhar ou estiver vazia, retorna null e não bloqueia usuário.
 */
export async function getActiveCommissionPolicy(): Promise<CommissionPolicyModel | null> {
  try {
    const policy = await pb
      .collection('commission_policies')
      .getFirstListItem<CommissionPolicyModel>('ativa = true', {
        sort: '-data_vigencia,-versao',
      })
    return policy
  } catch (err) {
    try {
      // Se não achar ativa = true, tenta a mais recente cadastrada
      const latest = await pb
        .collection('commission_policies')
        .getFirstListItem<CommissionPolicyModel>('', {
          sort: '-data_vigencia,-versao',
        })
      return latest
    } catch {
      return null
    }
  }
}

/**
 * Verifica se um usuário já registrou aceite para a versão específica da política.
 */
export async function checkUserAcceptedCommissionPolicy(
  userId: string,
  policyVersion: string,
): Promise<boolean> {
  if (!userId || !policyVersion) return true // Fail-open: não bloqueia sem dados válidos
  try {
    const acceptance = await pb
      .collection('commission_acceptances')
      .getFirstListItem<CommissionAcceptanceModel>(
        `user = "${userId}" && versao_politica = "${policyVersion}"`,
      )
    return !!acceptance && !!acceptance.id
  } catch {
    return false
  }
}

/**
 * Grava o aceite da política de comissão para o usuário e versão.
 */
export async function recordCommissionPolicyAcceptance(
  userId: string,
  policyVersion: string,
): Promise<CommissionAcceptanceModel> {
  const payload = {
    user: userId,
    versao_politica: policyVersion,
    data_aceite: new Date().toISOString(),
  }
  return await pb.collection('commission_acceptances').create<CommissionAcceptanceModel>(payload)
}

/**
 * Determina o perfil de comissão com base nos dados do usuário e de funcionário/cargos.
 */
export function resolveUserCommissionProfile(options: {
  isAdmin?: boolean
  isGestor?: boolean
  role?: string
  roles?: string[]
  nivelAcesso?: string | null
  cargo?: string
}): UserCommissionProfile {
  const { isAdmin, isGestor, role, roles = [], nivelAcesso, cargo = '' } = options

  if (isAdmin) return 'admin'

  const cargoLower = (cargo || '').toLowerCase()
  const roleLower = (role || '').toLowerCase()
  const rolesLower = roles.map((r) => (r || '').toLowerCase())
  const nivelLower = (nivelAcesso || '').toLowerCase()

  // Gerente / Gestor / Diretoria / Supervisor
  if (
    isGestor ||
    cargoLower.includes('gerente') ||
    cargoLower.includes('diretor') ||
    cargoLower.includes('supervisor') ||
    cargoLower.includes('coordenador') ||
    roleLower.includes('gerente') ||
    rolesLower.some((r) => r.includes('gestor') || r.includes('gerente')) ||
    nivelLower === 'gestor'
  ) {
    return 'gerente'
  }

  // Executivo de Contas / Vendas
  if (
    cargoLower.includes('executivo') ||
    cargoLower.includes('key account') ||
    roleLower.includes('executivo') ||
    rolesLower.some((r) => r.includes('executivo'))
  ) {
    return 'executivo'
  }

  // Consultor Comercial (padrão comercial)
  return 'consultor'
}
