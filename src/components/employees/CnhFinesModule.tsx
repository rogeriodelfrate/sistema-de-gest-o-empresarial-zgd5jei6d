import React, { useState, useEffect, useMemo } from 'react'
import {
  ShieldAlert,
  Car,
  AlertTriangle,
  FileCheck2,
  Plus,
  Search,
  Filter,
  DollarSign,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  UserCheck,
  BellRing,
  ExternalLink,
  ChevronRight,
  Trash2,
  Edit2,
  RefreshCw,
  Info,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { CnhFineModel, CnhMonthlyReminderModel, EmployeeModel, VehicleModel } from '@/types/erp'
import {
  calculateCnhPointsSummary,
  listCnhFines,
  deleteCnhFine,
  getLatestCnhReminder,
  triggerCnhMonthlyCheck,
  markCnhReminderAsViewed,
} from '@/services/cnhFinesService'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { EmployeeFineCienciaDialog } from './EmployeeFineCienciaDialog'
import { FineFormDialog } from './FineFormDialog'
import { FinePaymentDialog } from './FinePaymentDialog'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'

interface CnhFinesModuleProps {
  canManage: boolean // Admin, Gestor ou Gerenciar DP/RH
  currentUserId?: string
  currentEmployee?: EmployeeModel | null
  employees: EmployeeModel[]
  vehicles: VehicleModel[]
  onDataChanged?: () => void
}

export function CnhFinesModule({
  canManage,
  currentUserId,
  currentEmployee,
  employees,
  vehicles,
  onDataChanged,
}: CnhFinesModuleProps) {
  const [fines, setFines] = useState<CnhFineModel[]>([])
  const [loading, setLoading] = useState(true)
  const [reminder, setReminder] = useState<CnhMonthlyReminderModel | null>(null)

  // Filtros
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('todos')
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>('todos')

  // Modais
  const [formOpen, setFormOpen] = useState(false)
  const [fineToEdit, setFineToEdit] = useState<CnhFineModel | null>(null)

  const [cienciaOpen, setCienciaOpen] = useState(false)
  const [fineForCiencia, setFineForCiencia] = useState<CnhFineModel | null>(null)

  const [paymentOpen, setPaymentOpen] = useState(false)
  const [fineForPayment, setFineForPayment] = useState<CnhFineModel | null>(null)

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [fineToDelete, setFineToDelete] = useState<CnhFineModel | null>(null)

  const [verificandoLembrete, setVerificandoLembrete] = useState(false)

  // Carregar dados de multas
  const loadFines = async () => {
    setLoading(true)
    try {
      const data = await listCnhFines()
      setFines(data)

      // Carregar lembrete mensal ativo
      const rem = await getLatestCnhReminder()
      setReminder(rem)
    } catch (err) {
      console.error('Erro ao carregar multas:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadFines()
  }, [])

  // Disparar conferência mensal manual sob demanda (caso gestor clique ou queira sincronizar)
  const handleTriggerMonthlyCheck = async () => {
    setVerificandoLembrete(true)
    try {
      const updatedRem = await triggerCnhMonthlyCheck(employees, fines)
      setReminder(updatedRem)
      toast({
        title: 'Lembrete Mensal Atualizado',
        description: `Sumário de conferência do Detran gerado para ${updatedRem.mes_referencia}.`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao Verificar',
        description: err?.message || 'Falha ao processar apuração mensal.',
        variant: 'destructive',
      })
    } finally {
      setVerificandoLembrete(false)
    }
  }

  const handleDismissReminder = async () => {
    if (!reminder) return
    try {
      await markCnhReminderAsViewed(reminder.id, currentEmployee?.nome || 'Gestor')
      setReminder({ ...reminder, visualizado: true })
      toast({
        title: 'Lembrete Marcado como Lido',
        description: 'Você pode reabrir a conferência sempre que desejar.',
      })
    } catch (e) {
      console.warn(e)
    }
  }

  // Filtragem de multas visíveis:
  // Se funcionário comum (sem canManage), ele só pode ver as DELE
  const visibleFines = useMemo(() => {
    let list = fines

    if (!canManage) {
      if (currentEmployee) {
        list = list.filter((f) => f.funcionario === currentEmployee.id)
      } else {
        list = []
      }
    } else {
      if (selectedEmployeeFilter !== 'todos') {
        list = list.filter((f) => f.funcionario === selectedEmployeeFilter)
      }
    }

    if (statusFilter !== 'todos') {
      list = list.filter((f) => f.status === statusFilter)
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase()
      list = list.filter((f) => {
        const auto = f.numero_auto?.toLowerCase() || ''
        const descr = f.descricao_infracao?.toLowerCase() || ''
        const placa = f.veiculo_placa?.toLowerCase() || ''
        const funcNome = f.expand?.funcionario?.nome?.toLowerCase() || ''
        const condutor = f.condutor_indicado_nome?.toLowerCase() || ''
        const orgao = f.orgao_autuador?.toLowerCase() || ''
        return (
          auto.includes(term) ||
          descr.includes(term) ||
          placa.includes(term) ||
          funcNome.includes(term) ||
          condutor.includes(term) ||
          orgao.includes(term)
        )
      })
    }

    return list
  }, [fines, canManage, currentEmployee, selectedEmployeeFilter, statusFilter, searchTerm])

  // Cálculo de pontuação na janela de 12 meses para o colaborador atual ou selecionado
  const activeEmployeeForSummary = useMemo(() => {
    if (!canManage) return currentEmployee
    if (selectedEmployeeFilter !== 'todos') {
      return employees.find((e) => e.id === selectedEmployeeFilter) || null
    }
    return null
  }, [canManage, currentEmployee, selectedEmployeeFilter, employees])

  const employeePointsSummary = useMemo(() => {
    if (!activeEmployeeForSummary) return null
    const empFines = fines.filter((f) => f.funcionario === activeEmployeeForSummary.id)
    return calculateCnhPointsSummary(empFines)
  }, [fines, activeEmployeeForSummary])

  // Estatísticas gerais para gestão
  const generalStats = useMemo(() => {
    const total = fines.length
    const pendentesCiencia = fines.filter(
      (f) => !f.ciencia_registrada && f.status !== 'cancelada',
    ).length
    const aguardandoIndicacao = fines.filter(
      (f) => f.status === 'aguardando_indicacao' || f.status === 'notificada',
    ).length
    const multasPagas = fines.filter((f) => f.status === 'paga').length
    const multasDobro = fines.filter((f) => f.multa_dobrada).length

    // Multas próximas de vencer prazo de indicação (próximos 7 dias)
    const nowMs = new Date().getTime()
    const prazoVencendo = fines.filter((f) => {
      if (!f.prazo_indicacao_condutor || f.status === 'paga' || f.status === 'cancelada')
        return false
      const prazoMs = new Date(f.prazo_indicacao_condutor.slice(0, 10)).getTime()
      const diffDias = Math.ceil((prazoMs - nowMs) / (1000 * 60 * 60 * 24))
      return diffDias >= 0 && diffDias <= 7
    }).length

    return {
      total,
      pendentesCiencia,
      aguardandoIndicacao,
      multasPagas,
      multasDobro,
      prazoVencendo,
    }
  }, [fines])

  // Exclusão de multa
  const handleConfirmDelete = async () => {
    if (!fineToDelete) return
    try {
      await deleteCnhFine(fineToDelete.id)
      toast({
        title: 'Multa Excluída',
        description: `O registro do auto ${fineToDelete.numero_auto} foi removido com sucesso.`,
      })
      setFineToDelete(null)
      setDeleteConfirmOpen(false)
      loadFines()
      onDataChanged?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao Excluir',
        description: err?.message || 'Falha ao remover multa.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. LEMBRETE MENSAL DO DETRAN (Requisito 1: Alerta no dia 1º ou configurável) */}
      {canManage && reminder && !reminder.visualizado && (
        <div className="bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-orange-500/15 border-2 border-amber-400/60 p-4 sm:p-5 rounded-2xl shadow-sm text-slate-900 space-y-3 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="p-2.5 rounded-xl bg-amber-500 text-white shadow-xs shrink-0 mt-0.5">
                <BellRing className="h-5 w-5 animate-bounce" />
              </span>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black text-amber-950">
                    Lembrete Mensal: Conferência de Pontuação CNH no Detran (
                    {reminder.mes_referencia})
                  </h3>
                  <Badge className="bg-amber-600 text-white text-[10px] font-bold">
                    Rotina Mensal (Dia 1º)
                  </Badge>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed max-w-3xl">
                  {reminder.mensagem}
                </p>
                <div className="pt-1 flex items-center gap-3 text-[11px] text-amber-800 font-medium">
                  <span>
                    Colaboradores com CNH:{' '}
                    <strong>{reminder.total_colaboradores_habilitados || 0}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Pontos acumulados na empresa:{' '}
                    <strong>{reminder.total_pontos_acumulados_geral || 0} pts</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <Button
                variant="outline"
                size="sm"
                onClick={handleDismissReminder}
                className="text-xs border-amber-400 bg-white/80 hover:bg-white text-amber-900"
              >
                Marcar como Lido
              </Button>
            </div>
          </div>

          {/* Destaque explicativo sobre a ausência de API pública do Detran */}
          <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Nota Regulamentar:</strong> Os portais estaduais do Detran e a Carteira
              Digital de Trânsito exigem autenticação pessoal de nível Prata/Ouro via gov.br e não
              possuem API pública nem permitem raspagem de dados. Esta conferência é manual e deve
              ser confrontada com os extratos das CNHs dos condutores todo início de mês.
            </span>
          </div>
        </div>
      )}

      {/* 2. CARD DE PONTUAÇÃO DO CONDUTOR (JANELA DE 12 MESES & LIMITES CTB) */}
      {employeePointsSummary && activeEmployeeForSummary && (
        <Card
          className={`border-2 shadow-sm ${
            employeePointsSummary.statusNivel === 'critico'
              ? 'border-rose-400 bg-rose-50/40'
              : employeePointsSummary.statusNivel === 'atencao'
                ? 'border-amber-400 bg-amber-50/40'
                : 'border-slate-200 bg-white'
          }`}
        >
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className={`p-2 rounded-xl text-white ${
                    employeePointsSummary.statusNivel === 'critico'
                      ? 'bg-rose-600'
                      : employeePointsSummary.statusNivel === 'atencao'
                        ? 'bg-amber-600'
                        : 'bg-blue-900'
                  }`}
                >
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle className="text-sm sm:text-base font-black text-slate-900">
                    Extrato de Pontuação CNH — {activeEmployeeForSummary.nome}
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Janela móvel de 12 meses (Art. 261 do Código de Trânsito Brasileiro - CTB)
                  </CardDescription>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge
                  className={
                    employeePointsSummary.statusNivel === 'critico'
                      ? 'bg-rose-600 text-white font-black'
                      : employeePointsSummary.statusNivel === 'atencao'
                        ? 'bg-amber-600 text-white font-black'
                        : 'bg-emerald-600 text-white font-bold'
                  }
                >
                  {employeePointsSummary.pontosUltimos12Meses} /{' '}
                  {employeePointsSummary.limitePontos} PONTOS
                </Badge>
                {activeEmployeeForSummary.cnh_numero && (
                  <Badge variant="outline" className="font-mono text-[11px] bg-slate-50">
                    CNH: {activeEmployeeForSummary.cnh_numero} (
                    {activeEmployeeForSummary.cnh_categoria || 'Cat. -'})
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {/* Barra de Progresso do Limite da CNH */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-slate-700">
                  Acúmulo de Pontos nos Últimos 12 Meses:{' '}
                  {employeePointsSummary.pontosUltimos12Meses} pts
                </span>
                <span
                  className={
                    employeePointsSummary.statusNivel === 'critico'
                      ? 'text-rose-700 font-black'
                      : employeePointsSummary.statusNivel === 'atencao'
                        ? 'text-amber-700 font-bold'
                        : 'text-slate-600'
                  }
                >
                  {employeePointsSummary.percentualLimite}% do limite legal (
                  {employeePointsSummary.limitePontos} pts)
                </span>
              </div>
              <Progress
                value={employeePointsSummary.percentualLimite}
                className={`h-3 rounded-full ${
                  employeePointsSummary.statusNivel === 'critico'
                    ? '[&>div]:bg-rose-600 bg-rose-100'
                    : employeePointsSummary.statusNivel === 'atencao'
                      ? '[&>div]:bg-amber-500 bg-amber-100'
                      : '[&>div]:bg-emerald-600 bg-emerald-100'
                }`}
              />
            </div>

            {/* Alerta de 70% ou Limite Atingido (Requisito da tarefa) */}
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                employeePointsSummary.statusNivel === 'critico'
                  ? 'bg-rose-100/90 border-rose-300 text-rose-950'
                  : employeePointsSummary.statusNivel === 'atencao'
                    ? 'bg-amber-100/90 border-amber-300 text-amber-950 animate-pulse'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {employeePointsSummary.statusNivel === 'critico' ? (
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
              ) : employeePointsSummary.statusNivel === 'atencao' ? (
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <strong className="block">{employeePointsSummary.mensagemStatus}</strong>
                <p className="text-[11px] opacity-90">
                  {employeePointsSummary.gravissimasCount === 0 &&
                    'Condutor sem infrações gravíssimas: Limite máximo de 40 pontos.'}
                  {employeePointsSummary.gravissimasCount === 1 &&
                    'Condutor com 1 infração gravíssima: Limite reduzido para 30 pontos.'}
                  {employeePointsSummary.gravissimasCount >= 2 &&
                    'Condutor com 2 ou mais infrações gravíssimas: Limite reduzido para 20 pontos (regra estrita do CTB).'}
                </p>
              </div>
            </div>

            {/* Detalhamento por gravidade */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center text-xs">
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Leves (3 pts)
                </span>
                <span className="font-bold text-slate-800">
                  {employeePointsSummary.levesCount} multas
                </span>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Médias (4 pts)
                </span>
                <span className="font-bold text-slate-800">
                  {employeePointsSummary.mediasCount} multas
                </span>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Graves (5 pts)
                </span>
                <span className="font-bold text-slate-800">
                  {employeePointsSummary.gravesCount} multas
                </span>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">
                  Gravíssimas (7 pts)
                </span>
                <span className="font-bold text-rose-700">
                  {employeePointsSummary.gravissimasCount} multas
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. BARRA DE AÇÕES E FILTROS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar auto, placa, condutor ou órgão..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-9 text-xs"
            />
          </div>

          {/* Filtro por Colaborador (apenas gestão) */}
          {canManage && (
            <Select value={selectedEmployeeFilter} onValueChange={setSelectedEmployeeFilter}>
              <SelectTrigger className="h-9 text-xs w-[200px]">
                <SelectValue placeholder="Colaborador" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Colaboradores</SelectItem>
                {employees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Filtro por Status da Multa */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 text-xs w-[180px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os Status</SelectItem>
              <SelectItem value="notificada">Notificada</SelectItem>
              <SelectItem value="aguardando_indicacao">Aguardando Indicação</SelectItem>
              <SelectItem value="indicado">Condutor Indicado</SelectItem>
              <SelectItem value="sem_indicacao_dobrada">Sem Indicação (Dobrada)</SelectItem>
              <SelectItem value="em_defesa">Em Julgamento/Defesa</SelectItem>
              <SelectItem value="paga">Paga</SelectItem>
              <SelectItem value="cancelada">Cancelada</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManage && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleTriggerMonthlyCheck}
                disabled={verificandoLembrete}
                className="h-9 text-xs border-slate-300 text-slate-700"
                title="Executar verificação manual de CNH no início do mês"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 mr-1.5 ${verificandoLembrete ? 'animate-spin' : ''}`}
                />
                Conferência Mensal
              </Button>

              <Button
                size="sm"
                onClick={() => {
                  setFineToEdit(null)
                  setFormOpen(true)
                }}
                className="h-9 text-xs bg-slate-900 hover:bg-slate-950 text-white font-bold shadow-xs"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Cadastrar Multa
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 4. LISTA DE MULTAS REGISTRADAS */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50 border-b border-slate-200 py-3 px-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-blue-900" />
                Histórico de Multas e Notificações ({visibleFines.length})
              </CardTitle>
              <CardDescription className="text-[11px] text-slate-500">
                {canManage
                  ? 'Controle unificado de autuações, ciência do colaborador, indicação de condutor e baixa financeira.'
                  : 'Suas autuações registradas. Dê a sua ciência, indique o condutor real ou confirme a responsabilidade.'}
              </CardDescription>
            </div>

            {canManage && (
              <div className="flex items-center gap-2 text-[11px]">
                <Badge variant="outline" className="bg-white border-amber-300 text-amber-900">
                  {generalStats.pendentesCiencia} sem ciência
                </Badge>
                {generalStats.prazoVencendo > 0 && (
                  <Badge
                    variant="outline"
                    className="bg-rose-50 border-rose-300 text-rose-800 animate-pulse"
                  >
                    {generalStats.prazoVencendo} vencendo em 7 dias!
                  </Badge>
                )}
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Auto / Data</th>
                  <th className="px-4 py-3">Colaborador / Veículo</th>
                  <th className="px-4 py-3">Infração &amp; Gravidade</th>
                  <th className="px-4 py-3">Valor / Decisão</th>
                  <th className="px-4 py-3">Ciência &amp; Desconto</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleFines.map((fine) => {
                  const emp = fine.expand?.funcionario
                  const valorExibido = fine.valor_final || fine.valor_original || 0
                  const isMinhaMulta = currentEmployee && fine.funcionario === currentEmployee.id

                  return (
                    <tr key={fine.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Auto / Data */}
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900 text-xs">
                          {fine.numero_auto}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {formatDate(fine.data_infracao)}{' '}
                          {fine.hora_infracao ? `às ${fine.hora_infracao}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">
                          {fine.orgao_autuador}
                        </div>
                      </td>

                      {/* Colaborador / Veículo */}
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {emp?.nome || 'Não vinculado'}
                        </div>
                        <div className="text-[11px] text-slate-600 flex items-center gap-1.5 mt-0.5">
                          <Car className="h-3 w-3 text-slate-400" />
                          <span className="font-mono font-bold">
                            {fine.veiculo_placa || 'Sem placa'}
                          </span>
                          {fine.veiculo_modelo && (
                            <span className="text-slate-500">({fine.veiculo_modelo})</span>
                          )}
                        </div>
                        {fine.veiculo_empresa && (
                          <Badge
                            variant="outline"
                            className="text-[9px] mt-1 bg-blue-50 text-blue-700 border-blue-200"
                          >
                            Veículo da Empresa (PJ)
                          </Badge>
                        )}
                      </td>

                      {/* Infração & Gravidade */}
                      <td className="px-4 py-3 max-w-[280px]">
                        <div className="flex items-center gap-1.5 mb-1">
                          <Badge
                            className={
                              fine.gravidade === 'Gravíssima'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : fine.gravidade === 'Grave'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-blue-100 text-blue-800 border-blue-300'
                            }
                          >
                            {fine.gravidade} ({fine.pontos} pts)
                          </Badge>
                          {fine.codigo_infracao && (
                            <span className="text-[10px] font-mono text-slate-500">
                              CTB: {fine.codigo_infracao}
                            </span>
                          )}
                        </div>
                        <p
                          className="text-[11px] text-slate-700 line-clamp-2"
                          title={fine.descricao_infracao}
                        >
                          {fine.descricao_infracao}
                        </p>
                        {fine.prazo_indicacao_condutor && (
                          <div className="text-[10px] text-amber-700 font-medium mt-0.5 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Prazo indicação: {formatDate(fine.prazo_indicacao_condutor)}
                          </div>
                        )}
                      </td>

                      {/* Valor / Decisão do Funcionário */}
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900 text-sm">
                          {formatCurrency(valorExibido)}
                        </div>
                        {fine.multa_dobrada && (
                          <Badge className="bg-rose-600 text-white text-[9px] font-black mt-0.5">
                            Multa em Dobro (NIC PJ)
                          </Badge>
                        )}
                        {fine.decisao_tipo === 'indicar_condutor' && (
                          <div className="text-[10px] text-blue-800 mt-0.5">
                            Indicado: <strong>{fine.condutor_indicado_nome || 'Condutor'}</strong>
                            {fine.condutor_indicado_cnh && (
                              <div className="font-mono text-slate-500">
                                CNH: {fine.condutor_indicado_cnh}
                              </div>
                            )}
                          </div>
                        )}
                        {fine.decisao_tipo === 'assumir_sem_indicacao' && !fine.multa_dobrada && (
                          <span className="text-[10px] text-slate-500 block">Condutor assumiu</span>
                        )}
                      </td>

                      {/* Ciência & Concordância de Desconto */}
                      <td className="px-4 py-3">
                        {fine.ciencia_registrada ? (
                          <div className="space-y-0.5">
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold flex items-center gap-1 w-fit">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              Ciência Registrada
                            </Badge>
                            <div className="text-[10px] text-slate-500">
                              {fine.ciencia_usuario_nome || 'Colaborador'}
                              {fine.ciencia_data && (
                                <span className="block font-mono">
                                  {formatDate(fine.ciencia_data)} {fine.ciencia_horario || ''}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-300 text-[10px]"
                            >
                              Pendente de Ciência
                            </Badge>
                            {(isMinhaMulta || canManage) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setFineForCiencia(fine)
                                  setCienciaOpen(true)
                                }}
                                className="h-6 px-2 text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300"
                              >
                                Dar Ciência / Indicar
                              </Button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant="outline"
                          className={
                            fine.status === 'paga'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold'
                              : fine.status === 'cancelada'
                                ? 'bg-slate-100 text-slate-600 border-slate-300'
                                : fine.status === 'em_defesa'
                                  ? 'bg-blue-50 text-blue-800 border-blue-300'
                                  : fine.status === 'sem_indicacao_dobrada'
                                    ? 'bg-rose-50 text-rose-800 border-rose-300 font-bold'
                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                          }
                        >
                          {fine.status === 'notificada'
                            ? 'Notificada'
                            : fine.status === 'aguardando_indicacao'
                              ? 'Aguard. Indicação'
                              : fine.status === 'indicado'
                                ? 'Condutor Indicado'
                                : fine.status === 'sem_indicacao_dobrada'
                                  ? 'Sem Indicação (Dobrada)'
                                  : fine.status === 'em_defesa'
                                    ? 'Em Defesa'
                                    : fine.status === 'paga'
                                      ? 'Paga / Baixada'
                                      : 'Cancelada'}
                        </Badge>
                        {fine.data_pagamento && (
                          <div className="text-[10px] text-emerald-700 font-mono mt-0.5">
                            Pago em {formatDate(fine.data_pagamento)}
                          </div>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {/* Ver Comprovante / Ciência */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setFineForCiencia(fine)
                              setCienciaOpen(true)
                            }}
                            className="h-7 px-2 text-[11px] text-blue-900 hover:bg-blue-50 font-medium"
                            title="Ver termos de ciência e indicação de condutor"
                          >
                            <FileCheck2 className="h-3.5 w-3.5 mr-1" />
                            {fine.ciencia_registrada ? 'Ver Ciência' : 'Decisão / Ciência'}
                          </Button>

                          {/* Baixar / Pagamento (Apenas Gestão) */}
                          {canManage && fine.status !== 'paga' && fine.status !== 'cancelada' && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setFineForPayment(fine)
                                setPaymentOpen(true)
                              }}
                              className="h-7 px-2 text-[11px] text-emerald-800 border-emerald-300 hover:bg-emerald-50 font-medium"
                              title="Registrar pagamento e baixa da multa"
                            >
                              <DollarSign className="h-3.5 w-3.5 mr-1" />
                              Baixar
                            </Button>
                          )}

                          {/* Link de Anexo da Notificação se houver */}
                          {fine.anexo_notificacao && (
                            <a
                              href={pb.files.getURL(fine, fine.anexo_notificacao)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center h-7 px-2 text-[11px] text-slate-700 hover:bg-slate-100 rounded border border-slate-200"
                              title="Ver arquivo/foto da notificação"
                            >
                              <FileText className="h-3.5 w-3.5 mr-1" />
                              Anexo
                            </a>
                          )}

                          {/* Editar / Excluir (Apenas Gestão) */}
                          {canManage && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setFineToEdit(fine)
                                  setFormOpen(true)
                                }}
                                className="h-7 w-7 p-0 text-slate-500 hover:text-blue-900"
                                title="Editar multa"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setFineToDelete(fine)
                                  setDeleteConfirmOpen(true)
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                title="Excluir multa"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {visibleFines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <ShieldAlert className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                      Nenhuma multa de trânsito encontrada com os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* DIÁLOGOS MODAIS */}
      <FineFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        fineToEdit={fineToEdit}
        employees={employees}
        vehicles={vehicles}
        defaultEmployeeId={selectedEmployeeFilter !== 'todos' ? selectedEmployeeFilter : undefined}
        onSuccess={() => {
          loadFines()
          onDataChanged?.()
        }}
      />

      <EmployeeFineCienciaDialog
        open={cienciaOpen}
        onOpenChange={setCienciaOpen}
        fine={fineForCiencia}
        currentUserName={currentEmployee?.nome || 'Colaborador'}
        onCienciaSuccess={() => {
          loadFines()
          onDataChanged?.()
        }}
      />

      <FinePaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        fine={fineForPayment}
        onSuccess={() => {
          loadFines()
          onDataChanged?.()
        }}
      />

      {/* Alerta de confirmação de exclusão */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Excluir Registro de Multa?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Tem certeza que deseja excluir o auto de infração{' '}
              <strong className="font-mono text-slate-800">{fineToDelete?.numero_auto}</strong>?
              Esta ação removerá os pontos vinculados à CNH do colaborador e o histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
            >
              Excluir Multa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
