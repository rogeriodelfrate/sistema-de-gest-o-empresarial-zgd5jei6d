import pb from '@/lib/pocketbase/client'
import {
  PrivacyPolicyModel,
  PrivacyAcceptanceModel,
  LgpdRequestModel,
  LgpdTitularTipo,
  LgpdCategoriaPedido,
  LgpdRequestStatus,
} from '@/types/erp'

// ============================================================================
// POLÍTICA DE PRIVACIDADE E ACEITES
// ============================================================================

/**
 * Busca a política de privacidade vigente no momento.
 * Se nenhuma estiver com vigente=true, busca a mais recente ordenada por versao desc.
 */
export async function getActivePrivacyPolicy(): Promise<PrivacyPolicyModel | null> {
  try {
    const active = await pb
      .collection('privacy_policies')
      .getFirstListItem<PrivacyPolicyModel>('vigente = true', {
        sort: '-data_vigencia,-versao',
      })
    return active
  } catch (err: unknown) {
    // Se não encontrou vigente=true, tenta a mais recente
    try {
      const latest = await pb
        .collection('privacy_policies')
        .getFirstListItem<PrivacyPolicyModel>('', {
          sort: '-data_vigencia,-versao',
        })
      return latest
    } catch {
      return null
    }
  }
}

/**
 * Retorna todas as versões cadastradas de políticas de privacidade
 */
export async function listPrivacyPolicies(): Promise<PrivacyPolicyModel[]> {
  try {
    return await pb.collection('privacy_policies').getFullList<PrivacyPolicyModel>({
      sort: '-data_vigencia,-versao',
    })
  } catch (err) {
    console.error('Erro ao listar termos de privacidade:', err)
    return []
  }
}

/**
 * Verifica se o usuário atual já aceitou uma versão específica do termo
 */
export async function checkUserAcceptedPolicy(
  userId: string,
  policyVersion: string,
): Promise<boolean> {
  if (!userId || !policyVersion) return false
  try {
    const acceptance = await pb
      .collection('privacy_acceptances')
      .getFirstListItem<PrivacyAcceptanceModel>(
        `user = "${userId}" && versao_termo = "${policyVersion}"`,
      )
    return !!acceptance && !!acceptance.id
  } catch {
    return false
  }
}

/**
 * Registra o aceite do usuário para a versão vigente da política.
 * Idempotente: se o create falhar mas o aceite já existir (corrida/reenvio),
 * considera registrado. Em falha de validação, tenta payload mínimo.
 */
export async function recordPolicyAcceptance(
  userId: string,
  policyVersion: string,
): Promise<PrivacyAcceptanceModel> {
  const payload = {
    user: userId,
    versao_termo: policyVersion,
    data_aceite: new Date().toISOString(),
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  }

  try {
    return await pb.collection('privacy_acceptances').create<PrivacyAcceptanceModel>(payload)
  } catch (err) {
    // Aceite já registrado anteriormente? Não é erro — considera registrado.
    if (await checkUserAcceptedPolicy(userId, policyVersion)) {
      const existing = await pb
        .collection('privacy_acceptances')
        .getFirstListItem<PrivacyAcceptanceModel>(
          `user = "${userId}" && versao_termo = "${policyVersion}"`,
        )
      return existing
    }
    // Fallback: payload mínimo (sem user_agent), caso a validação rejeite campos opcionais.
    return await pb.collection('privacy_acceptances').create<PrivacyAcceptanceModel>({
      user: userId,
      versao_termo: policyVersion,
      data_aceite: new Date().toISOString(),
    })
  }
}

// ============================================================================
// ACEITE PENDENTE — nunca bloquear o acesso por falha de gravação no backend
// ============================================================================

const PENDING_ACCEPTANCE_KEY = 'lgpd_aceite_pendente_v'

/**
 * Marca localmente que o usuário aceitou a versão X, mas a gravação no backend falhou.
 */
export function markPendingAcceptance(policyVersion: string): void {
  try {
    localStorage.setItem(PENDING_ACCEPTANCE_KEY, policyVersion)
  } catch {
    /* storage indisponível — segue sem flag */
  }
}

/**
 * Limpa a marca de aceite pendente quando a versão informada foi gravada com sucesso.
 */
export function clearPendingAcceptance(policyVersion: string): void {
  try {
    if (localStorage.getItem(PENDING_ACCEPTANCE_KEY) === policyVersion) {
      localStorage.removeItem(PENDING_ACCEPTANCE_KEY)
    }
  } catch {
    /* storage indisponível */
  }
}

/**
 * Versão com aceite pendente de gravação (ou null).
 */
export function getPendingAcceptanceVersion(): string | null {
  try {
    return localStorage.getItem(PENDING_ACCEPTANCE_KEY)
  } catch {
    return null
  }
}

/**
 * Tenta gravar em segundo plano um aceite pendente. Retorna true se não há
 * pendência ou se a gravação foi concluída.
 */
export async function retryPendingAcceptance(userId: string): Promise<boolean> {
  const version = getPendingAcceptanceVersion()
  if (!version) return true
  try {
    await recordPolicyAcceptance(userId, version)
    clearPendingAcceptance(version)
    return true
  } catch {
    return false
  }
}

