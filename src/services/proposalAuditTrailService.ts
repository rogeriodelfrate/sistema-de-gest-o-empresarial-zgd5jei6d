import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'

export interface ProposalAuditTrailEvent {
  id: string
  tipo_evento: string
  descricao: string
  nome_ator?: string
  email_ator?: string
  ip_origem?: string
  dados_extras?: Record<string, any>
  data_hora: string
}

export interface ProposalApprovalTrailResponse {
  ok: boolean
  message?: string
  proposal_id?: string
  proposal_numero?: string
  status?: string
  aprovador_nome?: string | null
  aprovador_email?: string | null
  origem_aprovacao?: string | null
  respondido_em?: string | null
  motivo_recusa?: string | null
  trail: ProposalAuditTrailEvent[]
}

/**
 * Busca a trilha de auditoria completa da aprovação da proposta
 */
export async function getProposalAuditTrail(
  proposalId: string,
): Promise<ProposalApprovalTrailResponse> {
  try {
    const res = await pb.send<ProposalApprovalTrailResponse>(
      `/backend/v1/propostas/${encodeURIComponent(proposalId)}/trilha-aprovacao`,
      {
        method: 'GET',
        requestKey: null,
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        headers: { Authorization: getAuthBearerToken() },
      },
    )
    return res
  } catch (error: any) {
    console.warn('[proposalApprovalService] Erro ao buscar trilha via endpoint backend:', error)

    // Fallback gracioso buscando direto no PocketBase client
    try {
      const prop = await pb.collection('proposals').getOne<any>(proposalId)
      let events: ProposalAuditTrailEvent[] = []

      // Buscar registros da coleção proposal_audit_trail
      try {
        const records = await pb.collection('proposal_audit_trail').getFullList({
          filter: `proposta = "${proposalId}"`,
          sort: 'created',
        })
        events = records.map((r: any) => ({
          id: r.id,
          tipo_evento: r.tipo_evento,
          descricao: r.descricao,
          nome_ator: r.nome_ator,
          email_ator: r.email_ator,
          ip_origem: r.ip_origem,
          dados_extras: r.dados_extras,
          data_hora: r.data_hora || r.created,
        }))
      } catch {
        /* intentionally ignored */
      }

      // Se não veio da tabela, tentar ler o campo trilha_aprovacao da proposta
      if (events.length === 0 && prop.trilha_aprovacao) {
        let rawTrail = prop.trilha_aprovacao
        if (typeof rawTrail === 'string') {
          try {
            rawTrail = JSON.parse(rawTrail)
          } catch (_) {
            rawTrail = []
          }
        }
        if (Array.isArray(rawTrail)) {
          events = rawTrail.map((ev: any, idx: number) => ({
            id: 'local_' + idx,
            tipo_evento: ev.tipo_evento || 'evento',
            descricao: ev.descricao || '',
            nome_ator: ev.nome_ator,
            email_ator: ev.email_ator,
            ip_origem: ev.ip_origem,
            dados_extras: ev.dados_extras,
            data_hora: ev.data_hora || prop.created,
          }))
        }
      }

      return {
        ok: true,
        proposal_id: prop.id,
        proposal_numero: prop.numero,
        status: prop.status,
        aprovador_nome: prop.aprovador_nome || null,
        aprovador_email: prop.aprovador_email || null,
        origem_aprovacao: prop.origem_aprovacao || null,
        respondido_em: prop.respondido_em || null,
        motivo_recusa: prop.motivo_recusa || null,
        trail: events,
      }
    } catch (fallbackErr: any) {
      return {
        ok: false,
        message: fallbackErr?.message || 'Falha ao buscar histórico de aprovação.',
        trail: [],
      }
    }
  }
}
