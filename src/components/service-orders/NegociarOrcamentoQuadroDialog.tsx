import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Clock,
  ArrowRight,
  DollarSign,
  Cpu,
  User,
  ShieldCheck,
  History,
  AlertTriangle,
  FileText,
  Loader2,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import {
  ServiceQuoteRequestModel,
  respondServiceQuoteRequest,
} from '@/services/serviceQuoteService'
import { formatCurrency } from '@/lib/formatters'

interface NegociarOrcamentoQuadroDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  quote: ServiceQuoteRequestModel | null
  onSuccess?: () => void
}

export const NegociarOrcamentoQuadroDialog: React.FC<NegociarOrcamentoQuadroDialogProps> = ({
  open,
  onOpenChange,
  quote,
  onSuccess,
}) => {
  const { toast } = useToast()
  const {
    user,
    loggedEmployee,
    isAdmin,
    isGestor,
    isSupervisor,
    isContratado,
    isTecnicoContratado,
  } = useAuth()

  const [saving, setSaving] = useState(false)
  const [modoNegociacao, setModoNegociacao] = useState(false)
  const [novoValor, setNovoValor] = useState<number | ''>('')
  const [mensagem, setMensagem] = useState('')

  if (!quote) return null

  // Identificação do papel do usuário atual em relação ao orçamento:
  // Se for o técnico contratado associado ao orçamento (ou funcionário contratado logado)
  const isTecnicoDono = Boolean(
    (loggedEmployee && quote.tecnico_contratado === loggedEmployee.id) ||
    (user && quote.tecnico_user === user.id) ||
    ((isContratado || isTecnicoContratado) && !isAdmin),
  )

  const isGestorOuAdmin = Boolean(
    isAdmin || isGestor || isSupervisor || quote.solicitado_por === user?.id,
  )

  // Determina o autor da ação que será enviada
  const autorTipo: 'tecnico' | 'gestor' = isTecnicoDono ? 'tecnico' : 'gestor'
  const autorNome =
    (isTecnicoDono ? loggedEmployee?.nome : user?.name) ||
    user?.email ||
    (isTecnicoDono ? 'Técnico Contratado' : 'Gestão')

  const valorExibicao = quote.valor_final ?? quote.valor_proposto
  const historico = Array.isArray(quote.historico_negociacao) ? quote.historico_negociacao : []

  const isFinalizado = quote.status === 'aceito' || quote.status === 'recusado'

  // Pode agir?
  // Se estiver pendente_tecnico: técnico pode agir (e gestor também pode intervir se necessário)
  // Se estiver pendente_gestor: gestor pode agir (e técnico aguarda)
  const podeAgir =
    !isFinalizado &&
    ((quote.status === 'pendente_tecnico' && (isTecnicoDono || isGestorOuAdmin)) ||
      (quote.status === 'pendente_gestor' && isGestorOuAdmin))

  const handleAceitar = async () => {
    if (!user) return
    try {
      setSaving(true)
      await respondServiceQuoteRequest({
        quoteId: quote.id,
        acao: 'aceitar',
        autor_tipo: autorTipo,
        autor_id: user.id,
        autor_nome: autorNome,
        mensagem: isTecnicoDono
          ? 'Orçamento ACEITO pelo técnico contratado.'
          : 'Orçamento ACEITO pela gestão.',
      })
      toast({
        title: 'Orçamento Aceito!',
        description: `O orçamento ${quote.numero} foi aprovado com sucesso.`,
      })
      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (err: any) {
      toast({
        title: 'Erro ao aceitar orçamento',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleRecusar = async () => {
    if (!user) return
    try {
      setSaving(true)
      await respondServiceQuoteRequest({
        quoteId: quote.id,
        acao: 'recusar',
        autor_tipo: autorTipo,
        autor_id: user.id,
        autor_nome: autorNome,
        mensagem:
          mensagem.trim() || (isTecnicoDono ? 'Recusado pelo técnico.' : 'Recusado pela gestão.'),
      })
      toast({
        title: 'Orçamento Recusado',
        description: `O orçamento ${quote.numero} foi encerrado como recusado.`,
      })
      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (err: any) {
      toast({
        title: 'Erro ao recusar orçamento',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleEnviarContraproposta = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    const val = Number(novoValor)
    if (isNaN(val) || val <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor válido para a contraproposta.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      await respondServiceQuoteRequest({
        quoteId: quote.id,
        acao: 'negociar',
        autor_tipo: autorTipo,
        autor_id: user.id,
        autor_nome: autorNome,
        novo_valor: val,
        mensagem: mensagem.trim() || `Nova proposta de ${formatCurrency(val)}.`,
      })
      toast({
        title: 'Contraproposta enviada!',
        description: `Nova rodada de negociação iniciada com o valor de ${formatCurrency(val)}.`,
      })
      setModoNegociacao(false)
      setNovoValor('')
      setMensagem('')
      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (err: any) {
      toast({
        title: 'Erro ao negociar',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const getStatusBadge = () => {
    switch (quote.status) {
      case 'aceito':
        return (
          <Badge className="bg-emerald-600 text-white font-semibold flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" /> Aceito (Concluído)
          </Badge>
        )
      case 'recusado':
        return (
          <Badge variant="destructive" className="font-semibold flex items-center gap-1">
            <XCircle className="h-3.5 w-3.5" /> Recusado (Encerrado)
          </Badge>
        )
      case 'pendente_gestor':
        return (
          <Badge className="bg-amber-500 text-white font-semibold flex items-center gap-1 animate-pulse">
            <Clock className="h-3.5 w-3.5" /> Pendente de Aprovação da Gestão
          </Badge>
        )
      case 'pendente_tecnico':
      default:
        return (
          <Badge className="bg-sky-600 text-white font-semibold flex items-center gap-1 animate-pulse">
            <Clock className="h-3.5 w-3.5" /> Pendente de Resposta do Técnico
          </Badge>
        )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-teal-800 text-base">{quote.numero}</span>
                {getStatusBadge()}
              </div>
              <DialogTitle className="text-lg font-bold text-slate-900 mt-1">
                Quadro de Negociação de Orçamento
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Ciclo de negociação entre a gestão e o técnico contratado.
              </DialogDescription>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">Valor Atual</span>
              <span className="text-xl font-extrabold text-teal-700">
                {formatCurrency(valorExibicao)}
              </span>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Card Resumo do Escopo e Equipamentos */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Técnico Contratado Indicado
                </span>
                <div className="flex items-center gap-2 font-medium text-slate-800 text-sm">
                  <User className="h-4 w-4 text-teal-700" />
                  <span>{quote.expand?.tecnico_contratado?.nome || 'Técnico Contratado'}</span>
                  <Badge variant="outline" className="text-[10px] bg-white">
                    {quote.expand?.tecnico_contratado?.funcao || 'Contratado'}
                  </Badge>
                </div>
              </div>

              <div className="text-right">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Qtd. Equipamentos
                </span>
                <div className="flex items-center gap-1.5 justify-end font-semibold text-slate-800 text-sm">
                  <Cpu className="h-4 w-4 text-teal-700" />
                  <span>{quote.quantidade_equipamentos} un.</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1">
                <FileText className="h-3.5 w-3.5 text-teal-700" />
                Descrição do Escopo do Serviço
              </span>
              <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-white p-2.5 rounded border border-slate-200">
                {quote.descricao_escopo}
              </p>
            </div>

            {quote.observacoes && (
              <div className="text-xs text-slate-500 italic bg-amber-50/50 p-2 rounded border border-amber-100">
                <strong>Obs:</strong> {quote.observacoes}
              </div>
            )}
          </div>

          {/* Histórico de Rodadas de Negociação */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <History className="h-4 w-4 text-teal-700" />
                Histórico da Negociação ({historico.length} rodada{historico.length > 1 ? 's' : ''})
              </span>
              <span className="text-[11px] text-slate-400">
                Última ação por:{' '}
                <strong>{quote.ultima_acao_por === 'gestor' ? 'Gestão' : 'Técnico'}</strong>
              </span>
            </div>

            <ScrollArea className="max-h-56 rounded-lg border border-slate-200 bg-white p-3">
              {historico.length === 0 ? (
                <div className="text-center py-4 text-xs text-slate-400">
                  Nenhuma rodada registrada ainda.
                </div>
              ) : (
                <div className="space-y-3">
                  {historico.map((h, idx) => {
                    const isGestor = h.autor_tipo === 'gestor'
                    const isAceite = h.acao === 'aceite'
                    const isRecusa = h.acao === 'recusa'

                    return (
                      <div
                        key={idx}
                        className={`flex gap-3 text-xs p-2.5 rounded-lg border ${
                          isAceite
                            ? 'bg-emerald-50 border-emerald-200'
                            : isRecusa
                              ? 'bg-rose-50 border-rose-200'
                              : isGestor
                                ? 'bg-slate-50 border-slate-200'
                                : 'bg-teal-50/60 border-teal-200'
                        }`}
                      >
                        <div
                          className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 text-white font-bold text-xs ${
                            isAceite
                              ? 'bg-emerald-600'
                              : isRecusa
                                ? 'bg-rose-600'
                                : isGestor
                                  ? 'bg-slate-700'
                                  : 'bg-teal-700'
                          }`}
                        >
                          {h.rodada}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span className="font-semibold text-slate-800">
                              {h.autor_nome} ({isGestor ? 'Gestão' : 'Técnico'})
                            </span>
                            <span className="font-mono font-bold text-slate-900">
                              {formatCurrency(h.valor)}
                            </span>
                          </div>

                          {h.mensagem && (
                            <p className="text-slate-600 leading-snug">{h.mensagem}</p>
                          )}

                          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1 font-mono">
                            <Clock className="h-3 w-3" />
                            {new Date(h.data_hora).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </ScrollArea>
          </div>

          {/* Área de Edição / Contraproposta (se acionado Negociar) */}
          {modoNegociacao && (
            <form
              onSubmit={handleEnviarContraproposta}
              className="p-3.5 bg-amber-50/80 border border-amber-300 rounded-lg space-y-3 animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <RefreshCw className="h-4 w-4 text-amber-700 animate-spin" />
                  Propor Novo Valor ({autorTipo === 'gestor' ? 'Gestão' : 'Técnico'})
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setModoNegociacao(false)}
                  className="h-6 text-[11px] text-slate-500 hover:text-slate-800"
                >
                  Cancelar contraproposta
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Novo Valor Proposto (R$) *
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    step={0.01}
                    placeholder={`Valor atual: ${valorExibicao.toFixed(2)}`}
                    value={novoValor}
                    onChange={(e) => setNovoValor(e.target.value ? parseFloat(e.target.value) : '')}
                    className="h-9 text-xs bg-white"
                    required
                    autoFocus
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Justificativa / Observação
                  </Label>
                  <Input
                    placeholder="Ex: ajuste por complexidade, desconto no lote..."
                    value={mensagem}
                    onChange={(e) => setMensagem(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="submit"
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs gap-1.5"
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Enviar Contraproposta
                </Button>
              </div>
            </form>
          )}

          {/* Aviso quando o processo já estiver encerrado */}
          {isFinalizado && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                quote.status === 'aceito'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-rose-50 text-rose-900 border-rose-300'
              }`}
            >
              {quote.status === 'aceito' ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                  <div>
                    <strong>Orçamento Aceito:</strong> Negociação finalizada com sucesso no valor de{' '}
                    <strong>{formatCurrency(valorExibicao)}</strong>. Este orçamento pode ser
                    vinculado a uma Ordem de Serviço pelo time de gestão.
                  </div>
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-rose-700 shrink-0" />
                  <div>
                    <strong>Orçamento Recusado:</strong> A negociação foi encerrada sem acordo entre
                    as partes.
                  </div>
                </>
              )}
            </div>
          )}

          {/* Aviso de espera de resposta da outra parte */}
          {!isFinalizado && !podeAgir && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-800 flex items-center gap-2">
              <Clock className="h-4 w-4 text-sky-600 shrink-0" />
              <span>
                {quote.status === 'pendente_tecnico'
                  ? 'Aguardando resposta do técnico contratado.'
                  : 'Aguardando avaliação da proposta pela gestão.'}
              </span>
            </div>
          )}
        </div>

        {/* Rodapé com os 3 botões: Aceitar / Recusar / Negociar */}
        <DialogFooter className="gap-2 pt-2 border-t">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Fechar
          </Button>

          {!isFinalizado && podeAgir && !modoNegociacao && (
            <div className="flex flex-wrap items-center gap-2 justify-end w-full sm:w-auto">
              {/* Botão Recusar */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRecusar}
                disabled={saving}
                className="text-rose-700 border-rose-300 hover:bg-rose-50 hover:text-rose-800 text-xs gap-1.5"
              >
                <XCircle className="h-4 w-4" />
                Recusar
              </Button>

              {/* Botão Negociar */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setModoNegociacao(true)
                  setNovoValor(valorExibicao)
                }}
                disabled={saving}
                className="text-amber-700 border-amber-300 hover:bg-amber-50 hover:text-amber-800 text-xs gap-1.5"
              >
                <RefreshCw className="h-4 w-4" />
                Negociar
              </Button>

              {/* Botão Aceitar */}
              <Button
                type="button"
                size="sm"
                onClick={handleAceitar}
                disabled={saving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs gap-1.5"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Aceitar
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
