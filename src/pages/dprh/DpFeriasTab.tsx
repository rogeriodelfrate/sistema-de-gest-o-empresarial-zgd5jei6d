import React, { useState } from 'react'
import {
  Palmtree,
  Calendar,
  AlertTriangle,
  Clock,
  Plus,
  Trash2,
  CheckCircle2,
  Users,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel, FeriasItem } from '@/types/erp'
import { calculateCltVacation } from '@/lib/cltVacation'
import { formatDate } from '@/lib/formatters'

interface DpFeriasTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  onEmployeeUpdated?: () => void
}

export function DpFeriasTab({ employees, canManage, onEmployeeUpdated }: DpFeriasTabProps) {
  const { toast } = useToast()
  const [search, setSearch] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeModel | null>(null)
  const [showProgramDialog, setShowProgramDialog] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states de programação
  const [periodoAquisitivo, setPeriodoAquisitivo] = useState('')
  const [periodoConcessivoLimite, setPeriodoConcessivoLimite] = useState('')
  const [dataInicio, setDataInicio] = useState('')
  const [dataFim, setDataFim] = useState('')
  const [diasGozados, setDiasGozados] = useState('30')
  const [abonoPecuniario, setAbonoPecuniario] = useState(false)
  const [diasAbono, setDiasAbono] = useState('0')
  const [status, setStatus] = useState<FeriasItem['status']>('Programada')
  const [observacoes, setObservacoes] = useState('')

  const handleOpenProgramDialog = (emp: EmployeeModel) => {
    setSelectedEmployee(emp)

    // Pré-calcular períodos aquisitivo e concessivo pela admissão
    if (emp.data_admissao) {
      const calc = calculateCltVacation(emp.data_admissao)
      if (calc) {
        setPeriodoAquisitivo(
          `${formatDate(calc.periodoAquisitivoInicio)} a ${formatDate(calc.periodoAquisitivoFim)}`,
        )
        setPeriodoConcessivoLimite(formatDate(calc.prazoLimiteGozo))
      } else {
        setPeriodoAquisitivo('')
        setPeriodoConcessivoLimite('')
      }
    } else {
      setPeriodoAquisitivo('')
      setPeriodoConcessivoLimite('')
    }

    setDataInicio('')
    setDataFim('')
    setDiasGozados('30')
    setAbonoPecuniario(false)
    setDiasAbono('0')
    setStatus('Programada')
    setObservacoes('')
    setShowProgramDialog(true)
  }

  const handleSaveFerias = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmployee) return
    if (!dataInicio || !dataFim) {
      toast({
        title: 'Período obrigatório',
        description: 'Informe as datas de início e fim do descanso das férias.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const newItem: FeriasItem = {
        id: `fer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        periodo_aquisitivo: periodoAquisitivo || 'Período Vigente',
        data_inicio: dataInicio,
        data_fim: dataFim,
        dias: Number(diasGozados) || 30,
        abono_pecuniario: abonoPecuniario,
        dias_abono: abonoPecuniario ? Number(diasAbono) || 10 : 0,
        status,
        observacoes: observacoes.trim() || undefined,
      }

      const currentList = selectedEmployee.historico_ferias
        ? [...selectedEmployee.historico_ferias]
        : []
      currentList.unshift(newItem)

      await pb.collection('employees').update(selectedEmployee.id, {
        historico_ferias: currentList,
      })

      toast({
        title: 'Férias programadas com sucesso',
        description: `Programação de férias de ${selectedEmployee.nome} gravada com sucesso.`,
      })

      setShowProgramDialog(false)
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao programar férias:', err)
      toast({
        title: 'Erro ao salvar',
        description: 'Não foi possível gravar a programação de férias.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteFeriasItem = async (emp: EmployeeModel, feriasId?: string) => {
    if (!confirm('Deseja excluir este registro de férias do colaborador?')) return
    try {
      const updatedList = (emp.historico_ferias || []).filter((f) => f.id !== feriasId)
      await pb.collection('employees').update(emp.id, {
        historico_ferias: updatedList,
      })
      toast({
        title: 'Registro removido',
        description: 'O item de férias foi excluído.',
      })
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao deletar férias:', err)
    }
  }

  const filteredEmployees = employees.filter((emp) => {
    return (
      !search.trim() ||
      emp.nome.toLowerCase().includes(search.toLowerCase()) ||
      emp.cargo.toLowerCase().includes(search.toLowerCase())
    )
  })

  return (
    <div className="space-y-4">
      {/* Topo com filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar colaborador para controle de férias..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Palmtree className="h-4 w-4 text-emerald-600" />
          <span>Regras CLT: Período Aquisitivo (12m) & Concessivo (+12m)</span>
        </div>
      </div>

      {/* Grid de colaboradores e férias */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredEmployees.map((emp) => {
          const isContratado = emp.tipo_contrato === 'Contratado'
          // Colaboradores 'Contratado' (empreitada/terceirizado) são excluídos dos alertas de risco de dobra e cálculo CLT
          const cltCalc =
            !isContratado && emp.data_admissao ? calculateCltVacation(emp.data_admissao) : null
          const feriasList = emp.historico_ferias || []

          return (
            <div
              key={emp.id}
              className={`p-4 rounded-xl border bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3 ${
                isContratado ? 'border-purple-200 bg-purple-50/20' : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-bold text-slate-900 text-sm">{emp.nome}</h4>
                      {isContratado && (
                        <span className="text-[10px] text-purple-700 font-semibold bg-purple-100 px-1.5 py-0.2 rounded border border-purple-200">
                          Contratado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{emp.cargo}</p>
                    <span className="text-[10px] text-slate-400">
                      Admissão:{' '}
                      {emp.data_admissao ? formatDate(emp.data_admissao) : 'Não informada'}
                    </span>
                  </div>

                  {isContratado ? (
                    <Badge
                      variant="outline"
                      className="bg-purple-50 text-purple-800 border-purple-300 text-[10px] font-semibold shrink-0"
                    >
                      Não aplicável a Contratado
                    </Badge>
                  ) : cltCalc?.isVencido ? (
                    <Badge className="bg-rose-600 text-white text-[10px] shrink-0 font-bold flex items-center gap-1 animate-pulse">
                      <AlertTriangle className="h-3 w-3" />
                      Risco Dobra CLT
                    </Badge>
                  ) : cltCalc?.isAlertaProximo ? (
                    <Badge className="bg-amber-600 text-white text-[10px] shrink-0 font-bold">
                      Prazo Próximo ({cltCalc.diasRestantesParaLimite}d)
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]"
                    >
                      Em Aquisição ({cltCalc?.periodosCompletados || 0} comp.)
                    </Badge>
                  )}
                </div>

                {/* Período Concessivo CLT ou Aviso de Não Aplicabilidade */}
                {isContratado ? (
                  <div className="p-2.5 rounded-lg bg-purple-50/50 border border-purple-100 text-[11px] text-purple-900 space-y-1">
                    <p className="font-medium">
                      Prestador por empreitada/terceirizado (sem vínculo empregatício CLT).
                    </p>
                    <p className="text-[10px] text-purple-700">
                      Férias, período aquisitivo e risco de dobra não se aplicam a este contrato.
                    </p>
                  </div>
                ) : (
                  cltCalc && (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-[11px] space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Aquisitivo Atual:</span>
                        <strong className="text-slate-800 font-mono">
                          {formatDate(cltCalc.periodoAquisitivoInicio)} a{' '}
                          {formatDate(cltCalc.periodoAquisitivoFim)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Limite Concessivo:</span>
                        <strong
                          className={`font-mono ${
                            cltCalc.isVencido ? 'text-rose-700 font-bold' : 'text-slate-800'
                          }`}
                        >
                          {formatDate(cltCalc.prazoLimiteGozo)}
                        </strong>
                      </div>
                    </div>
                  )
                )}

                {/* Histórico / Programações */}
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 block">
                    {isContratado
                      ? `Histórico de Férias (${feriasList.length})`
                      : `Programações Registradas (${feriasList.length})`}
                  </span>

                  {feriasList.length === 0 ? (
                    <div className="text-xs text-slate-400 italic bg-slate-50 p-2 rounded border border-slate-100">
                      Nenhuma férias programada no sistema.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {feriasList.map((f) => {
                        const isInativoContratado = isContratado || f.inativa_contratado === true

                        return (
                          <div
                            key={f.id || f.data_inicio}
                            className={`p-2 rounded-lg border text-xs space-y-1 ${
                              isInativoContratado
                                ? 'border-purple-200 bg-purple-50/40 opacity-80'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">
                                {formatDate(f.data_inicio)} a {formatDate(f.data_fim)}
                              </span>
                              {isInativoContratado ? (
                                <Badge
                                  variant="outline"
                                  className="bg-purple-100 text-purple-800 border-purple-300 text-[9px] font-semibold"
                                  title="Histórico CLT preservado (inativo sob regime de contratação por empreitada)"
                                >
                                  Histórico CLT preservado (inativo sob regime de contratação por
                                  empreitada)
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className={
                                    f.status === 'Gozada'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                                      : f.status === 'Em Andamento'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200 text-[10px]'
                                        : 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                                  }
                                >
                                  {f.status} ({f.dias} dias)
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center justify-between text-[10px] text-slate-500">
                              <span>
                                {f.periodo_aquisitivo || 'Período Vigente'}{' '}
                                {isInativoContratado ? '• Registro Inativo' : ''}
                              </span>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFeriasItem(emp, f.id)}
                                  className="text-rose-600 hover:text-rose-800 font-medium"
                                >
                                  Excluir
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {canManage && !isContratado && (
                <div className="pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenProgramDialog(emp)}
                    className="w-full h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Programar Férias
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Modal de Programação de Férias */}
      <Dialog open={showProgramDialog} onOpenChange={setShowProgramDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Palmtree className="h-5 w-5 text-emerald-600" />
              Programação de Férias — {selectedEmployee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina o período de descanso conforme a CLT (mínimo de 1 fração com 14 dias se
              fracionado).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveFerias} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Período Aquisitivo de Referência
              </Label>
              <Input
                value={periodoAquisitivo}
                onChange={(e) => setPeriodoAquisitivo(e.target.value)}
                placeholder="Ex: 01/01/2025 a 31/12/2025"
                className="h-8 text-xs bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Início do Descanso *</Label>
                <Input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  required
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Término do Descanso *
                </Label>
                <Input
                  type="date"
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  required
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Total de Dias</Label>
                <Input
                  type="number"
                  value={diasGozados}
                  onChange={(e) => setDiasGozados(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={status}
                  onValueChange={(val: FeriasItem['status']) => setStatus(val)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Programada">Programada</SelectItem>
                    <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                    <SelectItem value="Gozada">Gozada (Concluída)</SelectItem>
                    <SelectItem value="Cancelada">Cancelada</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Input
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: 1ª fração de 15 dias, abono pecuniário acordado..."
                className="h-8 text-xs"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowProgramDialog(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Confirmar Programação'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
