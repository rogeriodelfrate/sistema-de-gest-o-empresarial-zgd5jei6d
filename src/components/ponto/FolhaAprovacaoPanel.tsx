// Fase 1 do DP (folha): aba "Aprovação de Horas / Ajuste de Ponto" do Espelho
// de Ponto. O gestor valida as horas extras apuradas (pagar × banco de horas),
// lança ajuste de ponto com justificativa (fluxo time_adjustments existente,
// reutilizando createDirectManagerAdjustment) e grava a base da folha
// (coleção folha_aprovacoes, Fase 2 consumirá). Nada de GPS/captura aqui.
import { useState, useEffect, useCallback } from 'react'
import {
  CheckCircle2,
  ClipboardCheck,
  PlusCircle,
  ShieldCheck,
  Wallet,
  PiggyBank,
  Clock,
  Loader2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from '@/hooks/use-toast'
import {
  listFolhaAprovacoes,
  syncFolhaAprovacoesFromMirror,
} from '@/services/folhaAprovacoesService'
import {
  createDirectManagerAdjustment,
  formatMinutesToHHMM,
  TimeBankConfig,
} from '@/services/timeClockService'
import {
  TimeClockType,
  TimeAdjustmentType,
  UserModel,
  FolhaAprovacaoModel,
  DecisaoHoraExtra,
} from '@/types/erp'
import { formatDate } from '@/lib/formatters'

interface FolhaAprovacaoPanelProps {
  employees: UserModel[]
  selectedEmployeeId: string
  currentYear: number
  currentMonth: number
  totalExtraMinutes: number
  totalMissingMinutes: number
  totalWorkedMinutes: number
  totalExpectedMinutes: number
  totalMinutosNoturnosClt: number
  saldoBancoMinutos: number
  bankConfig: TimeBankConfig
  onAdjustmentSaved: () => Promise<void>
}

const monthsNames = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export function FolhaAprovacaoPanel({
  employees,
  selectedEmployeeId,
  currentYear,
  currentMonth,
  totalExtraMinutes,
  totalMissingMinutes,
  totalWorkedMinutes,
  totalExpectedMinutes,
  totalMinutosNoturnosClt,
  saldoBancoMinutos,
  bankConfig,
  onAdjustmentSaved,
}: FolhaAprovacaoPanelProps) {
  const { user } = useAuth()
  const [aprovacoes, setAprovacoes] = useState<FolhaAprovacaoModel[]>([])
  const [isLoadingAprov, setIsLoadingAprov] = useState(false)
  const [isSavingDecisao, setIsSavingDecisao] = useState(false)
  const [decisaoSelecionada, setDecisaoSelecionada] = useState<DecisaoHoraExtra | ''>('')
  const [observacaoDecisao, setObservacaoDecisao] = useState('')

  // Modal de ajuste de ponto (mesmo fluxo do "Novo Ajuste Manual" do espelho)
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false)
  const [adjustForm, setAdjustForm] = useState<{
    dataReferencia: string
    tipoAjuste: TimeAdjustmentType
    tipoMarcacao: TimeClockType
    horarioAjustado: string
    justificativa: string
  }>({
    dataReferencia: new Date().toISOString().slice(0, 10),
    tipoAjuste: 'inclusao_manual',
    tipoMarcacao: 'entrada',
    horarioAjustado: '08:00',
    justificativa: '',
  })
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false)

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId)
  const nomeColaborador = selectedEmployee?.name || selectedEmployee?.email || 'Colaborador'

  const aprovHoraExtra = aprovacoes.find((a) => a.tipo_lancamento === 'hora_extra')

  const carregarAprovacoes = useCallback(async () => {
    if (!selectedEmployeeId) return
    setIsLoadingAprov(true)
    try {
      const list = await listFolhaAprovacoes({
        colaboradorId: selectedEmployeeId,
        ano: currentYear,
        mes: currentMonth,
      })
      setAprovacoes(list)
      const extra = list.find((a) => a.tipo_lancamento === 'hora_extra')
      setDecisaoSelecionada(extra ? extra.decisao : '')
    } catch (err) {
      console.error('Erro ao carregar aprovações de folha:', err)
    } finally {
      setIsLoadingAprov(false)
    }
  }, [selectedEmployeeId, currentYear, currentMonth])

  useEffect(() => {
    carregarAprovacoes()
  }, [carregarAprovacoes])

  /** Grava a base da folha (coleção folha_aprovacoes) com a decisão do gestor. */
  const handleSalvarDecisao = async () => {
    if (!user) return
    if (totalExtraMinutes <= 0) {
      toast({
        title: 'Sem horas extras no período',
        description:
          'A apuração do espelho deste colaborador neste mês não registrou horas extras — nada a validar.',
        variant: 'destructive',
      })
      return
    }
    if (decisaoSelecionada !== 'pagar' && decisaoSelecionada !== 'banco') {
      toast({
        title: 'Escolha a destinação',
        description: 'Selecione PAGAR (verbas na folha) ou BANCO DE HORAS para as horas extras.',
        variant: 'destructive',
      })
      return
    }

    setIsSavingDecisao(true)
    try {
      const res = await syncFolhaAprovacoesFromMirror({
        colaboradorId: selectedEmployeeId,
        nomeColaborador,
        ano: currentYear,
        mes: currentMonth,
        gestorId: user.id,
        totalExtraMinutes,
        totalMissingMinutes,
        totalWorkedMinutes,
        totalExpectedMinutes,
        totalMinutosNoturnosClt,
        saldoBancoMinutos,
        decisao: decisaoSelecionada,
        observacao: observacaoDecisao.trim() || undefined,
      })
      toast({
        title: 'Aprovação gravada — base da folha atualizada',
        description: `${res.created} lançamento(s) registrado(s): horas extras ${decisaoSelecionada === 'pagar' ? 'para PAGAMENTO em folha' : 'no BANCO DE HORAS'}${totalMissingMinutes > 0 ? ' + faltas pendentes' : ''}.`,
      })
      setObservacaoDecisao('')
      await carregarAprovacoes()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao gravar aprovação'
      toast({
        title: 'Erro ao gravar aprovação',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSavingDecisao(false)
    }
  }

  const handleOpenAdjustModal = () => {
    setAdjustForm({
      dataReferencia: `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`,
      tipoAjuste: 'inclusao_manual',
      tipoMarcacao: 'entrada',
      horarioAjustado: '08:00',
      justificativa: '',
    })
    setIsAdjustModalOpen(true)
  }

  /** Ajuste de ponto na MESMA tela — reutiliza o fluxo validado de time_adjustments. */
  const handleSaveAdjustment = async () => {
    if (!user || !selectedEmployeeId) return
    if (!adjustForm.justificativa.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description:
          'Conforme a norma MTE 671, todo ajuste manual exige justificativa formal detalhada.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingAdjust(true)
    try {
      await createDirectManagerAdjustment({
        funcionarioId: selectedEmployeeId,
        tipoAjuste: adjustForm.tipoAjuste,
        tipoMarcacao: adjustForm.tipoMarcacao,
        dataReferencia: adjustForm.dataReferencia,
        horarioAjustado: adjustForm.horarioAjustado,
        justificativa: adjustForm.justificativa.trim(),
        gestorId: user.id,
      })
      toast({
        title: 'Ajuste registrado',
        description: 'Marcação ajustada com justificativa — a apuração do espelho foi atualizada.',
      })
      setIsAdjustModalOpen(false)
      await onAdjustmentSaved()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na gravação do ajuste'
      toast({
        title: 'Erro ao registrar ajuste',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingAdjust(false)
    }
  }

  return (
    <Card className="border-teal-200 dark:border-teal-900/60 shadow-sm print:hidden">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-black flex items-center gap-2 text-teal-800 dark:text-teal-300">
          <ClipboardCheck className="w-4 h-4" />
          Aprovação de Horas / Ajuste de Ponto — {nomeColaborador} — {monthsNames[currentMonth - 1]}
          /{currentYear}
        </CardTitle>
        <CardDescription className="text-xs">
          Validação do gestor sobre a apuração do espelho: horas extras (pagar × banco de horas),
          faltas e saldo do banco. O que for validado aqui fica gravado como base da folha (Fase 1
          do DP). Ajuste de ponto na mesma tela, com justificativa obrigatória.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* RESUMO DA APURAÇÃO DO ESPELHO NO PERÍODO */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 block">Horas Extras</span>
            <span className="text-base font-mono font-bold text-emerald-600 block">
              +{formatMinutesToHHMM(totalExtraMinutes)}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 block">Faltas / Atrasos</span>
            <span className="text-base font-mono font-bold text-rose-600 block">
              -{formatMinutesToHHMM(totalMissingMinutes)}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 block">Trabalhado / Previsto</span>
            <span className="text-base font-mono font-bold text-slate-800 dark:text-slate-200 block">
              {formatMinutesToHHMM(totalWorkedMinutes)} /{' '}
              {formatMinutesToHHMM(totalExpectedMinutes)}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 block">Saldo Banco de Horas</span>
            <span
              className={`text-base font-mono font-bold block ${
                saldoBancoMinutos >= 0 ? 'text-teal-600' : 'text-rose-600'
              }`}
            >
              {saldoBancoMinutos >= 0 ? '+' : ''}
              {formatMinutesToHHMM(saldoBancoMinutos)}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 block">Adicional Noturno (CLT)</span>
            <span className="text-base font-mono font-bold text-indigo-600 block">
              {formatMinutesToHHMM(totalMinutosNoturnosClt)}
            </span>
          </div>
        </div>

        {/* DECISÃO: PAGAR × BANCO DE HORAS (por colaborador-mês) */}
        <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-teal-800 dark:text-teal-300">
            <ShieldCheck className="w-4 h-4" />
            Horas extras do mês — decisão do gestor
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
            <div>
              <Label className="text-[11px] text-slate-600">Destinação das horas extras</Label>
              <Select
                value={decisaoSelecionada}
                onValueChange={(val) => setDecisaoSelecionada(val as DecisaoHoraExtra)}
                disabled={totalExtraMinutes <= 0 || isSavingDecisao}
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pagar">Pagar em folha</SelectItem>
                  <SelectItem value="banco">Registrar no banco de horas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[11px] text-slate-600">Observação (opcional)</Label>
              <Input
                value={observacaoDecisao}
                onChange={(e) => setObservacaoDecisao(e.target.value)}
                placeholder="Ex: Acordo individual de compensação assinado..."
                className="text-xs h-9"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2 text-[11px]">
              {aprovHoraExtra ? (
                aprovHoraExtra.status === 'validado' ? (
                  <Badge className="bg-teal-600 text-white text-[10px] gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Validado —{' '}
                    {aprovHoraExtra.decisao === 'pagar' ? 'pagar em folha' : 'banco de horas'} (
                    {formatDate(aprovHoraExtra.data_aprovacao || '')})
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Pendente de decisão
                  </Badge>
                )
              ) : totalExtraMinutes > 0 ? (
                <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-700">
                  Pendente de validação do gestor
                </Badge>
              ) : (
                <span className="text-slate-500">Sem horas extras no período.</span>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleSalvarDecisao}
              disabled={isSavingDecisao || totalExtraMinutes <= 0}
              className="text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold gap-1.5"
            >
              {isSavingDecisao ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ClipboardCheck className="w-3.5 h-3.5" />
              )}
              {aprovHoraExtra?.status === 'validado' ? 'Regravar decisão' : 'Validar e gravar'}
            </Button>
          </div>
        </div>

        {/* LANÇAMENTOS GRAVADOS COMO BASE DA FOLHA */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-teal-600" />
              Base da folha gravada (folha_aprovacoes)
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={carregarAprovacoes}
              disabled={isLoadingAprov}
              className="text-[11px] h-7"
            >
              {isLoadingAprov ? 'Atualizando...' : 'Atualizar'}
            </Button>
          </div>
          {aprovacoes.length === 0 ? (
            <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500">
              Nenhum lançamento gravado para {monthsNames[currentMonth - 1]}/{currentYear}. Nada
              entra na folha sem validação do gestor.
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 uppercase text-[9px] tracking-wider">
                    <th className="p-2">Tipo</th>
                    <th className="p-2 text-center">Horas</th>
                    <th className="p-2 text-center">Decisão</th>
                    <th className="p-2 text-center">Status</th>
                    <th className="p-2">Aprovado por / em</th>
                    <th className="p-2">Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {aprovacoes.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 font-semibold capitalize">
                        {a.tipo_lancamento.replace('_', ' ')}
                      </td>
                      <td className="p-2 text-center font-mono font-bold">
                        {a.tipo_lancamento === 'falta' ? '-' : '+'}
                        {formatMinutesToHHMM(a.minutos || 0)}
                      </td>
                      <td className="p-2 text-center">
                        {a.decisao === 'pagar' ? (
                          <Badge className="bg-emerald-100 text-emerald-800 text-[9px] gap-1">
                            <Wallet className="w-3 h-3" /> Pagar
                          </Badge>
                        ) : a.decisao === 'banco' ? (
                          <Badge className="bg-indigo-100 text-indigo-800 text-[9px] gap-1">
                            <PiggyBank className="w-3 h-3" /> Banco
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[9px]">
                            —
                          </Badge>
                        )}
                      </td>
                      <td className="p-2 text-center">
                        {a.status === 'validado' ? (
                          <Badge className="bg-teal-100 text-teal-800 text-[9px]">Validado</Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[9px] border-amber-400 text-amber-700"
                          >
                            Pendente
                          </Badge>
                        )}
                      </td>
                      <td className="p-2 text-slate-600">
                        {a.aprovado_por || '—'}{' '}
                        {a.data_aprovacao ? `em ${formatDate(a.data_aprovacao)}` : ''}
                      </td>
                      <td className="p-2 text-slate-500 max-w-[220px] truncate">
                        {a.observacao || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* AJUSTE DE PONTO NA MESMA TELA */}
        <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
              <PlusCircle className="w-4 h-4" />
              Ajuste de ponto (corrigir erros de marcação)
            </div>
            <p className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
              Inclusão/correção de marcação com justificativa — usa o fluxo oficial de ajustes (MTE
              671) e atualiza a apuração exibida.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleOpenAdjustModal}
            className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
          >
            <Clock className="w-3.5 h-3.5" />
            Ajustar marcação
          </Button>
        </div>

        {/* MODAL: AJUSTE DE PONTO (fluxo time_adjustments existente) */}
        <Dialog open={isAdjustModalOpen} onOpenChange={setIsAdjustModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-amber-500" />
                Ajustar Marcação de Ponto — {nomeColaborador}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Conforme a Portaria MTE 671/2021, a marcação original nunca é alterada; este ajuste
                será anexado com justificativa obrigatória e registro de auditoria.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs text-slate-600">Data de Referência</Label>
                  <Input
                    type="date"
                    value={adjustForm.dataReferencia}
                    onChange={(e) =>
                      setAdjustForm((prev) => ({ ...prev, dataReferencia: e.target.value }))
                    }
                    className="text-xs h-9"
                  />
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Horário Ajustado</Label>
                  <Input
                    type="time"
                    value={adjustForm.horarioAjustado}
                    onChange={(e) =>
                      setAdjustForm((prev) => ({ ...prev, horarioAjustado: e.target.value }))
                    }
                    className="text-xs h-9 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs text-slate-600">Tipo de Ajuste</Label>
                  <Select
                    value={adjustForm.tipoAjuste}
                    onValueChange={(val: TimeAdjustmentType) =>
                      setAdjustForm((prev) => ({ ...prev, tipoAjuste: val }))
                    }
                  >
                    <SelectTrigger className="text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inclusao_manual">Inclusão Manual</SelectItem>
                      <SelectItem value="correcao_horario">Correção de Horário</SelectItem>
                      <SelectItem value="estorno">Estorno de Marcação</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Tipo da Marcação</Label>
                  <Select
                    value={adjustForm.tipoMarcacao}
                    onValueChange={(val: TimeClockType) =>
                      setAdjustForm((prev) => ({ ...prev, tipoMarcacao: val }))
                    }
                  >
                    <SelectTrigger className="text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="entrada">Entrada</SelectItem>
                      <SelectItem value="intervalo_saida">Saída Intervalo</SelectItem>
                      <SelectItem value="intervalo_retorno">Retorno Intervalo</SelectItem>
                      <SelectItem value="saida">Saída Final</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-600">
                  Justificativa Obrigatória <span className="text-rose-500">*</span>
                </Label>
                <Textarea
                  rows={3}
                  placeholder="Ex: Esquecimento de marcação de retorno de intervalo devido a atendimento emergencial na OS 104."
                  value={adjustForm.justificativa}
                  onChange={(e) =>
                    setAdjustForm((prev) => ({ ...prev, justificativa: e.target.value }))
                  }
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAdjustModalOpen(false)}
                disabled={isSubmittingAdjust}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveAdjustment}
                disabled={isSubmittingAdjust}
                className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {isSubmittingAdjust ? 'Gravando...' : 'Gravar Ajuste Oficial'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
