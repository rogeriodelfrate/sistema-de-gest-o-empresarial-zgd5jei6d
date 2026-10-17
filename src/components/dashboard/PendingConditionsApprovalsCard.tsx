import React, { useState } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  MessageSquare,
  Clock,
  User,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Percent,
  Check,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react'
import { ProposalModel, PriceTableModel } from '@/types/erp'
import { formatCurrency, formatDateTime } from '@/lib/formatters'
import { toast } from '@/hooks/use-toast'
import {
  aprovarCondicoesProposta,
  reprovarCondicoesProposta,
  negociarCondicoesProposta,
  responderContraproposta,
} from '@/services/pricingService'

interface PendingConditionsApprovalsCardProps {
  proposals: ProposalModel[]
  tables?: PriceTableModel[]
  currentUser: { id: string; name?: string; email?: string } | null
  canApprove: boolean // Admin ou Gestor
  onRefresh: () => void
}

export function PendingConditionsApprovalsCard({
  proposals,
  tables = [],
  currentUser,
  canApprove,
  onRefresh,
}: PendingConditionsApprovalsCardProps) {
  // Filtrar propostas com aprovação pendente ou contraproposta
  const pendingProposals = proposals.filter((p) => {
    const st = p.status_aprovacao_condicoes
    const isPending = st === 'pendente' || st === 'contraproposta' || st === 'negociacao'
    if (!isPending) return false

    // Se o usuário não tem poder de aprovação (consultor), mostra apenas as suas solicitações
    if (!canApprove) {
      return (
        p.solicitante_aprovacao_id === currentUser?.id ||
        p.vendedor === currentUser?.id ||
        (currentUser?.email && p.solicitante_aprovacao_nome?.includes(currentUser.email))
      )
    }
    return true
  })

  // Estados dos Modais de Ação do Gestor / Consultor
  const [selectedProposal, setSelectedProposal] = useState<ProposalModel | null>(null)
  const [actionType, setActionType] = useState<
    'aprovar' | 'reprovar' | 'negociar' | 'responder_contraproposta' | null
  >(null)
  const [parecerText, setParecerText] = useState('')
  const [contraServicos, setContraServicos] = useState<number>(0)
  const [contraProdutos, setContraProdutos] = useState<number>(0)
  const [observacaoContraproposta, setObservacaoContraproposta] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const openAction = (
    prop: ProposalModel,
    action: 'aprovar' | 'reprovar' | 'negociar' | 'responder_contraproposta',
  ) => {
    setSelectedProposal(prop)
    setActionType(action)
    setParecerText('')

    if (action === 'negociar') {
      const curServ = Number(prop.ajuste_servicos_percentual) || 0
      const curProd = Number(prop.ajuste_produtos_percentual) || 0
      setContraServicos(curServ)
      setContraProdutos(curProd)
      setObservacaoContraproposta(
        'Contraproposta ajustada conforme política comercial e margem mínima da empresa.',
      )
    }
  }

  const closeAction = () => {
    setSelectedProposal(null)
    setActionType(null)
    setParecerText('')
    setObservacaoContraproposta('')
  }

  // Executar Aprovação
  const handleAprovar = async () => {
    if (!selectedProposal || !currentUser) return
    try {
      setSubmitting(true)
      await aprovarCondicoesProposta(
        selectedProposal.id,
        {
          id: currentUser.id,
          nome: currentUser.name || currentUser.email || 'Gestor Comercial',
        },
        parecerText.trim() || 'Condições comerciais autorizadas pelo gestor.',
      )
      toast({
        title: 'Condições Aprovadas!',
        description: `Proposta ${selectedProposal.numero} liberada para envio e compartilhamento.`,
      })
      closeAction()
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao aprovar',
        description: err?.message || 'Falha ao processar aprovação.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // Executar Reprovação (reverte para tabela original)
  const handleReprovar = async () => {
    if (!selectedProposal || !currentUser) return
    if (!parecerText.trim()) {
      toast({
        title: 'Parecer obrigatório',
        description: 'Informe a justificativa da reprovação para orientar o consultor.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSubmitting(true)
      // Buscar dados da tabela original caso existam nos detalhes da solicitação
      const detalhes = (selectedProposal.detalhes_solicitacao_condicoes as any) || {}
      let tabelaOriginal: any = undefined
      if (detalhes.tabela_anterior_id || detalhes.tabela_anterior_nome) {
        const tbl = tables.find(
          (t) => t.id === detalhes.tabela_anterior_id || t.nome === detalhes.tabela_anterior_nome,
        )
        if (tbl) {
          tabelaOriginal = {
            id: tbl.id,
            nome: tbl.nome,
            percentualServicos: Number(tbl.percentual_servicos) || 0,
            percentualProdutos: Number(tbl.percentual_produtos) || 0,
          }
        }
      }

      await reprovarCondicoesProposta(
        selectedProposal.id,
        {
          id: currentUser.id,
          nome: currentUser.name || currentUser.email || 'Gestor Comercial',
        },
        parecerText.trim(),
        tabelaOriginal,
      )
      toast({
        title: 'Condições Reprovadas',
        description: `Proposta ${selectedProposal.numero} retornada para as condições contratuais padrão.`,
      })
      closeAction()
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao reprovar',
        description: err?.message || 'Falha ao processar reprovação.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // Executar Negociação / Contraproposta do Gestor
  const handleNegociar = async () => {
    if (!selectedProposal || !currentUser) return
    try {
      setSubmitting(true)
      await negociarCondicoesProposta(
        selectedProposal.id,
        {
          id: currentUser.id,
          nome: currentUser.name || currentUser.email || 'Gestor Comercial',
        },
        {
          ajusteServicos: Number(contraServicos) || 0,
          ajusteProdutos: Number(contraProdutos) || 0,
          observacao:
            observacaoContraproposta.trim() ||
            'Contraproposta enviada pelo gestor de acordo com a política de comissão.',
        },
      )
      toast({
        title: 'Contraproposta enviada!',
        description: `O consultor receberá a contraproposta na proposta ${selectedProposal.numero}.`,
      })
      closeAction()
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao enviar contraproposta',
        description: err?.message || 'Falha ao registrar contraproposta.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // Resposta do Consultor à Contraproposta (Aceitar ou Renegociar)
  const handleRespostaConsultor = async (acao: 'aceitar' | 'recusar') => {
    if (!selectedProposal) return
    try {
      setSubmitting(true)
      const contraJson = (selectedProposal.contraproposta_json as any) || {}
      await responderContraproposta(selectedProposal.id, acao, contraJson, parecerText.trim())
      toast({
        title:
          acao === 'aceitar'
            ? 'Contraproposta aceita!'
            : 'Contraproposta recusada / reenviada para análise',
        description:
          acao === 'aceitar'
            ? `Condições aprovadas! Proposta ${selectedProposal.numero} liberada para envio.`
            : `Proposta ${selectedProposal.numero} retornada para reconsideração do gestor.`,
      })
      closeAction()
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao responder contraproposta',
        description: err?.message || 'Falha ao salvar resposta.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (pendingProposals.length === 0) {
    return (
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-800">
              <CheckCircle className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Aprovações de Condições Comerciais
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Workflow de alçadas e políticas de comissão de propostas com override
              </CardDescription>
            </div>
          </div>
          <Badge
            variant="outline"
            className="text-xs font-semibold bg-emerald-50 text-emerald-800 border-emerald-200"
          >
            0 pendentes
          </Badge>
        </CardHeader>
        <CardContent className="py-6 text-center text-slate-500 text-xs">
          Nenhuma solicitação de condições comerciais pendente no momento. Todas as propostas estão
          aderentes à política comercial oficial.
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      <Card className="border-amber-200 shadow-sm bg-gradient-to-br from-amber-50/50 via-white to-amber-50/20">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                Aprovações de Condições Pendentes
                <Badge className="bg-amber-600 text-white font-bold text-xs">
                  {pendingProposals.length}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs text-slate-600">
                {canApprove
                  ? 'Propostas com tratativas comerciais pontuais aguardando parecer ou negociação do gestor'
                  : 'Suas solicitações de condições pontuais em análise pela diretoria/gestão'}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 p-3 sm:p-5 pt-0">
          <div className="space-y-3">
            {pendingProposals.map((p) => {
              const detalhes = (p.detalhes_solicitacao_condicoes as any) || {}
              const contra = (p.contraproposta_json as any) || {}
              const isContra = p.status_aprovacao_condicoes === 'contraproposta'
              const clientName =
                p.expand?.cliente?.nome_razao ||
                p.expand?.cliente?.nome_fantasia ||
                'Cliente não identificado'

              const servicosReq = p.ajuste_servicos_percentual ?? 0
              const produtosReq = p.ajuste_produtos_percentual ?? 0
              const tabelaSol = p.tabela_preco_nome || 'Personalizada'
              const tabelaOrig = detalhes.tabela_anterior_nome || 'Tabela da Classificação'

              return (
                <div
                  key={p.id}
                  className="bg-white border border-amber-200/90 rounded-xl p-3.5 sm:p-4 shadow-2xs hover:shadow-sm transition-all space-y-3"
                >
                  {/* Cabeçalho do Card */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 text-xs sm:text-sm">
                          {p.numero}
                        </span>
                        <span className="text-xs font-semibold text-slate-800">{clientName}</span>
                        {isContra ? (
                          <Badge className="bg-purple-100 text-purple-900 border-purple-200 text-[10px] font-semibold">
                            Contraproposta Recebida
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-200 text-[10px] font-semibold">
                            Aguardando Gestor
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 flex-wrap">
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3 text-slate-400" />
                          Consultor: <strong>{p.solicitante_aprovacao_nome || 'Consultor'}</strong>
                        </span>
                        {p.data_solicitacao_aprovacao && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            {formatDateTime(p.data_solicitacao_aprovacao)}
                          </span>
                        )}
                        <span>
                          Valor Proposta:{' '}
                          <strong className="text-slate-900">{formatCurrency(p.valor)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Comparativo de Condições lado a lado */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-2.5 sm:p-3 rounded-lg border border-slate-200 text-xs">
                    {/* Tabela Original */}
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                        Condição Padrão da Classificação
                      </span>
                      <div className="font-semibold text-slate-800 truncate">{tabelaOrig}</div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-3">
                        <span>
                          Serviços: <strong>{detalhes.ajuste_servicos_anterior ?? 0}%</strong>
                        </span>
                        <span>
                          Produtos: <strong>{detalhes.ajuste_produtos_anterior ?? 0}%</strong>
                        </span>
                      </div>
                    </div>

                    {/* Condição Solicitada */}
                    <div className="space-y-1 bg-amber-50/70 p-2 rounded border border-amber-200/80">
                      <span className="text-[10px] uppercase font-bold text-amber-700 tracking-wider flex items-center gap-1">
                        <ArrowRight className="h-3 w-3" /> Condição Solicitada na Proposta
                      </span>
                      <div className="font-bold text-slate-900 truncate">{tabelaSol}</div>
                      <div className="text-[11px] text-amber-950 flex items-center gap-3 font-mono font-semibold">
                        <span className="flex items-center gap-0.5">
                          Serviços:
                          <strong
                            className={
                              servicosReq < 0
                                ? 'text-rose-600'
                                : servicosReq > 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-700'
                            }
                          >
                            {servicosReq > 0 ? `+${servicosReq}` : servicosReq}%
                          </strong>
                        </span>
                        <span>·</span>
                        <span className="flex items-center gap-0.5">
                          Produtos:
                          <strong
                            className={
                              produtosReq < 0
                                ? 'text-rose-600'
                                : produtosReq > 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-700'
                            }
                          >
                            {produtosReq > 0 ? `+${produtosReq}` : produtosReq}%
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Justificativa Comercial */}
                  {detalhes.motivo_solicitacao && (
                    <div className="text-xs bg-white p-2.5 rounded border border-slate-200 space-y-1">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                        <MessageSquare className="h-3 w-3 text-blue-600" />
                        Justificativa Comercial do Consultor:
                      </div>
                      <p className="text-slate-600 italic text-[11px] pl-4 border-l-2 border-blue-400">
                        &quot;{detalhes.motivo_solicitacao}&quot;
                      </p>
                    </div>
                  )}

                  {/* Detalhes da Contraproposta se houver */}
                  {isContra && contra && (
                    <div className="text-xs bg-purple-50 p-2.5 rounded border border-purple-200 space-y-1.5">
                      <div className="flex items-center justify-between text-purple-900 font-semibold text-[11px]">
                        <span>Contraproposta do Gestor ({contra.gestor_nome || 'Gestor'}):</span>
                        <span className="font-mono text-[10px]">
                          Serviços: {contra.ajuste_servicos_percentual}% · Produtos:{' '}
                          {contra.ajuste_produtos_percentual}%
                        </span>
                      </div>
                      {contra.observacao && (
                        <p className="text-purple-800 text-[11px] italic">
                          &quot;{contra.observacao}&quot;
                        </p>
                      )}
                    </div>
                  )}

                  {/* Botões de Ação */}
                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    {canApprove ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAction(p, 'reprovar')}
                          className="h-8 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1" />
                          Reprovar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAction(p, 'negociar')}
                          className="h-8 text-xs text-purple-700 border-purple-200 hover:bg-purple-50"
                        >
                          <Percent className="h-3.5 w-3.5 mr-1" />
                          Negociar (Contraproposta)
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openAction(p, 'aprovar')}
                          className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <Check className="h-3.5 w-3.5 mr-1" />
                          Aprovar Condições
                        </Button>
                      </>
                    ) : (
                      /* Visão do Consultor */
                      <>
                        {isContra ? (
                          <Button
                            size="sm"
                            onClick={() => openAction(p, 'responder_contraproposta')}
                            className="h-8 text-xs bg-purple-700 hover:bg-purple-800 text-white font-semibold"
                          >
                            <MessageSquare className="h-3.5 w-3.5 mr-1" />
                            Revisar e Responder Contraproposta
                          </Button>
                        ) : (
                          <span className="text-[11px] text-amber-800 font-medium italic flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" /> Aguardando deliberação da gerência
                            comercial
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* MODAL DE APROVAÇÃO */}
      <Dialog open={actionType === 'aprovar'} onOpenChange={(op) => !op && closeAction()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-emerald-800">
              <CheckCircle className="h-5 w-5 text-emerald-600" />
              Aprovar Condições Comerciais
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Proposta {selectedProposal?.numero} — Autorizar percentuais solicitados pelo
              consultor.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs space-y-1">
              <span className="font-semibold text-emerald-950 block">Condições autorizadas:</span>
              <p className="text-emerald-800 font-mono text-[11px]">
                Serviços: {selectedProposal?.ajuste_servicos_percentual ?? 0}% · Produtos:{' '}
                {selectedProposal?.ajuste_produtos_percentual ?? 0}%
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Parecer do Gestor (Opcional)</Label>
              <Textarea
                value={parecerText}
                onChange={(e) => setParecerText(e.target.value)}
                placeholder="Ex: Condições validadas conforme volume garantido..."
                className="text-xs min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeAction}
              disabled={submitting}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleAprovar}
              disabled={submitting}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {submitting ? 'Aprovando...' : 'Confirmar Aprovação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE REPROVAÇÃO */}
      <Dialog open={actionType === 'reprovar'} onOpenChange={(op) => !op && closeAction()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-rose-800">
              <XCircle className="h-5 w-5 text-rose-600" />
              Reprovar Condições Comerciais
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              A proposta {selectedProposal?.numero} será restaurada para a tabela original da
              classificação do cliente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 space-y-1">
              <span className="font-semibold block">Aviso de Política Comercial:</span>
              <p className="text-[11px] leading-relaxed">
                Os percentuais de serviços e produtos retornarão aos patamares padrão da empresa.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-800">
                Parecer / Motivo da Reprovação *
              </Label>
              <Textarea
                value={parecerText}
                onChange={(e) => setParecerText(e.target.value)}
                placeholder="Justifique a decisão com base na política de comissão ou margem mínima da empresa..."
                className="text-xs min-h-[80px]"
                required
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeAction}
              disabled={submitting}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleReprovar}
              disabled={submitting || !parecerText.trim()}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
            >
              {submitting ? 'Reprovando...' : 'Confirmar Reprovação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE NEGOCIAÇÃO / CONTRAPROPOSTA DO GESTOR */}
      <Dialog open={actionType === 'negociar'} onOpenChange={(op) => !op && closeAction()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-purple-900">
              <Percent className="h-5 w-5 text-purple-700" />
              Negociar Condições (Montar Contraproposta)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina os percentuais viáveis segundo a política de comissão da empresa para a
              proposta {selectedProposal?.numero}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Contraproposta Serviços (%)</Label>
                <div className="relative">
                  <Input
                    type="number"
                    step="0.1"
                    value={contraServicos}
                    onChange={(e) => setContraServicos(parseFloat(e.target.value) || 0)}
                    className="h-9 text-xs font-mono font-bold pr-6"
                  />
                  <span className="absolute right-2 top-2 text-xs font-bold text-slate-400 pointer-events-none">
                    %
                  </span>
                </div>
                <span className="text-[10px] text-slate-400">Negativo = Desconto em serviços</span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Contraproposta Produtos (%)</Label>
                <div className="relative">
                  <Input
                    type="number"
                    step="0.1"
                    value={contraProdutos}
                    onChange={(e) => setContraProdutos(parseFloat(e.target.value) || 0)}
                    className="h-9 text-xs font-mono font-bold pr-6"
                  />
                  <span className="absolute right-2 top-2 text-xs font-bold text-slate-400 pointer-events-none">
                    %
                  </span>
                </div>
                <span className="text-[10px] text-slate-400">Negativo = Desconto em produtos</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Observação Comercial / Política de Comissão
              </Label>
              <Textarea
                value={observacaoContraproposta}
                onChange={(e) => setObservacaoContraproposta(e.target.value)}
                placeholder="Explique os parâmetros da contraproposta acordados pela diretoria..."
                className="text-xs min-h-[75px]"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeAction}
              disabled={submitting}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleNegociar}
              disabled={submitting}
              className="text-xs bg-purple-700 hover:bg-purple-800 text-white font-semibold"
            >
              {submitting ? 'Enviando...' : 'Enviar Contraproposta ao Consultor'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE RESPOSTA DO CONSULTOR À CONTRAPROPOSTA */}
      <Dialog
        open={actionType === 'responder_contraproposta'}
        onOpenChange={(op) => !op && closeAction()}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-slate-900">
              <MessageSquare className="h-5 w-5 text-purple-700" />
              Contraproposta do Gestor
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Avalie a deliberação do gestor para a proposta {selectedProposal?.numero}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            {selectedProposal?.contraproposta_json && (
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg text-xs space-y-2">
                <div className="flex items-center justify-between font-semibold text-purple-950">
                  <span>Valores Propostos pelo Gestor:</span>
                  <span className="font-mono">
                    Serviços: {selectedProposal.contraproposta_json.ajuste_servicos_percentual}% ·
                    Produtos: {selectedProposal.contraproposta_json.ajuste_produtos_percentual}%
                  </span>
                </div>
                {selectedProposal.contraproposta_json.observacao && (
                  <p className="text-purple-800 italic text-[11px]">
                    &quot;{selectedProposal.contraproposta_json.observacao}&quot;
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Nova Justificativa (caso discorde / queira renegociar)
              </Label>
              <Textarea
                value={parecerText}
                onChange={(e) => setParecerText(e.target.value)}
                placeholder="Se recusar a contraproposta, detalhe o novo ponto comercial..."
                className="text-xs min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleRespostaConsultor('recusar')}
              disabled={submitting}
              className="text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Recusar / Renegociar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => handleRespostaConsultor('aceitar')}
              disabled={submitting}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <Check className="h-3.5 w-3.5 mr-1" />
              Aceitar Contraproposta e Liberar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
