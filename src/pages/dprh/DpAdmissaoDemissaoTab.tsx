import React, { useState } from 'react'
import {
  UserCheck,
  UserX,
  Calendar,
  Briefcase,
  AlertTriangle,
  FileText,
  Search,
  Filter,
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
import { EmployeeModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'

interface DpAdmissaoDemissaoTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  onEmployeeUpdated?: () => void
}

export function DpAdmissaoDemissaoTab({
  employees,
  canManage,
  onEmployeeUpdated,
}: DpAdmissaoDemissaoTabProps) {
  const { toast } = useToast()
  const [search, setSearch] = useState('')
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeModel | null>(null)
  const [showDesligarModal, setShowDesligarModal] = useState(false)
  const [showReadmitirModal, setShowReadmitirModal] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states demissão
  const [dataDesligamento, setDataDesligamento] = useState('')
  const [tipoDemissao, setTipoDemissao] = useState<EmployeeModel['tipo_demissao']>(
    'Sem justa causa pelo empregador',
  )
  const [motivoDesligamento, setMotivoDesligamento] = useState('')

  // Form states readmissão
  const [novaDataAdmissao, setNovaDataAdmissao] = useState('')

  const handleOpenDesligar = (emp: EmployeeModel) => {
    setSelectedEmployee(emp)
    setDataDesligamento(new Date().toISOString().split('T')[0])
    setTipoDemissao('Sem justa causa pelo empregador')
    setMotivoDesligamento('')
    setShowDesligarModal(true)
  }

  const handleConfirmDesligar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmployee) return
    if (!dataDesligamento) {
      toast({
        title: 'Data obrigatória',
        description: 'Informe a data oficial de desligamento.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      await pb.collection('employees').update(selectedEmployee.id, {
        status: 'Desligado',
        data_desligamento: dataDesligamento,
        tipo_demissao: tipoDemissao,
        motivo_desligamento: motivoDesligamento.trim() || undefined,
      })

      toast({
        title: 'Desligamento registrado',
        description: `O colaborador ${selectedEmployee.nome} foi marcado como Desligado e o ciclo de rescisão registrado.`,
      })

      setShowDesligarModal(false)
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao desligar colaborador:', err)
      toast({
        title: 'Erro ao registrar desligamento',
        description: 'Não foi possível salvar o registro no banco.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmReadmitir = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmployee) return

    setSaving(true)
    try {
      await pb.collection('employees').update(selectedEmployee.id, {
        status: 'Ativo',
        data_admissao: novaDataAdmissao || selectedEmployee.data_admissao,
        data_desligamento: null,
        tipo_demissao: null,
        motivo_desligamento: null,
      })

      toast({
        title: 'Colaborador Reativado',
        description: `${selectedEmployee.nome} retornou ao quadro de colaboradores ativos.`,
      })

      setShowReadmitirModal(false)
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao reativar colaborador:', err)
    } finally {
      setSaving(false)
    }
  }

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      !search.trim() ||
      emp.nome.toLowerCase().includes(search.toLowerCase()) ||
      emp.cargo.toLowerCase().includes(search.toLowerCase()) ||
      (emp.cpf && emp.cpf.includes(search))

    const matchesStatus =
      filtroStatus === 'todos' ||
      (filtroStatus === 'ativos' && emp.status === 'Ativo') ||
      (filtroStatus === 'desligados' &&
        (emp.status === 'Desligado' || emp.status === 'Inativo' || !!emp.data_desligamento))

    return matchesSearch && matchesStatus
  })

  return (
    <div className="space-y-4">
      {/* Barra de filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar colaborador no ciclo admissão/demissão..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-48">
            <Select value={filtroStatus} onValueChange={setFiltroStatus}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Ciclos</SelectItem>
                <SelectItem value="ativos">Apenas Ativos (Admitidos)</SelectItem>
                <SelectItem value="desligados">Apenas Desligados / Rescisão</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Tabela / Cards de Admissão e Demissão */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredEmployees.map((emp) => {
          const isDesligado =
            emp.status === 'Desligado' || emp.status === 'Inativo' || !!emp.data_desligamento

          return (
            <div
              key={emp.id}
              className={`p-4 rounded-xl border transition-all flex flex-col justify-between space-y-3 ${
                isDesligado
                  ? 'bg-slate-50/70 border-slate-300/80 shadow-2xs'
                  : 'bg-white border-slate-200 shadow-2xs hover:shadow-xs'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{emp.nome}</h4>
                    <p className="text-xs text-slate-500">{emp.cargo}</p>
                    <Badge variant="outline" className="text-[10px] mt-1 font-semibold">
                      {emp.tipo_contrato || 'CLT'}
                    </Badge>
                  </div>

                  {isDesligado ? (
                    <Badge className="bg-slate-700 text-white text-[10px] shrink-0 font-bold">
                      Desligado
                    </Badge>
                  ) : (
                    <Badge className="bg-emerald-600 text-white text-[10px] shrink-0 font-bold">
                      Ativo
                    </Badge>
                  )}
                </div>

                <div className="text-[11px] text-slate-600 space-y-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Data de Admissão:</span>
                    <strong className="text-slate-800 font-mono">
                      {emp.data_admissao ? formatDate(emp.data_admissao) : 'Não informada'}
                    </strong>
                  </div>

                  {isDesligado && (
                    <>
                      <div className="flex justify-between border-t border-slate-200/60 pt-1">
                        <span className="text-rose-700 font-semibold">Data Rescisão:</span>
                        <strong className="text-rose-800 font-mono font-bold">
                          {emp.data_desligamento ? formatDate(emp.data_desligamento) : 'Pendente'}
                        </strong>
                      </div>
                      {emp.tipo_demissao && (
                        <div className="text-[10px] text-slate-600">
                          <span className="text-slate-400">Tipo: </span>
                          <strong className="text-slate-700">{emp.tipo_demissao}</strong>
                        </div>
                      )}
                      {emp.motivo_desligamento && (
                        <div className="text-[10px] text-slate-500 italic">
                          Motivo: {emp.motivo_desligamento}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {canManage && (
                <div className="pt-2 border-t border-slate-100 flex gap-2">
                  {isDesligado ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedEmployee(emp)
                        setNovaDataAdmissao(new Date().toISOString().split('T')[0])
                        setShowReadmitirModal(true)
                      }}
                      className="w-full h-8 text-xs text-teal-800 border-teal-300 hover:bg-teal-50 font-semibold"
                    >
                      <UserCheck className="h-3.5 w-3.5 mr-1" />
                      Reativar / Readmitir
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenDesligar(emp)}
                      className="w-full h-8 text-xs text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800 font-semibold"
                    >
                      <UserX className="h-3.5 w-3.5 mr-1" />
                      Registrar Desligamento / Rescisão
                    </Button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Modal de Desligamento */}
      <Dialog open={showDesligarModal} onOpenChange={setShowDesligarModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2 text-rose-900">
              <UserX className="h-5 w-5 text-rose-600" />
              Registrar Desligamento — {selectedEmployee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Ao registrar a demissão, o status do colaborador passará para Inativo e os dados
              rescisórios ficarão arquivados.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmDesligar} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Data de Desligamento *</Label>
              <Input
                type="date"
                value={dataDesligamento}
                onChange={(e) => setDataDesligamento(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Demissão *</Label>
              <Select
                value={tipoDemissao}
                onValueChange={(val: EmployeeModel['tipo_demissao']) => setTipoDemissao(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Sem justa causa pelo empregador">
                    Sem justa causa pelo empregador
                  </SelectItem>
                  <SelectItem value="Com justa causa pelo empregador">
                    Com justa causa pelo empregador
                  </SelectItem>
                  <SelectItem value="Pedido de demissão pelo empregado">
                    Pedido de demissão pelo empregado
                  </SelectItem>
                  <SelectItem value="Acordo mútuo (art. 484-A CLT)">
                    Acordo mútuo (art. 484-A CLT)
                  </SelectItem>
                  <SelectItem value="Término de contrato de experiência/prazo">
                    Término de contrato de experiência/prazo
                  </SelectItem>
                  <SelectItem value="Outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Motivo / Justificativa Interna
              </Label>
              <Input
                value={motivoDesligamento}
                onChange={(e) => setMotivoDesligamento(e.target.value)}
                placeholder="Ex: Reestruturação do setor, mudança de endereço, etc."
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDesligarModal(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              >
                {saving ? 'Registrando...' : 'Confirmar Desligamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Reativação / Readmissão */}
      <Dialog open={showReadmitirModal} onOpenChange={setShowReadmitirModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-teal-600" />
              Reativar / Readmitir — {selectedEmployee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O colaborador voltará a constar como Ativo na folha e nos apontamentos operacionais.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmReadmitir} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Data da Readmissão</Label>
              <Input
                type="date"
                value={novaDataAdmissao}
                onChange={(e) => setNovaDataAdmissao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowReadmitirModal(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              >
                {saving ? 'Reativando...' : 'Reativar Colaborador'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
