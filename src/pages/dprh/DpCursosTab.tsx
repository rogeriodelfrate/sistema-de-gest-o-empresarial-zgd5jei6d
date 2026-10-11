import React, { useState, useEffect } from 'react'
import {
  GraduationCap,
  Plus,
  Trash2,
  ExternalLink,
  Award,
  Clock,
  AlertTriangle,
  Search,
  CheckCircle2,
} from 'lucide-react'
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
import { EmployeeModel, EmployeeCourseModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'

const CURSOS_SUGESTOES = [
  'NR-10 — Segurança em Instalações e Serviços em Eletricidade',
  'NR-35 — Trabalho em Altura',
  'NR-18 — Condições de Segurança e Saúde no Trabalho na Indústria da Construção',
  'NR-06 — Equipamentos de Proteção Individual (EPI)',
  'CFTV IP e Redes de Comunicação de Segurança',
  'Configuração de Centrais de Alarme e Incêndio',
  'Controle de Acesso e Biometria Facial',
  'Direção Defensiva e Segurança no Trânsito',
  'Primeiros Socorros no Ambiente de Trabalho',
]

interface DpCursosTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  currentEmployeeId?: string
}

export function DpCursosTab({ employees, canManage, currentEmployeeId }: DpCursosTabProps) {
  const { toast } = useToast()
  const [courses, setCourses] = useState<EmployeeCourseModel[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(currentEmployeeId || 'todos')
  const [search, setSearch] = useState('')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states
  const [funcionarioId, setFuncionarioId] = useState<string>(currentEmployeeId || '')
  const [nomeCurso, setNomeCurso] = useState('')
  const [instituicao, setInstituicao] = useState('')
  const [cargaHoraria, setCargaHoraria] = useState('')
  const [dataInicio, setDataInicio] = useState('')
  const [dataConclusao, setDataConclusao] = useState('')
  const [dataValidade, setDataValidade] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  const loadCourses = async () => {
    setLoading(true)
    try {
      let filter = ''
      if (selectedEmployeeId && selectedEmployeeId !== 'todos') {
        filter = `funcionario = "${selectedEmployeeId}"`
      }
      const records = await pb.collection('employee_courses').getFullList<EmployeeCourseModel>({
        filter,
        sort: '-data_conclusao',
        expand: 'funcionario',
      })
      setCourses(records)
    } catch (err) {
      console.error('Erro ao carregar cursos:', err)
      toast({
        title: 'Erro ao carregar cursos',
        description: 'Não foi possível carregar a listagem de treinamentos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCourses()
  }, [selectedEmployeeId])

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!funcionarioId) {
      toast({
        title: 'Colaborador obrigatório',
        description: 'Selecione a qual colaborador o curso pertence.',
        variant: 'destructive',
      })
      return
    }
    if (!nomeCurso.trim()) {
      toast({
        title: 'Nome do curso obrigatório',
        description: 'Informe o título do treinamento ou curso.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const formData = new FormData()
      formData.append('funcionario', funcionarioId)
      formData.append('nome_curso', nomeCurso.trim())
      if (instituicao) formData.append('instituicao', instituicao.trim())
      if (cargaHoraria) formData.append('carga_horaria_horas', cargaHoraria)
      if (dataInicio) formData.append('data_inicio', dataInicio)
      if (dataConclusao) formData.append('data_conclusao', dataConclusao)
      if (dataValidade) formData.append('data_validade', dataValidade)
      if (observacoes) formData.append('observacoes', observacoes.trim())
      if (selectedFile) formData.append('certificado_arquivo', selectedFile)

      await pb.collection('employee_courses').create(formData)

      toast({
        title: 'Curso registrado com sucesso',
        description: 'O certificado e histórico de capacitação foram salvos.',
      })

      setNomeCurso('')
      setInstituicao('')
      setCargaHoraria('')
      setDataInicio('')
      setDataConclusao('')
      setDataValidade('')
      setObservacoes('')
      setSelectedFile(null)
      setShowAddDialog(false)
      loadCourses()
    } catch (err) {
      console.error('Erro ao salvar curso:', err)
      toast({
        title: 'Erro ao salvar',
        description: 'Falha ao registrar o curso no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCourse = async (id: string) => {
    if (!confirm('Deseja excluir este curso/treinamento?')) return
    try {
      await pb.collection('employee_courses').delete(id)
      toast({
        title: 'Curso excluído',
        description: 'O registro foi removido com sucesso.',
      })
      loadCourses()
    } catch (err) {
      console.error('Erro ao deletar curso:', err)
    }
  }

  const getFileUrl = (item: EmployeeCourseModel) => {
    if (!item.certificado_arquivo) return null
    return pb.files.getURL(item, item.certificado_arquivo)
  }

  const filteredCourses = courses.filter((c) => {
    const empNome = c.expand?.funcionario?.nome || ''
    return (
      !search.trim() ||
      c.nome_curso.toLowerCase().includes(search.toLowerCase()) ||
      (c.instituicao && c.instituicao.toLowerCase().includes(search.toLowerCase())) ||
      empNome.toLowerCase().includes(search.toLowerCase())
    )
  })

  return (
    <div className="space-y-4">
      {/* Barra de ações e filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar treinamento, NR, instituição..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-56">
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filtrar por Colaborador" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Colaboradores</SelectItem>
                {employees.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={() => setShowAddDialog(true)}
            size="sm"
            className="h-9 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Registrar Curso / NR
          </Button>
        )}
      </div>

      {/* Grid de Cursos */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando histórico de treinamentos...
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <GraduationCap className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum curso cadastrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {canManage
              ? 'Cadastre certificações como NR-10, NR-35, CFTV, direção defensiva ou cursos técnicos com data de validade para controle.'
              : 'Nenhum treinamento registrado até o momento.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCourses.map((item) => {
            const fileUrl = getFileUrl(item)
            const empNome = item.expand?.funcionario?.nome || 'Colaborador não identificado'

            let isVencido = false
            let isVencendo = false
            let diasRestantes: number | null = null

            if (item.data_validade) {
              const valDate = new Date(item.data_validade.split('T')[0] + 'T00:00:00').getTime()
              const today = new Date().setHours(0, 0, 0, 0)
              diasRestantes = Math.ceil((valDate - today) / (1000 * 60 * 60 * 24))
              if (diasRestantes < 0) {
                isVencido = true
              } else if (diasRestantes <= 60) {
                isVencendo = true
              }
            }

            return (
              <div
                key={item.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                  isVencido
                    ? 'bg-rose-50/60 border-rose-300'
                    : isVencendo
                      ? 'bg-amber-50/60 border-amber-300'
                      : 'bg-white border-slate-200 shadow-2xs hover:shadow-xs'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                        {empNome}
                      </span>
                      <h4 className="font-bold text-slate-900 text-sm mt-0.5">{item.nome_curso}</h4>
                      {item.instituicao && (
                        <p className="text-xs text-slate-500 font-medium">
                          Instituição: {item.instituicao}
                        </p>
                      )}
                    </div>

                    {isVencido ? (
                      <Badge className="bg-rose-600 text-white text-[10px] shrink-0 font-bold flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Reciclagem Vencida
                      </Badge>
                    ) : isVencendo ? (
                      <Badge className="bg-amber-600 text-white text-[10px] shrink-0 font-bold flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Vence em {diasRestantes}d
                      </Badge>
                    ) : item.data_validade ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]"
                      >
                        Válido
                      </Badge>
                    ) : null}
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-1 bg-slate-50/80 p-2.5 rounded-lg border border-slate-100">
                    {item.carga_horaria_horas && (
                      <div>
                        <span className="text-slate-400">Carga Horária: </span>
                        <strong className="text-slate-800">{item.carga_horaria_horas} horas</strong>
                      </div>
                    )}
                    {item.data_conclusao && (
                      <div>
                        <span className="text-slate-400">Conclusão: </span>
                        <span>{formatDate(item.data_conclusao)}</span>
                      </div>
                    )}
                    {item.data_validade && (
                      <div>
                        <span className="text-slate-400">Validade / Reciclagem: </span>
                        <strong
                          className={
                            isVencido
                              ? 'text-rose-700 underline'
                              : isVencendo
                                ? 'text-amber-800'
                                : 'text-slate-800'
                          }
                        >
                          {formatDate(item.data_validade)}
                        </strong>
                      </div>
                    )}
                    {item.observacoes && (
                      <div className="italic text-slate-500 pt-0.5 border-t border-slate-200/50">
                        {item.observacoes}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between">
                  {fileUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      className="h-8 px-2.5 text-xs text-teal-800 border-teal-200 hover:bg-teal-50"
                    >
                      <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5 mr-1" />
                        Ver Certificado
                      </a>
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">
                      Sem certificado anexado
                    </span>
                  )}

                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteCourse(item.id)}
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                      title="Excluir curso"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de cadastro de curso */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-5 w-5 text-teal-600" />
              Registrar Curso ou Treinamento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastre treinamentos regulamentares (NRs) e certificações técnicas com controle de
              reciclagem.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCourse} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Colaborador *</Label>
              <Select value={funcionarioId} onValueChange={setFuncionarioId} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.nome} ({emp.cargo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Curso / NR *</Label>
              <Input
                value={nomeCurso}
                onChange={(e) => setNomeCurso(e.target.value)}
                placeholder="Ex: NR-35 Trabalho em Altura"
                required
                className="h-9 text-xs"
              />
              <div className="flex flex-wrap gap-1 mt-1">
                {CURSOS_SUGESTOES.slice(0, 4).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setNomeCurso(sug)}
                    className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                  >
                    + {sug.split('—')[0].trim()}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Instituição / Escola</Label>
                <Input
                  value={instituicao}
                  onChange={(e) => setInstituicao(e.target.value)}
                  placeholder="Ex: SENAI, Falcão Bauer..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Carga Horária (Horas)
                </Label>
                <Input
                  type="number"
                  value={cargaHoraria}
                  onChange={(e) => setCargaHoraria(e.target.value)}
                  placeholder="Ex: 8, 16, 40"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Conclusão</Label>
                <Input
                  type="date"
                  value={dataConclusao}
                  onChange={(e) => setDataConclusao(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Validade (Reciclagem)
                </Label>
                <Input
                  type="date"
                  value={dataValidade}
                  onChange={(e) => setDataValidade(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Arquivo do Certificado (PDF ou Imagem)
                </Label>
                <Input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="h-9 text-xs file:text-xs file:bg-slate-100 file:border-0 file:rounded-md file:px-2 file:py-1"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Observações</Label>
                <Textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Conteúdo programático, nota ou detalhes..."
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddDialog(false)}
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
                {saving ? 'Gravando...' : 'Salvar Treinamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
