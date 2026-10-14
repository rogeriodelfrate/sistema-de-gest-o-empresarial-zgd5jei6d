import React, { useState } from 'react'
import { AlertOctagon, Plus, Trash2, Calendar, Search, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import { useAuth } from '@/contexts/AuthContext'
import { EmployeeModel, SancaoAdministrativa } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
import { submitSancaoWorkflow } from '@/services/sanctionsWorkflowService'
import { CheckCircle, Clock } from 'lucide-react'

interface DpSancoesTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  onEmployeeUpdated?: () => void
}

export function DpSancoesTab({ employees, canManage, onEmployeeUpdated }: DpSancoesTabProps) {
  const { user, isAdmin, isGestor } = useAuth()
  const { toast } = useToast()
  const [search, setSearch] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeModel | null>(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states
  const [tipo, setTipo] = useState<SancaoAdministrativa['tipo']>('Advertência Verbal')
  const [data, setData] = useState(new Date().toISOString().split('T')[0])
  const [motivo, setMotivo] = useState('')
  const [diasSuspensao, setDiasSuspensao] = useState('')

  const handleOpenAddModal = (emp: EmployeeModel) => {
    setSelectedEmployee(emp)
    setTipo('Advertência Escrita')
    setData(new Date().toISOString().split('T')[0])
    setMotivo('')
    setDiasSuspensao('')
    setShowAddModal(true)
  }

  const handleSaveSancao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmployee) return
    if (!motivo.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Descreva a infração ou motivo da sanção disciplinar.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const isDirectManager = isAdmin || isGestor
      await submitSancaoWorkflow({
        employeeId: selectedEmployee.id,
        tipo,
        data,
        motivo: motivo.trim(),
        diasSuspensao: tipo === 'Suspensão' ? Number(diasSuspensao) || 1 : undefined,
        authorUserId: user?.id || 'admin',
        authorName: user?.name || user?.email || 'Gestor',
        isDirectManager,
      })

      toast({
        title: isDirectManager ? 'Sanção aprovada' : 'Sanção submetida à aprovação',
        description: isDirectManager
          ? `Medida autorizada para ${selectedEmployee.nome}. Lembre-se de conversar antes de publicar.`
          : `A medida foi encaminhada para a aprovação gerencial no Dashboard Administrativo.`,
      })

      setShowAddModal(false)
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      console.error('Erro ao registrar sanção:', err)
      toast({
        title: 'Erro ao gravar',
        description: err.message || 'Não foi possível salvar a sanção disciplinar.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSancao = async (emp: EmployeeModel, sancaoId?: string) => {
    if (!confirm('Deseja excluir este registro de sanção disciplinar?')) return
    try {
      const updatedList = (emp.sancoes || []).filter((s) => s.id !== sancaoId)
      await pb.collection('employees').update(emp.id, {
        sancoes: updatedList,
      })
      toast({
        title: 'Registro excluído',
        description: 'Sanção removida do prontuário do colaborador.',
      })
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao deletar sanção:', err)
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
      {/* Topo com busca */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar colaborador no prontuário disciplinar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          <span>Advertências Verbais, Escritas e Suspensões Disciplinares</span>
        </div>
      </div>

      {/* Grid de Colaboradores e Sanções */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredEmployees.map((emp) => {
          const sancoes = emp.sancoes || []

          return (
            <div
              key={emp.id}
              className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{emp.nome}</h4>
                    <p className="text-xs text-slate-500">{emp.cargo}</p>
                  </div>

                  <Badge
                    variant="outline"
                    className={
                      sancoes.length > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold text-[10px]'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]'
                    }
                  >
                    {sancoes.length > 0 ? `${sancoes.length} Medida(s)` : 'Sem Sanções'}
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-700 block">
                    Histórico de Sanções ({sancoes.length})
                  </span>

                  {sancoes.length === 0 ? (
                    <div className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      Nenhuma sanção disciplinar registrada. Conduta exemplar.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {sancoes.map((s) => (
                        <div
                          key={s.id || s.data}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <Badge
                              className={
                                s.tipo === 'Suspensão'
                                  ? 'bg-rose-600 text-white text-[10px] font-bold'
                                  : s.tipo === 'Advertência Escrita'
                                    ? 'bg-amber-600 text-white text-[10px] font-bold'
                                    : 'bg-slate-700 text-white text-[10px]'
                              }
                            >
                              {s.tipo} {s.dias_suspensao ? `(${s.dias_suspensao}d)` : ''}
                            </Badge>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {formatDate(s.data)}
                            </span>
                          </div>

                          {/* Status do workflow de aprovação */}
                          <div className="flex items-center gap-1.5 mt-1">
                            {s.status_aprovacao === 'submetida' && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-medium">
                                <Clock className="h-3 w-3" /> Aguardando aprovação gerencial
                              </span>
                            )}
                            {s.status_aprovacao === 'aprovada' && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-medium">
                                Autorizada — falar com colaborador
                              </span>
                            )}
                            {s.status_aprovacao === 'reprovada' && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.2 rounded font-medium">
                                Reprovada pelo gerente
                              </span>
                            )}
                            {s.status_aprovacao === 'publicada' && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.2 rounded font-medium">
                                Publicada — aguardando ciência
                              </span>
                            )}
                            {s.status_aprovacao === 'aplicada' && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-medium">
                                <CheckCircle className="h-3 w-3 text-emerald-600" /> Ciência
                                assinada
                              </span>
                            )}
                          </div>

                          <p className="text-slate-800 text-xs mt-1">{s.motivo}</p>

                          {canManage && (
                            <div className="flex justify-end pt-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSancao(emp, s.id)}
                                className="text-[10px] text-rose-600 hover:text-rose-800 font-medium"
                              >
                                Excluir Registro
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {canManage && (
                <div className="pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenAddModal(emp)}
                    className="w-full h-8 text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Aplicar Advertência / Suspensão
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Modal de Aplicação de Sanção */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2 text-amber-900">
              <AlertOctagon className="h-5 w-5 text-amber-600" />
              Aplicar Sanção — {selectedEmployee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registre advertências disciplinares ou suspensões com fundamentação fática.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSancao} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Sanção *</Label>
              <Select
                value={tipo}
                onValueChange={(val: SancaoAdministrativa['tipo']) => setTipo(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Advertência Verbal">Advertência Verbal</SelectItem>
                  <SelectItem value="Advertência Escrita">Advertência Escrita</SelectItem>
                  <SelectItem value="Suspensão">Suspensão Disciplinar</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data do Ocorrido *</Label>
                <Input
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>

              {tipo === 'Suspensão' && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Dias de Suspensão</Label>
                  <Input
                    type="number"
                    value={diasSuspensao}
                    onChange={(e) => setDiasSuspensao(e.target.value)}
                    placeholder="Ex: 1, 2 ou 3"
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Motivo / Descrição da Infração *
              </Label>
              <Textarea
                rows={3}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Descreva com detalhes o motivo da sanção disciplinar aplicada..."
                required
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddModal(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-amber-700 hover:bg-amber-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Gravar Sanção'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