// ============================================================================
// CANAL DO TITULAR — LGPD REQUESTS
// ============================================================================

export interface CreateLgpdRequestInput {
  nome_titular: string
  tipo_titular: LgpdTitularTipo
  contato: string
  categoria_pedido: LgpdCategoriaPedido
  descricao: string
}

/**
 * Gera um protocolo único e legível no formato LGPD-YYYY-XXXX
 */
function generateProtocolNumber(): string {
  const ano = new Date().getFullYear()
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const timeSlice = Date.now().toString().slice(-4)
  return `LGPD-${ano}-${timeSlice}${randomSuffix.toString().slice(-2)}`
}

/**
 * Calcula o prazo legal da LGPD: 15 dias corridos a partir da data de abertura (Art. 19, II)
 */
export function calculateLgpdDeadline(dataAbertura: Date = new Date()): string {
  const d = new Date(dataAbertura)
  d.setDate(d.getDate() + 15)
  return d.toISOString().split('T')[0] // Formato YYYY-MM-DD
}

/**
 * Cria uma nova solicitação no canal do titular (rota pública ou interna)
 */
export async function createLgpdRequest(input: CreateLgpdRequestInput): Promise<LgpdRequestModel> {
  const now = new Date()
  const protocolo = generateProtocolNumber()
  const prazo_legal = calculateLgpdDeadline(now)

  const payload = {
    protocolo,
    nome_titular: input.nome_titular.trim(),
    tipo_titular: input.tipo_titular,
    contato: input.contato.trim(),
    categoria_pedido: input.categoria_pedido,
    descricao: input.descricao.trim(),
    data_abertura: now.toISOString(),
    prazo_legal,
    status: 'aberta' as LgpdRequestStatus,
  }

  return await pb.collection('lgpd_requests').create<LgpdRequestModel>(payload)
}

/**
 * Consulta uma solicitação por protocolo (para consulta pública ou acompanhamento)
 */
export async function getLgpdRequestByProtocolo(
  protocolo: string,
): Promise<LgpdRequestModel | null> {
  try {
    const cleanProto = protocolo.trim().toUpperCase()
    return await pb
      .collection('lgpd_requests')
      .getFirstListItem<LgpdRequestModel>(`protocolo = "${cleanProto}"`)
  } catch {
    return null
  }
}

/**
 * Lista todas as solicitações LGPD (para tela de gestão Admin / Gestor)
 */
export async function listLgpdRequests(): Promise<LgpdRequestModel[]> {
  try {
    return await pb.collection('lgpd_requests').getFullList<LgpdRequestModel>({
      sort: '-created',
      expand: 'responsavel_atendimento',
    })
  } catch (err) {
    console.error('Erro ao listar solicitações LGPD:', err)
    return []
  }
}

/**
 * Atualiza o status e/ou resposta de uma solicitação LGPD
 */
export interface UpdateLgpdRequestInput {
  status: LgpdRequestStatus
  resposta?: string
  observacoes_internas?: string
  responsavel_atendimento_id?: string
}

export async function updateLgpdRequest(
  id: string,
  input: UpdateLgpdRequestInput,
): Promise<LgpdRequestModel> {
  const now = new Date()
  const payload: Record<string, unknown> = {
    status: input.status,
  }

  if (input.resposta !== undefined) {
    payload.resposta = input.resposta
    if (input.status === 'atendida' || input.status === 'recusada') {
      payload.data_resposta = now.toISOString()
    }
  }

  if (input.observacoes_internas !== undefined) {
    payload.observacoes_internas = input.observacoes_internas
  }

  if (input.responsavel_atendimento_id) {
    payload.responsavel_atendimento = input.responsavel_atendimento_id
  }

  return await pb.collection('lgpd_requests').update<LgpdRequestModel>(id, payload, {
    expand: 'responsavel_atendimento',
  })
}

/**
 * Helper para calcular se o prazo está no prazo, vencendo (<= 3 dias) ou vencido
 */
export function getLgpdDeadlineStatus(
  prazoLegalYmd: string,
  isFinished: boolean,
): { label: string; color: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' } {
  if (isFinished) {
    return {
      label: 'Concluída',
      color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      variant: 'outline',
    }
  }

  if (!prazoLegalYmd) {
    return { label: 'Sem prazo', color: 'text-slate-600 bg-slate-100', variant: 'secondary' }
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const deadline = new Date(`${prazoLegalYmd}T00:00:00`)

  const diffTime = deadline.getTime() - today.getTime()
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

  if (diffDays < 0) {
    const overdue = Math.abs(diffDays)
    return {
      label: `Vencida (${overdue}d atrás)`,
      color: 'text-red-700 bg-red-50 border-red-300 font-semibold',
      variant: 'destructive',
    }
  }

  if (diffDays <= 3) {
    return {
      label: `Vence em ${diffDays}d`,
      color: 'text-amber-800 bg-amber-50 border-amber-300 font-semibold',
      variant: 'secondary',
    }
  }

  return {
    label: `${diffDays} dias restantes`,
    color: 'text-blue-700 bg-blue-50 border-blue-200',
    variant: 'outline',
  }
}
