import React, { useState, useEffect } from 'react'
import {
  Clock,
  Calendar,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  PlusCircle,
  MinusCircle,
  HelpCircle,
  FileText,
  User,
  ShieldCheck,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Layers,
  Award,
  ArrowRight,
  Info,
  DollarSign,
  Briefcase,
  CalendarDays,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  TimeBankMovementModel,
  TimeBankMovementType,
  TipoAcordoBancoHoras,
  UserModel,
  EmployeeModel,
  EscalaSemanal,
} from '@/types/erp'
import {
  getEligibleEmployeesList,
  getEmployeeRecordByUserId,
  getEmployeeTimeBankConfig,
  getEmployeeTimeBankMovements,
  summarizeEmployeeTimeBank,
  registerTimeBankCompensacao,
  registerTimeBankAjusteGestor,
  registerTimeBankLiquidacao,
  updateEmployeeBankAgreement,
  updateEmployeeEscalaSemanal,
  buildDefaultEscalaFromLegacy,
  calculateEscalaTotalHoras,
  formatMinutesToHHMM,
  BankSummaryResult,
  TimeBankConfig,
} from '@/services/timeClockService'
import { formatDate, formatDateTime } from '@/lib/formatters'
import { EscalaSemanalEditor } from '@/components/ponto/EscalaSemanalEditor'

