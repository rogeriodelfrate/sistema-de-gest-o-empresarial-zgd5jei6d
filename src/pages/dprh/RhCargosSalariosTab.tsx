import React, { useState, useEffect } from 'react'
import { Briefcase, Plus, Trash2, DollarSign, Edit2, Search, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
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
import { RhJobPositionModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'

interface RhCargosSalariosTabProps {
  canManage: boolean
}

export function RhCargosSalariosTab({ canManage }: RhCargosSalariosTabProps) {
  const { toast } = useToast()
  const [positions, setPositions] = useState<RhJobPositionModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showDialog, setShowDialog] = useState(false)
  const [editingPosition, setEditingPosition] = useState<RhJobPositionModel | null>(null)
  const [saving, setSaving] = useState(false)

  // Form states
  const [titulo, setTitulo] = useState('')
  const [departamento, setDepartamento] = useState('')
  const [nivel, setNivel] = useState('')
  const [cbo, setCbo] = useState('')
  const [salarioPiso, setSalarioPiso] = useState('')
  const [salarioTeto, setSalarioTeto] = useState('')
  const [descricaoPerfil, setDescricaoPerfil] = useState('')
  const [requisitos, setRequisitos] = useState('')
  const [competencias, setCompetencias] = useState('')

  const loadPositions = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('rh_job_positions').getFullList<RhJobPositionModel>({
        sort: 'departamento,titulo',
      })
      setPositions(records)
    } catch (err) {
      console.error('Erro ao carregar cargos:', err)
      toast({
        title: 'Erro ao carregar cargos',
        description: 'Não foi possível carregar a tabela salarial.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPositions()
  }, [])

  const handleOpenCreate = () => {
    setEditingPosition(null)
    setTitulo('')
    setDepartamento('Operações Técnicas')
    setNivel('Pleno')
    setCbo('')
    setSalarioPiso('')
    setSalarioTeto('')
    setDescricaoPerfil('')
    setRequisitos('')
    setCompetencias('')
    setShowDialog(true)
  }

  const handleOpenEdit = (pos: RhJobPositionModel) => {
    setEditingPosition(pos)
    setTitulo(pos.titulo)
    setDepartamento(pos.departamento || '')
    setNivel(pos.nivel || '')
    setCbo(pos.cbo || '')
    setSalarioPiso(pos.salario_piso ? String(pos.salario_piso) : '')
    setSalarioTeto(pos.salario_teto ? String(pos.salario_teto) : '')
    setDescricaoPerfil(pos.descricao_perfil || '')
    setRequisitos(pos.requisitos_qualificacao || '')
    setCompetencias(pos.competencias_esperadas || '')
    setShowDialog(true)
  }

  const handleSavePosition = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!titulo.trim()) {
      toast({
        title: 'Título obrigatório',
        description: 'Informe o nome do cargo ou função.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const payload: Partial<RhJobPositionModel> = {
        titulo: titulo.trim(),
        departamento: departamento.trim() || undefined,
        nivel: nivel.trim() || undefined,
        cbo: cbo.trim() || undefined,
        salario_piso: salarioPiso ? Number(salarioPiso) : undefined,
        salario_teto: salarioTeto ? Number(salarioTeto) : undefined,
        descricao_perfil: descricaoPerfil.trim() || undefined,
        requisitos_qualificacao: requisitos.trim() || undefined,
        competencias_esperadas: competencias.trim() || undefined,
        ativo: true,
      }

      if (editingPosition) {
        await pb.collection('rh_job_positions').update(editingPosition.id, payload)
        toast({
          title: 'Cargo atualizado',
          description: 'Perfil e faixa salarial atualizados com sucesso.',
        })
      } else {
        await pb.collection('rh_job_positions').create(payload)
        toast({
          title: 'Cargo criado com sucesso',
          description: 'Novo perfil incluído no plano de cargos e salários.',
        })
      }

      setShowDialog(false)
      loadPositions()
    } catch (err) {
      console.error('Erro ao salvar cargo:', err)
      toast({
        title: 'Erro ao salvar',
        description: 'Falha ao gravar os dados do cargo.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeletePosition = async (id: string) => {
    if (!confirm('Deseja excluir este cargo da tabela salarial?')) return
    try {
      await pb.collection('rh_job_positions').delete(id)
      toast({
        title: 'Cargo excluído',
        description: 'Registro removido com sucesso.',
      })
      loadPositions()
    } catch (err) {
      console.error('Erro ao excluir cargo:', err)
    }
  }

  const filteredPositions = positions.filter((p) => {
    return (
      !search.trim() ||
      p.titulo.toLowerCase().includes(search.toLowerCase()) ||
      (p.departamento && p.departamento.toLowerCase().includes(search.toLowerCase())) ||
      (p.cbo && p.cbo.includes(search))
    )
  })

  return (
    <div className="space-y-4">
      {/* Topo com ações e pesquisa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar por título do cargo, CBO, departamento..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={handleOpenCreate}
            size="sm"
            className="h-9 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Novo Cargo / Faixa Salarial
          </Button>
        )}
      </div>

      {/* Grid de Cargos */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando cargos e salários...
        </div>
      ) : filteredPositions.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <Briefcase className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum cargo cadastrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Cadastre os cargos, requisitos de contratação e faixas salariais para orientar novas
            admissões e promoções.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPositions.map((pos) => (
            <div
              key={pos.id}
              className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                      {pos.departamento || 'Geral'}
                    </span>
                    <h4 className="font-bold text-slate-900 text-sm mt-0.5">{pos.titulo}</h4>
                    <div className="flex items-center gap-1.5 mt-1">
                      {pos.nivel && (
                        <Badge variant="outline" className="text-[10px] bg-slate-50">
                          {pos.nivel}
                        </Badge>
                      )}
                      {pos.cbo && (
                        <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1 py-0.2 rounded border border-slate-200">
                          CBO: {pos.cbo}
                        </span>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(pos)}
                        className="h-7 w-7 p-0 text-slate-400 hover:text-teal-700"
                        title="Editar cargo"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeletePosition(pos.id)}
                        className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                        title="Excluir cargo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Faixa Salarial */}
                <div className="p-2.5 rounded-lg bg-teal-50/60 border border-teal-100 text-xs flex items-center justify-between">
                  <span className="text-teal-900 font-semibold flex items-center gap-1">
                    <DollarSign className="h-3.5 w-3.5 text-teal-700" />
                    Faixa Salarial:
                  </span>
                  <span className="font-mono font-bold text-teal-950">
                    {pos.salario_piso ? formatCurrency(pos.salario_piso) : 'R$ —'} a{' '}
                    {pos.salario_teto ? formatCurrency(pos.salario_teto) : 'R$ —'}
                  </span>
                </div>

                {pos.descricao_perfil && (
                  <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <span className="font-semibold text-slate-700 block mb-0.5">Descrição:</span>
                    {pos.descricao_perfil}
                  </div>
                )}

                {pos.requisitos_qualificacao && (
                  <div className="text-[11px] text-slate-600">
                    <span className="text-slate-400 font-normal">Requisitos: </span>
                    <span>{pos.requisitos_qualificacao}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Cadastro / Edição de Cargo */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-teal-600" />
              {editingPosition ? 'Editar Cargo & Salário' : 'Novo Perfil de Cargo & Faixa Salarial'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Estruture as funções da RD Engenharia com piso, teto e atribuições esperadas.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSavePosition} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Título do Cargo *</Label>
              <Input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Técnico de CFTV e Alarmes"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Departamento / Setor</Label>
                <Input
                  value={departamento}
                  onChange={(e) => setDepartamento(e.target.value)}
                  placeholder="Ex: Operações Técnicas, Comercial..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nível / Grau</Label>
                <Input
                  value={nivel}
                  onChange={(e) => setNivel(e.target.value)}
                  placeholder="Ex: Júnior, Pleno, Sênior, Líder..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CBO (Ocupação)</Label>
                <Input
                  value={cbo}
                  onChange={(e) => setCbo(e.target.value)}
                  placeholder="Ex: 3132-20"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Salário Piso (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={salarioPiso}
                  onChange={(e) => setSalarioPiso(e.target.value)}
                  placeholder="Ex: 2500.00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Salário Teto (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={salarioTeto}
                  onChange={(e) => setSalarioTeto(e.target.value)}
                  placeholder="Ex: 3800.00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Descrição do Perfil</Label>
                <Textarea
                  rows={2}
                  value={descricaoPerfil}
                  onChange={(e) => setDescricaoPerfil(e.target.value)}
                  placeholder="Principais responsabilidades e atribuições no dia a dia..."
                  className="text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Requisitos de Qualificação
                </Label>
                <Input
                  value={requisitos}
                  onChange={(e) => setRequisitos(e.target.value)}
                  placeholder="Ex: CNH B ativa, NR-10 e NR-35 válidas, experiência comprovada..."
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDialog(false)}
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
                {saving ? 'Gravando...' : 'Salvar Cargo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
