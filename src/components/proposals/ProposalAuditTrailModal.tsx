import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ShieldCheck,
  Mail,
  KeyRound,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Send,
  Loader2,
  User,
  Globe,
  FileText,
} from 'lucide-react'
import {
  getProposalAuditTrail,
  ProposalAuditTrailEvent,
  ProposalApprovalTrailResponse,
} from '@/services/proposalAuditTrailService'
import { formatDateTime } from '@/lib/formatters'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'

interface ProposalAuditTrailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId?: string
  proposalNumero?: string
  fallbackAprovadorNome?: string
  fallbackAprovadorEmail?: string
}

function getEventIcon(tipo: string) {
  switch (tipo) {
    case 'envio_email_proposta':
      return <Send className="h-4 w-4 text-blue-600" />
    case 'codigo_enviado':
      return <Mail className="h-4 w-4 text-amber-600" />
    case 'codigo_validado':
      return <KeyRound className="h-4 w-4 text-emerald-600" />
    case 'codigo_incorreto':
      return <AlertTriangle className="h-4 w-4 text-amber-600" />
    case 'bloqueio_tentativas_codigo':
      return <AlertTriangle className="h-4 w-4 text-rose-600" />
    case 'tentativa_nao_autorizada':
    case 'tentativa_sem_email_cadastrado':
      return <XCircle className="h-4 w-4 text-rose-600" />
    case 'proposta_aprovada':
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />
    case 'proposta_recusada':
      return <XCircle className="h-4 w-4 text-rose-600" />
    default:
      return <Clock className="h-4 w-4 text-slate-500" />
  }
}

function getEventBadge(tipo: string) {
  switch (tipo) {
    case 'envio_email_proposta':
      return (
        <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
          Envio do Link
        </Badge>
      )
    case 'codigo_enviado':
      return (
        <Badge
          variant="outline"
          className="text-[10px] bg-amber-50 text-amber-800 border-amber-200"
        >
          Código Solicitado
        </Badge>
      )
    case 'codigo_validado':
      return (
        <Badge
          variant="outline"
          className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200"
        >
          Identidade Validada
        </Badge>
      )
    case 'codigo_incorreto':
      return (
        <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-800 border-rose-200">
          Tentativa Incorreta
        </Badge>
      )
    case 'bloqueio_tentativas_codigo':
      return (
        <Badge variant="outline" className="text-[10px] bg-rose-100 text-rose-900 border-rose-300">
          Bloqueio Anti-força-bruta
        </Badge>
      )
    case 'tentativa_nao_autorizada':
      return (
        <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-800 border-rose-200">
          E-mail Não Autorizado
        </Badge>
      )
    case 'proposta_aprovada':
      return (
        <Badge className="text-[10px] bg-emerald-600 text-white hover:bg-emerald-700">
          Aprovação Registrada
        </Badge>
      )
    case 'proposta_recusada':
      return (
        <Badge className="text-[10px] bg-rose-600 text-white hover:bg-rose-700">
          Recusa Registrada
        </Badge>
      )
    default:
      return (
        <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-700">
          Auditoria
        </Badge>
      )
  }
}

export const ProposalAuditTrailModal: React.FC<ProposalAuditTrailModalProps> = ({
  open,
  onOpenChange,
  proposalId,
  proposalNumero,
  fallbackAprovadorNome,
  fallbackAprovadorEmail,
}) => {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<ProposalApprovalTrailResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !proposalId) return

    let active = true
    setLoading(true)
    setError(null)

    getProposalAuditTrail(proposalId)
      .then((res) => {
        if (!active) return
        if (res && res.ok) {
          setData(res)
        } else {
          setError(res?.message || 'Não foi possível carregar a trilha.')
        }
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Falha ao carregar a trilha de aprovação.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [open, proposalId])

  const numeroExibicao = formatProposalNumberDisplay(
    data?.proposal_numero || proposalNumero || 'Proposta',
  )
  const aprovadorNome = data?.aprovador_nome || fallbackAprovadorNome
  const aprovadorEmail = data?.aprovador_email || fallbackAprovadorEmail
  const trail = data?.trail || []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>Trilha de Auditoria da Aprovação</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {numeroExibicao}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Registro cronológico imutável com validação de identidade e data/hora.
                </DialogDescription>
              </div>
            </div>
          </div>

          {/* Card Resumo do Aprovador */}
          {(aprovadorNome || aprovadorEmail) && (
            <div className="mt-3.5 p-3 rounded-lg bg-white border border-teal-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full bg-teal-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <span>{aprovadorNome || 'Nome não informado'}</span>
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-medium">
                      Identidade Verificada
                    </Badge>
                  </div>
                  {aprovadorEmail && (
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 font-mono">
                      <Mail className="h-3 w-3 text-slate-400" />
                      <span>{aprovadorEmail}</span>
                    </div>
                  )}
                </div>
              </div>

              {data?.respondido_em && (
                <div className="text-right text-[11px] text-slate-500">
                  <span className="block text-[10px] uppercase font-bold text-slate-400">
                    Data da Resposta
                  </span>
                  <strong className="text-slate-800 font-medium">{data.respondido_em}</strong>
                </div>
              )}
            </div>
          )}
        </DialogHeader>

        {/* Corpo da Trilha (Linha do Tempo) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
              <span className="text-xs">Carregando eventos de auditoria...</span>
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <strong>Erro ao consultar trilha:</strong> {error}
              </div>
            </div>
          )}

          {!loading && !error && trail.length === 0 && (
            <div className="py-12 text-center text-slate-400 text-xs space-y-2">
              <FileText className="h-8 w-8 mx-auto text-slate-300" />
              <p className="font-medium text-slate-600">
                Nenhum evento registrado nesta proposta ainda.
              </p>
              <p className="text-[11px] max-w-sm mx-auto text-slate-400">
                Os eventos são gravados automaticamente quando o link é enviado, quando códigos são
                solicitados e quando a proposta é aprovada ou recusada.
              </p>
            </div>
          )}

          {!loading && !error && trail.length > 0 && (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {trail.map((ev, idx) => (
                <div key={ev.id || idx} className="relative group">
                  {/* Ponto / Ícone na Linha do Tempo */}
                  <div className="absolute -left-6 top-0.5 h-5 w-5 rounded-full bg-white border-2 border-slate-300 group-hover:border-teal-500 flex items-center justify-center shadow-2xs">
                    {getEventIcon(ev.tipo_evento)}
                  </div>

                  <div className="bg-slate-50/80 hover:bg-slate-50 rounded-lg p-3.5 border border-slate-200/80 transition-colors space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {getEventBadge(ev.tipo_evento)}
                        {ev.nome_ator && (
                          <span className="text-xs font-semibold text-slate-800">
                            {ev.nome_ator}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-400" />
                        <span>{formatDateTime(ev.data_hora)}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed font-normal">
                      {ev.descricao}
                    </p>

                    {(ev.email_ator || ev.ip_origem) && (
                      <div className="pt-1.5 border-t border-slate-200/60 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-mono">
                        {ev.email_ator && (
                          <span className="flex items-center gap-1">
                            <Mail className="h-3 w-3 text-slate-400" />
                            {ev.email_ator}
                          </span>
                        )}
                        {ev.ip_origem && (
                          <span className="flex items-center gap-1 text-slate-400">
                            <Globe className="h-3 w-3 text-slate-400" />
                            IP: {ev.ip_origem}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="p-3 px-5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5 text-[11px]">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            <span>Trilha assinada e registrada de forma imutável</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default ProposalAuditTrailModal