export function TimeBankView() {
  const { user, canManagePonto } = useAuth()

  // Lista de funcionários para o gestor
  const [employees, setEmployees] = useState<UserModel[]>([])
  const [selectedUserId, setSelectedUserId] = useState<string>('')
  const [employeeRecord, setEmployeeRecord] = useState<EmployeeModel | null>(null)

  // Movimentos e resumo
  const [movements, setMovements] = useState<TimeBankMovementModel[]>([])
  const [summary, setSummary] = useState<BankSummaryResult | null>(null)
  const [config, setConfig] = useState<TimeBankConfig>(getEmployeeTimeBankConfig())
  const [isLoading, setIsLoading] = useState<boolean>(false)

  // Modais do Gestor
  const [isCompensacaoModalOpen, setIsCompensacaoModalOpen] = useState<boolean>(false)
  const [compensacaoForm, setCompensacaoForm] = useState<{
    dataReferencia: string
    horas: string
    minutos: string
    observacao: string
  }>({
    dataReferencia: new Date().toISOString().slice(0, 10),
    horas: '08',
    minutos: '00',
    observacao: '',
  })
  const [isSubmittingCompensacao, setIsSubmittingCompensacao] = useState<boolean>(false)

  // Modal Ajuste Manual do Gestor
  const [isAjusteModalOpen, setIsAjusteModalOpen] = useState<boolean>(false)
  const [ajusteForm, setAjusteForm] = useState<{
    dataReferencia: string
    sinal: 'credito' | 'debito'
    horas: string
    minutos: string
    observacao: string
  }>({
    dataReferencia: new Date().toISOString().slice(0, 10),
    sinal: 'credito',
    horas: '01',
    minutos: '00',
    observacao: '',
  })
  const [isSubmittingAjuste, setIsSubmittingAjuste] = useState<boolean>(false)

  // Modal de Liquidação / Rescisão / Pagamento
  const [isLiquidacaoModalOpen, setIsLiquidacaoModalOpen] = useState<boolean>(false)
  const [liquidacaoForm, setLiquidacaoForm] = useState<{
    tipo: 'pagamento_rescisao' | 'pagamento_expirado'
    dataReferencia: string
    horas: string
    minutos: string
    observacao: string
  }>({
    tipo: 'pagamento_rescisao',
    dataReferencia: new Date().toISOString().slice(0, 10),
    horas: '00',
    minutos: '00',
    observacao: '',
  })
  const [isSubmittingLiquidacao, setIsSubmittingLiquidacao] = useState<boolean>(false)

  // Modal de Configuração do Acordo (Gestor)
  const [isAgreementModalOpen, setIsAgreementModalOpen] = useState<boolean>(false)
  const [agreementForm, setAgreementForm] = useState<{
    tipoAcordo: TipoAcordoBancoHoras
    dataAssinatura: string
    toleranciaMinutos: number
    limiteMeses: number
    escalaSemanal: EscalaSemanal
  }>({
    tipoAcordo: 'individual_escrito',
    dataAssinatura: '',
    toleranciaMinutos: 10,
    limiteMeses: 6,
    escalaSemanal: buildDefaultEscalaFromLegacy(),
  })

  // Modal exclusivo de edição da Escala Semanal
  const [isEscalaModalOpen, setIsEscalaModalOpen] = useState(false)
  const [isSavingEscala, setIsSavingEscala] = useState(false)
  const [editingEscala, setEditingEscala] = useState<EscalaSemanal>(buildDefaultEscalaFromLegacy())
  const [isSubmittingAgreement, setIsSubmittingAgreement] = useState<boolean>(false)

  // 1. Carrega lista de funcionários
  useEffect(() => {
    const loadEmps = async () => {
      try {
        const list = await getEligibleEmployeesList()
        setEmployees(list)
        if (list.length > 0) {
          const defaultUser = list.find((e) => e.id === user?.id) || list[0]
          setSelectedUserId(defaultUser.id)
        }
      } catch (err) {
        console.error('Erro ao listar usuários:', err)
      }
    }
    loadEmps()
  }, [user])

  // 2. Carrega dados do funcionário selecionado
  const loadEmployeeData = async () => {
    if (!selectedUserId) return
    setIsLoading(true)
    try {
      const [empRec, movs] = await Promise.all([
        getEmployeeRecordByUserId(selectedUserId),
        getEmployeeTimeBankMovements(selectedUserId),
      ])
      setEmployeeRecord(empRec)

      const cfg = getEmployeeTimeBankConfig(empRec || undefined)
      setConfig(cfg)

      const sum = summarizeEmployeeTimeBank(movs, cfg)
      setSummary(sum)
      setMovements(movs)

      // Atualiza formulário do acordo se abrir modal
      const escalaAtual =
        empRec?.escala_semanal ||
        buildDefaultEscalaFromLegacy(
          empRec?.jornada_entrada_padrao || '08:00',
          empRec?.jornada_saida_padrao || '17:48',
          empRec?.jornada_intervalo_minutos || 60,
        )
      setAgreementForm({
        tipoAcordo: cfg.tipoAcordo,
        dataAssinatura: cfg.dataAssinaturaAcordo || new Date().toISOString().slice(0, 10),
        toleranciaMinutos: cfg.toleranciaMinutos,
        limiteMeses: cfg.limiteMesesCompensacao,
        escalaSemanal: escalaAtual,
      })
      setEditingEscala(escalaAtual)
    } catch (err) {
      console.error('Erro ao buscar dados do banco de horas:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar as movimentações do banco de horas.',
        variant: 'destructive',
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadEmployeeData()
  }, [selectedUserId])

  // Submeter Registro de Compensação (Folga)
  const handleSaveCompensacao = async () => {
    if (!user || !selectedUserId) return
    const h = parseInt(compensacaoForm.horas, 10) || 0
    const m = parseInt(compensacaoForm.minutos, 10) || 0
    const totalMinutos = h * 60 + m

    if (totalMinutos <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe as horas a serem compensadas (maior que 00:00).',
        variant: 'destructive',
      })
      return
    }

    if (!compensacaoForm.observacao.trim()) {
      toast({
        title: 'Observação obrigatória',
        description: 'Informe o motivo da folga/compensação concedida ao colaborador.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingCompensacao(true)
    try {
      await registerTimeBankCompensacao({
        funcionarioId: selectedUserId,
        dataReferencia: compensacaoForm.dataReferencia,
        minutos: totalMinutos,
        observacao: compensacaoForm.observacao.trim(),
        gestorId: user.id,
      })

      toast({
        title: 'Compensação Registrada',
        description: `Deduzido ${formatMinutesToHHMM(totalMinutos)} do saldo do banco de horas com sucesso.`,
      })
      setIsCompensacaoModalOpen(false)
      setCompensacaoForm({
        dataReferencia: new Date().toISOString().slice(0, 10),
        horas: '08',
        minutos: '00',
        observacao: '',
      })
      await loadEmployeeData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na gravação'
      toast({
        title: 'Erro ao registrar compensação',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingCompensacao(false)
    }
  }

  // Submeter Ajuste Manual do Gestor
  const handleSaveAjuste = async () => {
    if (!user || !selectedUserId) return
    const h = parseInt(ajusteForm.horas, 10) || 0
    const m = parseInt(ajusteForm.minutos, 10) || 0
    const totalMinutos = (h * 60 + m) * (ajusteForm.sinal === 'credito' ? 1 : -1)

    if (totalMinutos === 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe uma quantidade de horas maior que zero.',
        variant: 'destructive',
      })
      return
    }

    if (!ajusteForm.observacao.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Todo ajuste de banco de horas exige justificativa formal para auditoria CLT.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingAjuste(true)
    try {
      await registerTimeBankAjusteGestor({
        funcionarioId: selectedUserId,
        dataReferencia: ajusteForm.dataReferencia,
        minutos: totalMinutos,
        observacao: ajusteForm.observacao.trim(),
        gestorId: user.id,
      })

      toast({
        title: 'Ajuste Realizado',
        description: 'Movimentação manual adicionada ao histórico do colaborador.',
      })
      setIsAjusteModalOpen(false)
      setAjusteForm({
        dataReferencia: new Date().toISOString().slice(0, 10),
        sinal: 'credito',
        horas: '01',
        minutos: '00',
        observacao: '',
      })
      await loadEmployeeData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha no ajuste'
      toast({
        title: 'Erro ao salvar ajuste',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingAjuste(false)
    }
  }

  // Submeter Liquidação / Rescisão
  const handleSaveLiquidacao = async () => {
    if (!user || !selectedUserId) return
    const h = parseInt(liquidacaoForm.horas, 10) || 0
    const m = parseInt(liquidacaoForm.minutos, 10) || 0
    const totalMinutos = h * 60 + m

    if (totalMinutos <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe as horas a serem liquidadas no sistema.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingLiquidacao(true)
    try {
      await registerTimeBankLiquidacao({
        funcionarioId: selectedUserId,
        dataReferencia: liquidacaoForm.dataReferencia,
        minutos: totalMinutos,
        tipo: liquidacaoForm.tipo,
        observacao: liquidacaoForm.observacao.trim(),
        gestorId: user.id,
      })

      toast({
        title: 'Saldo Liquidado',
        description:
          liquidacaoForm.tipo === 'pagamento_rescisao'
            ? 'Registro de quitação de horas extras rescisórias salvo com sucesso.'
            : 'Registro de quitação de horas extras vencidas salvo com sucesso.',
      })
      setIsLiquidacaoModalOpen(false)
      await loadEmployeeData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao liquidar'
      toast({
        title: 'Erro ao liquidar saldo',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingLiquidacao(false)
    }
  }

  // Salvar apenas a Escala Semanal
  const handleSaveEscalaOnly = async () => {
    if (!employeeRecord) {
      toast({
        title: 'Colaborador não vinculado',
        description: 'Este usuário não possui ficha na tabela de funcionários (employees).',
        variant: 'destructive',
      })
      return
    }
    setIsSavingEscala(true)
    try {
      await updateEmployeeEscalaSemanal({
        employeeId: employeeRecord.id,
        escalaSemanal: editingEscala,
      })
      toast({
        title: 'Escala Semanal Salva',
        description: `Escala semanal de ${employeeRecord.nome} atualizada com sucesso.`,
      })
      setIsEscalaModalOpen(false)
      await loadEmployeeData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao salvar escala'
      toast({
        title: 'Erro ao salvar escala semanal',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSavingEscala(false)
    }
  }

  // Submeter Acordo de Banco de Horas
  const handleSaveAgreement = async () => {
    if (!employeeRecord) {
      toast({
        title: 'Colaborador não vinculado',
        description: 'Este usuário não possui ficha na tabela de funcionários (employees).',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingAgreement(true)
    try {
      await updateEmployeeBankAgreement({
        employeeId: employeeRecord.id,
        tipoAcordo: agreementForm.tipoAcordo,
        dataAssinatura: agreementForm.dataAssinatura,
        toleranciaMinutos: agreementForm.toleranciaMinutos,
        limiteMesesCompensacao: agreementForm.limiteMeses,
        escalaSemanal: agreementForm.escalaSemanal,
      })

      toast({
        title: 'Parâmetros Salvos',
        description:
          'Configuração do Acordo de Banco de Horas e Escala Semanal atualizada com sucesso.',
      })
      setIsAgreementModalOpen(false)
      await loadEmployeeData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na gravação'
      toast({
        title: 'Erro ao salvar acordo',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingAgreement(false)
    }
  }

  // Prepara modal de liquidação com o saldo positivo atual
  const handleOpenLiquidacao = (tipo: 'pagamento_rescisao' | 'pagamento_expirado') => {
    const minsToPay =
      tipo === 'pagamento_expirado'
        ? summary?.saldoPositivoVencidoMinutos || 0
        : Math.max(0, summary?.saldoAtualMinutos || 0)

    const absMins = Math.abs(minsToPay)
    const h = String(Math.floor(absMins / 60)).padStart(2, '0')
    const m = String(absMins % 60).padStart(2, '0')

    setLiquidacaoForm({
      tipo,
      dataReferencia: new Date().toISOString().slice(0, 10),
      horas: h,
      minutos: m,
      observacao:
        tipo === 'pagamento_rescisao'
          ? 'Quitação formal de saldo credor na rescisão do contrato de trabalho (Art. 59 § 3º da CLT).'
          : 'Quitação de horas extraordinárias apuradas após expiração do prazo legal de compensação.',
    })
    setIsLiquidacaoModalOpen(true)
  }

  const selectedEmployeeUser = employees.find((e) => e.id === selectedUserId)
  const isPositivo = (summary?.saldoAtualMinutos || 0) >= 0

  return (
    <div className="space-y-6">
      {/* SELETOR SUPERIOR E CONTROLES (SELETOR DE FUNCIONÁRIO PARA GESTORES) */}
      <Card className="border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
        <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
            <div className="w-full sm:w-72">
              <Label className="text-xs text-slate-500 mb-1 block">Colaborador / Extrato</Label>
              <Select
                value={selectedUserId}
                onValueChange={setSelectedUserId}
                disabled={!canManagePonto && selectedUserId === user?.id}
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id} className="text-xs">
                      {emp.name || emp.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* BADGE DE TIPO DE ACORDO ATIVO E ESCALA */}
            <div className="w-full sm:w-auto pt-4 sm:pt-0 flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className="text-[11px] font-semibold border-teal-500/40 text-teal-700 dark:text-teal-300 bg-teal-500/10 px-2.5 py-1"
              >
                {config.tipoAcordo === 'tacito' && 'Acordo Tácito (Compensação no Mês)'}
                {config.tipoAcordo === 'individual_escrito' &&
                  `Acordo Individual Escrito (Até ${config.limiteMesesCompensacao} meses)`}
                {config.tipoAcordo === 'acordo_coletivo' &&
                  `Acordo / CCT Coletiva (Até ${config.limiteMesesCompensacao} meses)`}
                {config.tipoAcordo === 'nenhum' && 'Sem Acordo de Banco (Horas Extras normais)'}
              </Badge>
              <Badge variant="secondary" className="text-[11px] font-mono font-medium px-2.5 py-1">
                Escala:{' '}
                {(() => {
                  const esc = employeeRecord?.escala_semanal
                  if (!esc) return '44h Uniforme (Padrão)'
                  const sum = calculateEscalaTotalHoras(esc)
                  return `${sum.horasSemanaisFormatada}h/sem (${sum.diasTrabalhados} dias)`
                })()}
              </Badge>
            </div>{' '}
          </div>

          {/* BOTÕES DE AÇÕES DO GESTOR */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadEmployeeData}
              disabled={isLoading}
              className="text-xs h-9 gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>

            {canManagePonto && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (employeeRecord) {
                      setEditingEscala(
                        employeeRecord.escala_semanal ||
                          buildDefaultEscalaFromLegacy(
                            employeeRecord.jornada_entrada_padrao || '08:00',
                            employeeRecord.jornada_saida_padrao || '17:48',
                            employeeRecord.jornada_intervalo_minutos || 60,
                          ),
                      )
                    }
                    setIsEscalaModalOpen(true)
                  }}
                  className="text-xs h-9 gap-1.5 border-teal-500/50 text-teal-800 dark:text-teal-200 bg-teal-500/10 hover:bg-teal-500/20 font-semibold"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
                  Escala Semanal
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAgreementModalOpen(true)}
                  className="text-xs h-9 gap-1.5 border-slate-300 dark:border-slate-700"
                >
                  <Briefcase className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                  Regras do Acordo
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsCompensacaoModalOpen(true)}
                  className="bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs h-9 gap-1.5"
                >
                  <MinusCircle className="w-4 h-4" />
                  Registrar Folga (Compensar)
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsAjusteModalOpen(true)}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" />
                  Ajuste Manual
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ALERTAS CRÍTICOS DE VENCIMENTO DO BANCO (CLT ART. 59 § 5º) */}
      {summary?.statusVencimento === 'vencido' && (
        <Card className="border-rose-400 bg-rose-500/10 shadow-xs">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-300">
                  Atenção: Saldo Credor Vencido (
                  {formatMinutesToHHMM(summary.saldoPositivoVencidoMinutos)})
                </h4>
                <p className="text-xs text-rose-700 dark:text-rose-400 mt-0.5">
                  O prazo legal de compensação deste saldo expirou sem folga correspondente.
                  Conforme o Art. 59 da CLT, a empresa deve pagar estas horas como extraordinárias
                  na folha.
                </p>
              </div>
            </div>
            {canManagePonto && (
              <Button
                type="button"
                size="sm"
                onClick={() => handleOpenLiquidacao('pagamento_expirado')}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 h-8 gap-1.5"
              >
                <DollarSign className="w-3.5 h-3.5" />
                Registrar Quitação de HE
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {summary?.statusVencimento === 'alerta_30_dias' && (
        <Card className="border-amber-400 bg-amber-500/10 shadow-xs">
          <CardContent className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Alerta de Prazo: Saldo a compensar vence em{' '}
                <strong>{summary.diasParaVencerMaisAntigo} dias</strong> (Limite:{' '}
                {summary.dataLimiteCompensacaoMaisAntiga
                  ? formatDate(summary.dataLimiteCompensacaoMaisAntiga)
                  : '—'}
                ). Programe as folgas para evitar passivo de horas extras.
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* CARDS RESUMO DO SALDO DO BANCO DE HORAS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* SALDO ATUAL CONSOLIDADO */}
        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200">
          <span className="text-[11px] font-medium text-slate-500 block">Saldo Atual em Banco</span>
          <span
            className={`text-2xl font-black font-mono mt-1 block ${
              isPositivo ? 'text-teal-600 dark:text-teal-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {isPositivo ? '+' : ''}
            {formatMinutesToHHMM(summary?.saldoAtualMinutos || 0)}
          </span>
          <span className="text-[10px] text-slate-400">
            {isPositivo ? 'Crédito a favor do funcionário' : 'Débito a favor da empresa'}
          </span>
        </Card>

        {/* TOTAL DE CRÉDITOS ACUMULADOS */}
        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200">
          <span className="text-[11px] font-medium text-slate-500 block">Créditos de Horas</span>
          <span className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1 block">
            +{formatMinutesToHHMM(summary?.totalCreditoMinutos || 0)}
          </span>
          <span className="text-[10px] text-slate-400">Horas extras acumuladas</span>
        </Card>

        {/* TOTAL DE DÉBITOS E FALTAS */}
        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200">
          <span className="text-[11px] font-medium text-slate-500 block">Débitos de Jornada</span>
          <span className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1 block">
            -{formatMinutesToHHMM(summary?.totalDebitoMinutos || 0)}
          </span>
          <span className="text-[10px] text-slate-400">Atrasos / Faltas não justificadas</span>
        </Card>

        {/* COMPENSAÇÕES E FOLGAS USUFRUÍDAS */}
        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200">
          <span className="text-[11px] font-medium text-slate-500 block">Folgas Usufruídas</span>
          <span className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1 block">
            {formatMinutesToHHMM(summary?.totalCompensadoMinutos || 0)}
          </span>
          <span className="text-[10px] text-slate-400">Horas já compensadas</span>
        </Card>
      </div>

      {/* AÇÕES DE RESCISÃO CONTRATUAL SE POSSUIR PERMISSÃO DE GESTÃO */}
      {canManagePonto && (
        <Card className="border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  Desligamento &amp; Rescisão Contratual (Art. 59 § 3º CLT)
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  Norma CLT
                </Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Na rescisão, o saldo positivo deve ser pago como horas extras rescisórias calculadas
                sobre o valor da remuneração atual.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenLiquidacao('pagamento_rescisao')}
              disabled={(summary?.saldoAtualMinutos || 0) <= 0}
              className="text-xs h-9 font-semibold border-amber-400 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 shrink-0 gap-1.5"
            >
              <DollarSign className="w-4 h-4 text-amber-600" />
              Liquidar Saldo Rescisório
            </Button>
          </CardContent>
        </Card>
      )}

      {/* TABELA DE MOVIMENTAÇÕES HISTÓRICAS DO BANCO DE HORAS */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
        <CardHeader className="p-4 pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-teal-600" />
                Extrato Histórico de Movimentações
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Trilha de auditoria das compensações, créditos, débitos e liquidações do
                colaborador.
              </CardDescription>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              Total: {movements.length} registro(s)
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {movements.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">
              <Info className="w-6 h-6 mx-auto mb-2 text-slate-300" />
              Nenhuma movimentação registrada no banco de horas para este colaborador.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-semibold text-[11px] uppercase tracking-wider border-y">
                    <th className="p-3">Data Ref.</th>
                    <th className="p-3">Tipo Movimento</th>
                    <th className="p-3 text-center">Horas</th>
                    <th className="p-3">Origem</th>
                    <th className="p-3">Data Limite Comp.</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Observação / Justificativa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {movements.map((mov) => {
                    const isCredit =
                      mov.tipo === 'credito' || (mov.tipo === 'ajuste_gestor' && mov.minutos > 0)
                    const isDebit =
                      mov.tipo === 'debito' || (mov.tipo === 'ajuste_gestor' && mov.minutos < 0)
                    const isComp = mov.tipo === 'compensacao_folga'
                    const isPaid =
                      mov.tipo === 'pagamento_rescisao' || mov.tipo === 'pagamento_expirado'

                    const todayStr = new Date().toISOString().slice(0, 10)
                    const isExpired =
                      mov.data_limite_compensacao &&
                      mov.data_limite_compensacao < todayStr &&
                      mov.status_liquidacao === 'pendente'

                    return (
                      <tr key={mov.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatDate(mov.data_referencia)}
                        </td>
                        <td className="p-3">
                          {mov.tipo === 'credito' && (
                            <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                              Crédito de Horas
                            </Badge>
                          )}
                          {mov.tipo === 'debito' && (
                            <Badge className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30 text-[10px]">
                              Débito de Horas
                            </Badge>
                          )}
                          {mov.tipo === 'compensacao_folga' && (
                            <Badge className="bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 text-[10px]">
                              Compensação (Folga)
                            </Badge>
                          )}
                          {mov.tipo === 'ajuste_gestor' && (
                            <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px]">
                              Ajuste Gestor
                            </Badge>
                          )}
                          {mov.tipo === 'pagamento_rescisao' && (
                            <Badge className="bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30 text-[10px]">
                              Quitação Rescisão
                            </Badge>
                          )}
                          {mov.tipo === 'pagamento_expirado' && (
                            <Badge className="bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30 text-[10px]">
                              Quitação Horas Extras
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 text-center font-mono font-bold whitespace-nowrap">
                          <span
                            className={
                              isCredit
                                ? 'text-emerald-600'
                                : isDebit
                                  ? 'text-rose-600'
                                  : 'text-slate-700 dark:text-slate-300'
                            }
                          >
                            {isCredit ? '+' : ''}
                            {isDebit ? '-' : ''}
                            {formatMinutesToHHMM(Math.abs(mov.minutos))}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500 text-[11px] whitespace-nowrap">
                          {mov.origem_lancamento === 'apuracao_automatica'
                            ? 'Espelho de Ponto'
                            : mov.origem_lancamento === 'rescisao'
                              ? 'Rescisão Contratual'
                              : 'Manual Gestão'}
                        </td>
                        <td className="p-3 font-mono text-[11px] whitespace-nowrap">
                          {mov.data_limite_compensacao ? (
                            <span
                              className={isExpired ? 'text-rose-600 font-bold' : 'text-slate-600'}
                            >
                              {formatDate(mov.data_limite_compensacao)}
                              {isExpired && ' (Vencido)'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          {isExpired ? (
                            <span className="text-[10px] font-bold text-rose-600">A Pagar</span>
                          ) : mov.status_liquidacao === 'pago' ? (
                            <span className="text-[10px] font-semibold text-emerald-600">Pago</span>
                          ) : mov.status_liquidacao === 'compensado' ? (
                            <span className="text-[10px] font-semibold text-indigo-600">
                              Compensado
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">Pendente</span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-300 text-[11px]">
                          {mov.observacao || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL 1: REGISTRAR COMPENSAÇÃO (FOLGA) */}
      <Dialog open={isCompensacaoModalOpen} onOpenChange={setIsCompensacaoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <MinusCircle className="w-5 h-5 text-teal-600" />
              Registrar Compensação de Banco de Horas
            </DialogTitle>
            <DialogDescription className="text-xs">
              Concessão de folga ou saída antecipada abatendo do saldo positivo do colaborador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs text-slate-600">Colaborador</Label>
              <Input
                disabled
                value={selectedEmployeeUser?.name || selectedEmployeeUser?.email || ''}
                className="text-xs h-9 bg-slate-100 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Data da Folga / Compensação</Label>
                <Input
                  type="date"
                  value={compensacaoForm.dataReferencia}
                  onChange={(e) =>
                    setCompensacaoForm((prev) => ({ ...prev, dataReferencia: e.target.value }))
                  }
                  className="text-xs h-9"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-600">Horas a Compensar (HH:mm)</Label>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    min="0"
                    max="24"
                    value={compensacaoForm.horas}
                    onChange={(e) =>
                      setCompensacaoForm((prev) => ({ ...prev, horas: e.target.value }))
                    }
                    className="text-xs h-9 w-16 text-center font-mono"
                  />
                  <span>:</span>
                  <Input
                    type="number"
                    min="0"
                    max="59"
                    step="5"
                    value={compensacaoForm.minutos}
                    onChange={(e) =>
                      setCompensacaoForm((prev) => ({ ...prev, minutos: e.target.value }))
                    }
                    className="text-xs h-9 w-16 text-center font-mono"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">
                Observação / Justificativa da Folga <span className="text-rose-500">*</span>
              </Label>
              <Textarea
                rows={3}
                placeholder="Ex: Folga concedida em virtude de compensação das horas extras acumuladas na OS 238."
                value={compensacaoForm.observacao}
                onChange={(e) =>
                  setCompensacaoForm((prev) => ({ ...prev, observacao: e.target.value }))
                }
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCompensacaoModalOpen(false)}
              disabled={isSubmittingCompensacao}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveCompensacao}
              disabled={isSubmittingCompensacao}
              className="text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold"
            >
              {isSubmittingCompensacao ? 'Gravando...' : 'Gravar Compensação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: AJUSTE MANUAL DO GESTOR */}
      <Dialog open={isAjusteModalOpen} onOpenChange={setIsAjusteModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-amber-500" />
              Lançar Ajuste Manual de Banco de Horas
            </DialogTitle>
            <DialogDescription className="text-xs">
              Permite creditar ou debitar saldo com justificativa formal para auditoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs text-slate-600">Colaborador</Label>
              <Input
                disabled
                value={selectedEmployeeUser?.name || selectedEmployeeUser?.email || ''}
                className="text-xs h-9 bg-slate-100 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Tipo de Movimento</Label>
                <Select
                  value={ajusteForm.sinal}
                  onValueChange={(val: 'credito' | 'debito') =>
                    setAjusteForm((prev) => ({ ...prev, sinal: val }))
                  }
                >
                  <SelectTrigger className="text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="credito">Crédito (+ Horas)</SelectItem>
                    <SelectItem value="debito">Débito (- Horas)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-slate-600">Data de Referência</Label>
                <Input
                  type="date"
                  value={ajusteForm.dataReferencia}
                  onChange={(e) =>
                    setAjusteForm((prev) => ({ ...prev, dataReferencia: e.target.value }))
                  }
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">Quantidade (HH:mm)</Label>
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min="0"
                  max="24"
                  value={ajusteForm.horas}
                  onChange={(e) => setAjusteForm((prev) => ({ ...prev, horas: e.target.value }))}
                  className="text-xs h-9 w-16 text-center font-mono"
                />
                <span>:</span>
                <Input
                  type="number"
                  min="0"
                  max="59"
                  step="5"
                  value={ajusteForm.minutos}
                  onChange={(e) => setAjusteForm((prev) => ({ ...prev, minutos: e.target.value }))}
                  className="text-xs h-9 w-16 text-center font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">
                Justificativa Obrigatória <span className="text-rose-500">*</span>
              </Label>
              <Textarea
                rows={3}
                placeholder="Justificativa formal do acréscimo ou dedução manual de horas..."
                value={ajusteForm.observacao}
                onChange={(e) => setAjusteForm((prev) => ({ ...prev, observacao: e.target.value }))}
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAjusteModalOpen(false)}
              disabled={isSubmittingAjuste}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveAjuste}
              disabled={isSubmittingAjuste}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSubmittingAjuste ? 'Salvando...' : 'Gravar Ajuste'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: LIQUIDAÇÃO / RESCISÃO / PAGAMENTO */}
      <Dialog open={isLiquidacaoModalOpen} onOpenChange={setIsLiquidacaoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-purple-600" />
              Liquidação de Saldo do Banco de Horas
            </DialogTitle>
            <DialogDescription className="text-xs">
              Registro no sistema de pagamento em folha / rescisão contratual. O sistema apenas
              marca a baixa do saldo.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs text-slate-600">Finalidade</Label>
              <Select
                value={liquidacaoForm.tipo}
                onValueChange={(val: 'pagamento_rescisao' | 'pagamento_expirado') =>
                  setLiquidacaoForm((prev) => ({ ...prev, tipo: val }))
                }
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pagamento_rescisao">
                    Rescisão Contratual (Art. 59 § 3º CLT)
                  </SelectItem>
                  <SelectItem value="pagamento_expirado">
                    Pagamento de Saldo Vencido como Horas Extras
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Data de Liquidação</Label>
                <Input
                  type="date"
                  value={liquidacaoForm.dataReferencia}
                  onChange={(e) =>
                    setLiquidacaoForm((prev) => ({ ...prev, dataReferencia: e.target.value }))
                  }
                  className="text-xs h-9"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-600">Horas Baixadas (HH:mm)</Label>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    min="0"
                    value={liquidacaoForm.horas}
                    onChange={(e) =>
                      setLiquidacaoForm((prev) => ({ ...prev, horas: e.target.value }))
                    }
                    className="text-xs h-9 w-16 text-center font-mono"
                  />
                  <span>:</span>
                  <Input
                    type="number"
                    min="0"
                    max="59"
                    value={liquidacaoForm.minutos}
                    onChange={(e) =>
                      setLiquidacaoForm((prev) => ({ ...prev, minutos: e.target.value }))
                    }
                    className="text-xs h-9 w-16 text-center font-mono"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">Observações da Quitação</Label>
              <Textarea
                rows={3}
                value={liquidacaoForm.observacao}
                onChange={(e) =>
                  setLiquidacaoForm((prev) => ({ ...prev, observacao: e.target.value }))
                }
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsLiquidacaoModalOpen(false)}
              disabled={isSubmittingLiquidacao}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveLiquidacao}
              disabled={isSubmittingLiquidacao}
              className="text-xs bg-purple-600 hover:bg-purple-700 text-white font-bold"
            >
              {isSubmittingLiquidacao ? 'Baixando...' : 'Confirmar Liquidação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: ESCALA SEMANAL POR FUNCIONÁRIO */}
      <Dialog open={isEscalaModalOpen} onOpenChange={setIsEscalaModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-teal-600" />
              Escala Semanal de Trabalho — {employeeRecord?.nome || selectedEmployeeUser?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure a jornada de segunda a domingo. As horas previstas em cada dia da semana
              serão usadas para o espelho mensal MTE 671 e apuração do banco de horas.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <EscalaSemanalEditor
              value={editingEscala}
              onChange={setEditingEscala}
              showCardWrapper={false}
            />
          </div>

          <DialogFooter className="gap-2 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEscalaModalOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveEscalaOnly}
              disabled={isSavingEscala}
              className="bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs"
            >
              {isSavingEscala ? 'Salvando...' : 'Salvar Escala Semanal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: CONFIGURAÇÃO DE ACORDO DE BANCO DE HORAS */}
      <Dialog open={isAgreementModalOpen} onOpenChange={setIsAgreementModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-teal-600" />
              Parâmetros do Acordo de Banco de Horas &amp; Escala
            </DialogTitle>
            <DialogDescription className="text-xs">
              Conforme a CLT Art. 59 § 5º e § 6º e Portaria MTE 671/2021. Configuração por
              colaborador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div>
              <Label className="text-xs text-slate-600">Tipo de Acordo</Label>
              <Select
                value={agreementForm.tipoAcordo}
                onValueChange={(val: TipoAcordoBancoHoras) => {
                  let defaultMeses = 6
                  if (val === 'tacito') defaultMeses = 1
                  if (val === 'acordo_coletivo') defaultMeses = 12
                  setAgreementForm((prev) => ({
                    ...prev,
                    tipoAcordo: val,
                    limiteMeses: defaultMeses,
                  }))
                }}
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tacito">Tácito (Compensação no mesmo mês - 1 mês)</SelectItem>
                  <SelectItem value="individual_escrito">
                    Individual Escrito (Compensação em até 6 meses)
                  </SelectItem>
                  <SelectItem value="acordo_coletivo">
                    Acordo / Convenção Coletiva (Até 12 meses)
                  </SelectItem>
                  <SelectItem value="nenhum">Sem Banco de Horas (Horas extras normais)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Data de Assinatura do Acordo</Label>
                <Input
                  type="date"
                  value={agreementForm.dataAssinatura}
                  onChange={(e) =>
                    setAgreementForm((prev) => ({ ...prev, dataAssinatura: e.target.value }))
                  }
                  className="text-xs h-9"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-600">Prazo Compensação (Meses)</Label>
                <Input
                  type="number"
                  min="1"
                  max="12"
                  value={agreementForm.limiteMeses}
                  onChange={(e) =>
                    setAgreementForm((prev) => ({
                      ...prev,
                      limiteMeses: parseInt(e.target.value, 10) || 6,
                    }))
                  }
                  className="text-xs h-9 font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">
                Minutos de Tolerância Legal Diária (CLT Art. 58 § 1º)
              </Label>
              <Input
                type="number"
                min="0"
                max="15"
                value={agreementForm.toleranciaMinutos}
                onChange={(e) =>
                  setAgreementForm((prev) => ({
                    ...prev,
                    toleranciaMinutos: parseInt(e.target.value, 10) || 0,
                  }))
                }
                className="text-xs h-9 font-mono"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Padrão CLT: variações de até 10 min diários não geram crédito nem desconto.
              </span>
            </div>

            {/* SEÇÃO DA ESCALA SEMANAL NO MODAL DE ACORDO */}
            <div className="pt-2 border-t border-slate-200">
              <EscalaSemanalEditor
                value={agreementForm.escalaSemanal}
                onChange={(newEscala) =>
                  setAgreementForm((prev) => ({ ...prev, escalaSemanal: newEscala }))
                }
                showCardWrapper={false}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAgreementModalOpen(false)}
              disabled={isSubmittingAgreement}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveAgreement}
              disabled={isSubmittingAgreement}
              className="text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold"
            >
              {isSubmittingAgreement ? 'Salvando...' : 'Salvar Configuração'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
