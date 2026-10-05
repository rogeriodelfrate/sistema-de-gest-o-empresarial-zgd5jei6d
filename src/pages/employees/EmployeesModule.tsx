import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel, EmployeeCourseModel } from '@/types/erp'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Users,
  Award,
  Clock,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Edit2,
} from 'lucide-react'

export default function EmployeesModule() {
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [courses, setCourses] = useState<EmployeeCourseModel[]>([])
  const [loading, setLoading] = useState(true)

  // Dialogs
  const [empDialogOpen, setEmpDialogOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<EmployeeModel | null>(null)

  const [courseDialogOpen, setCourseDialogOpen] = useState(false)
  const { toast } = useToast()

  const [empForm, setEmpForm] = useState({
    nome: '',
    cargo: '',
    cpf: '',
    email: '',
    telefone: '',
    tipo_contrato: 'CLT' as any,
    salario_base: 0,
    jornada_semanal: 44,
    horario_trabalho: '08:00 às 17:48 (Seg a Sex)',
    banco_horas_saldo: 0,
    folgas_trabalhadas: 0,
    status: 'Ativo' as any,
  })

  const [courseForm, setCourseForm] = useState({
    funcionario: '',
    nome_curso: '',
    instituicao: '',
    data_conclusao: new Date().toISOString().split('T')[0],
    data_validade: '',
    carga_horaria: 16,
    numero_certificado: '',
    status: 'Válido' as any,
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [eRes, cRes] = await Promise.all([
        pb.collection('employees').getFullList<EmployeeModel>({ sort: 'nome' }),
        pb.collection('employee_courses').getFullList<EmployeeCourseModel>({
          sort: 'data_validade',
          expand: 'funcionario',
        }),
      ])
      setEmployees(eRes)
      setCourses(cRes)
      if (eRes.length > 0 && !courseForm.funcionario) {
        setCourseForm((prev) => ({ ...prev, funcionario: eRes[0].id }))
      }
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Falha ao carregar funcionários.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenEmpDialog = (emp?: EmployeeModel) => {
    if (emp) {
      setEditingEmp(emp)
      setEmpForm({
        nome: emp.nome,
        cargo: emp.cargo,
        cpf: emp.cpf || '',
        email: emp.email || '',
        telefone: emp.telefone || '',
        tipo_contrato: emp.tipo_contrato || 'CLT',
        salario_base: emp.salario_base || 0,
        jornada_semanal: emp.jornada_semanal || 44,
        horario_trabalho: emp.horario_trabalho || '08:00 às 17:48 (Seg a Sex)',
        banco_horas_saldo: emp.banco_horas_saldo || 0,
        folgas_trabalhadas: emp.folgas_trabalhadas || 0,
        status: emp.status || 'Ativo',
      })
    } else {
      setEditingEmp(null)
      setEmpForm({
        nome: '',
        cargo: '',
        cpf: '',
        email: '',
        telefone: '',
        tipo_contrato: 'CLT',
        salario_base: 0,
        jornada_semanal: 44,
        horario_trabalho: '08:00 às 17:48 (Seg a Sex)',
        banco_horas_saldo: 0,
        folgas_trabalhadas: 0,
        status: 'Ativo',
      })
    }
    setEmpDialogOpen(true)
  }

  const handleSaveEmp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empForm.nome.trim() || !empForm.cargo.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome e cargo são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      if (editingEmp) {
        await pb.collection('employees').update(editingEmp.id, empForm)
        toast({ title: 'Funcionário atualizado!' })
      } else {
        await pb.collection('employees').create(empForm)
        toast({ title: 'Funcionário cadastrado com sucesso!' })
      }
      setEmpDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!courseForm.funcionario || !courseForm.nome_curso.trim()) {
      toast({
        title: 'Atenção',
        description: 'Funcionário e nome do curso são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      // Checar se validade expirou
      let st = courseForm.status
      if (courseForm.data_validade) {
        const valDate = new Date(courseForm.data_validade)
        if (valDate < new Date()) {
          st = 'Vencido'
        }
      }

      await pb.collection('employee_courses').create({
        ...courseForm,
        status: st,
      })
      toast({ title: 'Curso/Treinamento registrado com sucesso!' })
      setCourseDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar curso', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-900" /> Gestão de Funcionários & Equipe (Item 20)
          </h2>
          <p className="text-xs text-slate-500">
            Controle de jornada, horas extras, folgas trabalhadas e validade de certificações
            técnicas (NR-10, NR-35 etc).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCourseDialogOpen(true)}
            className="text-xs font-medium border-blue-900 text-blue-900 hover:bg-blue-50"
          >
            <Award className="mr-1.5 h-3.5 w-3.5 text-blue-900" /> Registrar Curso / Treinamento
          </Button>
          <Button
            size="sm"
            onClick={() => handleOpenEmpDialog()}
            className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Funcionário
          </Button>
        </div>
      </div>

      <Tabs defaultValue="funcionarios" className="w-full">
        <TabsList className="bg-slate-100 p-1">
          <TabsTrigger value="funcionarios" className="text-xs">
            Funcionários ({employees.length})
          </TabsTrigger>
          <TabsTrigger value="cursos" className="text-xs">
            Cursos & Treinamentos ({courses.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB FUNCIONÁRIOS */}
        <TabsContent value="funcionarios" className="pt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Nome / Cargo</th>
                      <th className="px-4 py-3">Contrato & Jornada</th>
                      <th className="px-4 py-3 text-center">Banco de Horas</th>
                      <th className="px-4 py-3 text-center">Folgas Trabalhadas</th>
                      <th className="px-4 py-3 text-right">Salário Base</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {employees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{emp.nome}</div>
                          <div className="text-[11px] text-slate-500">{emp.cargo}</div>
                          {emp.cpf && (
                            <div className="text-[10px] font-mono text-slate-400">
                              {formatCPFCNPJ(emp.cpf)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 space-y-0.5">
                          <Badge variant="outline" className="border-slate-300">
                            {emp.tipo_contrato || 'CLT'} — {emp.jornada_semanal || 44}h/sem
                          </Badge>
                          <div className="text-[10px] text-slate-400">{emp.horario_trabalho}</div>
                        </td>
                        <td className="px-4 py-3 text-center font-mono">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              (emp.banco_horas_saldo || 0) > 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {(emp.banco_horas_saldo || 0) > 0 ? `+${emp.banco_horas_saldo}h` : '0h'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-800">
                          {emp.folgas_trabalhadas || 0} dia(s)
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                          {emp.salario_base ? formatCurrency(emp.salario_base) : '-'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge
                            className={
                              emp.status === 'Ativo'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }
                          >
                            {emp.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEmpDialog(emp)}
                            className="text-xs text-blue-900 hover:text-blue-950 font-medium"
                          >
                            Editar
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB CURSOS E TREINAMENTOS */}
        <TabsContent value="cursos" className="pt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Funcionário</th>
                      <th className="px-4 py-3">Curso / Treinamento</th>
                      <th className="px-4 py-3">Instituição</th>
                      <th className="px-4 py-3">Conclusão</th>
                      <th className="px-4 py-3">Validade do Curso</th>
                      <th className="px-4 py-3 text-center">Status Validade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {courses.map((c) => {
                      const isExpired = c.data_validade && new Date(c.data_validade) < new Date()
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {c.expand?.funcionario?.nome || '-'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-blue-900">{c.nome_curso}</div>
                            {c.carga_horaria && (
                              <div className="text-[10px] text-slate-400">
                                {c.carga_horaria} horas
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{c.instituicao || '-'}</td>
                          <td className="px-4 py-3 text-slate-600 font-mono">
                            {formatDate(c.data_conclusao)}
                          </td>
                          <td className="px-4 py-3 font-mono font-medium">
                            {c.data_validade ? (
                              <span
                                className={isExpired ? 'text-rose-600 font-bold' : 'text-slate-800'}
                              >
                                {formatDate(c.data_validade)}
                              </span>
                            ) : (
                              <span className="text-slate-400">Sem expiração</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <Badge
                              className={
                                isExpired || c.status === 'Vencido'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }
                            >
                              {isExpired ? 'Vencido' : c.status || 'Válido'}
                            </Badge>
                          </td>
                        </tr>
                      )
                    })}
                    {courses.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Nenhum treinamento ou curso técnico cadastrado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog Funcionário */}
      <Dialog open={empDialogOpen} onOpenChange={setEmpDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingEmp ? 'Editar Funcionário' : 'Novo Funcionário'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEmp} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
              <Input
                value={empForm.nome}
                onChange={(e) => setEmpForm({ ...empForm, nome: e.target.value })}
                placeholder="Ex: Carlos Eduardo da Silva"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cargo / Função *</Label>
                <Input
                  value={empForm.cargo}
                  onChange={(e) => setEmpForm({ ...empForm, cargo: e.target.value })}
                  placeholder="Ex: Técnico de CFTV"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CPF</Label>
                <Input
                  value={empForm.cpf}
                  onChange={(e) => setEmpForm({ ...empForm, cpf: formatCPFCNPJ(e.target.value) })}
                  placeholder="000.000.000-00"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Contrato</Label>
                <Select
                  value={empForm.tipo_contrato}
                  onValueChange={(val: any) => setEmpForm({ ...empForm, tipo_contrato: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLT">CLT</SelectItem>
                    <SelectItem value="PJ">PJ</SelectItem>
                    <SelectItem value="Estágio">Estágio</SelectItem>
                    <SelectItem value="Terceirizado">Terceirizado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Salário Base (R$)</Label>
                <Input
                  type="number"
                  step="50"
                  value={empForm.salario_base || ''}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, salario_base: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Horas Extras / Banco (h)
                </Label>
                <Input
                  type="number"
                  step="0.5"
                  value={empForm.banco_horas_saldo || ''}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, banco_horas_saldo: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Folgas Trabalhadas (dias)
                </Label>
                <Input
                  type="number"
                  step="1"
                  min="0"
                  value={empForm.folgas_trabalhadas || ''}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, folgas_trabalhadas: parseInt(e.target.value) || 0 })
                  }
                  placeholder="0"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Horário Padrão de Trabalho
              </Label>
              <Input
                value={empForm.horario_trabalho}
                onChange={(e) => setEmpForm({ ...empForm, horario_trabalho: e.target.value })}
                placeholder="Ex: 08:00 às 17:48 (Seg a Sex)"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEmpDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Funcionário
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Treinamento/Curso */}
      <Dialog open={courseDialogOpen} onOpenChange={setCourseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Registrar Curso / Certificação
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveCourse} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Funcionário *</Label>
              <Select
                value={courseForm.funcionario}
                onValueChange={(val) => setCourseForm({ ...courseForm, funcionario: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o funcionário..." />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome} — {e.cargo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Curso / Norma Técnica *
              </Label>
              <Input
                value={courseForm.nome_curso}
                onChange={(e) => setCourseForm({ ...courseForm, nome_curso: e.target.value })}
                placeholder="Ex: NR-10 Segurança em Instalações Elétricas"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Instituição Ministrante
              </Label>
              <Input
                value={courseForm.instituicao}
                onChange={(e) => setCourseForm({ ...courseForm, instituicao: e.target.value })}
                placeholder="Ex: SENAI / Intelbras ITEC"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data Conclusão *</Label>
                <Input
                  type="date"
                  value={courseForm.data_conclusao}
                  onChange={(e) => setCourseForm({ ...courseForm, data_conclusao: e.target.value })}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Validade</Label>
                <Input
                  type="date"
                  value={courseForm.data_validade}
                  onChange={(e) => setCourseForm({ ...courseForm, data_validade: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCourseDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Curso
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
