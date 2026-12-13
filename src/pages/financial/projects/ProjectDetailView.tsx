import React, { useState, useEffect, useMemo } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  getProjectById,
  listProjectCostEntries,
  calculateProjectSummary,
  deleteCostEntry,
  concluirProjeto,
  reativarProjeto,
  ProjectSummary,
} from '@/services/projectCostService'
import { ProjectModel, ProjectCostEntryModel, ProjectCostType } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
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
import { Progress } from '@/components/ui/progress'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { ProjectFormDialog } from './ProjectFormDialog'
import { CostEntryDialog } from './CostEntryDialog'
import {
  ArrowLeft,
  Building2,
  Calendar,
  DollarSign,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle,
  Plus,
  Receipt,
  Users,
  Layers,
  Edit2,
  Trash2,
  Search,
  ExternalLink,
  ShieldCheck,
  FileText,
  Wrench,
  PieChart,
  CheckCircle2,
  RotateCcw,
  Lock,
} from 'lucide-react'

export function ProjectDetailView() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { hasPermission, isGestor } = useAuth()
  const { toast } = useToast()

  const [project, setProject] = useState<ProjectModel | null>(null)
  const [entries, setEntries] = useState<ProjectCostEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros de Lançamentos
  const [search, setSearch] = useState('')
  const [tipoFilter, setTipoFilter] = useState<string>('todos')
  const [categoriaFilter, setCategoriaFilter] = useState<string>('todos')

  // Modais
  const [editProjectOpen, setEditProjectOpen] = useState(false)
  const [costModalOpen, setCostModalOpen] = useState(false)
  const [costModalType, setCostModalType] = useState<ProjectCostType>('material_nf')
  const [entryToEdit, setEntryToEdit] = useState<ProjectCostEntryModel | null>(null)
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null)
  const [confirmConcluirOpen, setConfirmConcluirOpen] = useState(false)
  const [concluindo, setConcluindo] = useState(false)
  const [reativando, setReativando] = useState(false)

  const isConcluido = project?.status === 'concluido'
  // Projeto concluído = somente leitura total (nenhuma edição de campos, lançamentos ou alocações)
  const podeEditar = hasPermission('financeiro', 'editar') && !isConcluido
  const podeIncluir = hasPermission('financeiro', 'incluir') && !isConcluido
  const podeExcluir = hasPermission('financeiro', 'excluir') && !isConcluido

  const handleConcluirProjeto = async () => {
    if (!project) return
    setConcluindo(true)
    try {
      await concluirProjeto(project.id)
      toast({
        title: 'Projeto concluído!',
        description: 'O projeto está agora em modo somente leitura. Um gestor pode reativá-lo.',
      })
      setConfirmConcluirOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Não foi possível concluir o projeto',
        description: err?.response?.message || err?.message,
        variant: 'destructive',
      })
    } finally {
      setConcluindo(false)
    }
  }

  const handleReativarProjeto = async () => {
    if (!project) return
    setReativando(true)
    try {
      await reativarProjeto(project.id)
      toast({
        title: 'Projeto reativado!',
        description: 'O projeto voltou para "Em Andamento" e as edições foram liberadas.',
      })
      loadData()
    } catch (err: any) {
      toast({
        title: 'Não foi possível reativar o projeto',
        description: err?.response?.message || err?.message,
        variant: 'destructive',
      })
    } finally {
      setReativando(false)
    }
  }

  const loadData = async () => {
    if (!id) return
    setLoading(true)
    try {
      const [projData, entriesData] = await Promise.all([
        getProjectById(id),
        listProjectCostEntries(id),
      ])
      setProject(projData)
      setEntries(entriesData)
    } catch (err: any) {
      console.error('Erro ao carregar projeto:', err)
      toast({
        title: 'Projeto não encontrado',
        description: 'Não foi possível carregar os dados deste projeto.',
        variant: 'destructive',
      })
      navigate('/financeiro/projetos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [id])

  // Cálculo consolidado de indicadores
  const summary: ProjectSummary | null = useMemo(() => {
    if (!project) return null
    return calculateProjectSummary(project, entries)
  }, [project, entries])

  // Agrupamento de custos por categoria
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>()
    entries.forEach((e) => {
      const cat = e.categoria || 'Geral'
      map.set(cat, (map.get(cat) || 0) + (Number(e.valor) || 0))
    })
    return Array.from(map.entries())
      .map(([cat, val]) => ({
        categoria: cat,
        valor: val,
        percentual:
          summary && summary.custoTotalApontado > 0 ? (val / summary.custoTotalApontado) * 100 : 0,
      }))
      .sort((a, b) => b.valor - a.valor)
  }, [entries, summary])

  // Filtragem da tabela de lançamentos
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      const matchSearch =
        e.descricao.toLowerCase().includes(search.toLowerCase()) ||
        (e.categoria || '').toLowerCase().includes(search.toLowerCase()) ||
        (e.item_nf_descricao || '').toLowerCase().includes(search.toLowerCase()) ||
        (e.expand?.funcionario?.nome || '').toLowerCase().includes(search.toLowerCase())
      const matchTipo = tipoFilter === 'todos' || e.tipo === tipoFilter
      const matchCat = categoriaFilter === 'todos' || e.categoria === categoriaFilter
      return matchSearch && matchTipo && matchCat
    })
  }, [entries, search, tipoFilter, categoriaFilter])

  const handleDeleteEntry = async () => {
    if (!deleteEntryId) return
    try {
      await deleteCostEntry(deleteEntryId)
      toast({ title: 'Apontamento excluído com sucesso!' })
      setDeleteEntryId(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir apontamento',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const openNewCostModal = (type: ProjectCostType) => {
    setEntryToEdit(null)
    setCostModalType(type)
    setCostModalOpen(true)
  }

  const openEditCostModal = (entry: ProjectCostEntryModel) => {
    setEntryToEdit(entry)
    setCostModalType(entry.tipo)
    setCostModalOpen(true)
  }

  if (loading || !project || !summary) {
    return (
      <div className="p-8 text-center text-slate-400 text-xs">
        Carregando informações do projeto...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/financeiro/projetos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                {project.codigo || 'PRJ'}
              </span>
              {(project.origem === 'Proposta' || project.proposta) && (
                <Badge
                  variant="outline"
                  className="bg-blue-50 text-blue-800 border-blue-300 text-xs px-2 py-0.5 font-semibold"
                  title="Projeto originado de proposta comercial aprovada"
                >
                  Origem: Proposta
                </Badge>
              )}
              <h2 className="text-xl font-bold tracking-tight text-slate-900">{project.nome}</h2>
              <Badge
                className={
                  project.status === 'concluido'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : project.status === 'em_andamento'
                      ? 'bg-sky-100 text-sky-800 border-sky-300'
                      : project.status === 'cancelado'
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : 'bg-amber-100 text-amber-800 border-amber-300'
                }
              >
                {project.status === 'planejamento'
                  ? 'Planejamento'
                  : project.status === 'em_andamento'
                    ? 'Em Andamento'
                    : project.status === 'concluido'
                      ? 'Concluído'
                      : 'Cancelado'}
              </Badge>
              {project.status === 'concluido' && (
                <span className="text-[11px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200 font-medium">
                  Atendimento em Garantia Ativo
                </span>
              )}
              {isConcluido && (
                <span className="text-[11px] text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-300 font-medium flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Somente leitura
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cliente:{' '}
              <strong className="text-slate-800">
                {project.expand?.cliente?.nome_razao || 'Não informado'}
              </strong>{' '}
              {project.descricao ? `— ${project.descricao}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isConcluido && isGestor && !reativando && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleReativarProjeto}
              disabled={reativando}
              className="text-xs border-emerald-600 text-emerald-700 hover:bg-emerald-50"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              {reativando ? 'Reativando...' : 'Reativar Projeto'}
            </Button>
          )}
          {isConcluido && isGestor && reativando && (
            <Button
              variant="outline"
              size="sm"
              disabled
              className="text-xs border-emerald-600 text-emerald-700"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1 animate-spin" /> Reativando...
            </Button>
          )}

          {podeEditar && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditProjectOpen(true)}
              className="text-xs border-slate-300"
            >
              <Edit2 className="h-3.5 w-3.5 mr-1" /> Editar Dados do Projeto
            </Button>
          )}

          {!isConcluido && podeIncluir && (
            <Button
              size="sm"
              onClick={() => setConfirmConcluirOpen(true)}
              disabled={concluindo}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
              title="Marca o projeto como Concluído e o coloca em modo somente leitura"
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Concluir Projeto
            </Button>
          )}

          {podeIncluir && (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                onClick={() => openNewCostModal('material_nf')}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                <Receipt className="h-3.5 w-3.5 mr-1.5" /> + Material de NF
              </Button>
              <Button
                size="sm"
                onClick={() => openNewCostModal('mao_de_obra')}
                className="bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium"
              >
                <Users className="h-3.5 w-3.5 mr-1.5" /> + Mão de Obra
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openNewCostModal('outro_direto')}
                className="text-xs border-slate-300"
              >
                <Layers className="h-3.5 w-3.5 mr-1" /> + Outro Custo
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CARD PRINCIPAL: EXPECTATIVA VS REALIZADO & INDICADOR DE STATUS */}
      {/* ========================================================================= */}
      <Card
        className={`border-2 shadow-sm ${
          summary.statusConsumo === 'estourado'
            ? 'border-rose-400 bg-rose-50/20'
            : summary.statusConsumo === 'atencao'
              ? 'border-amber-400 bg-amber-50/20'
              : 'border-emerald-300 bg-white'
        }`}
      >
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Acompanhamento do Orçamento &amp; Expectativa de Custo
              </span>
              <div className="flex items-center gap-2 mt-1">
                {summary.statusConsumo === 'estourado' ? (
                  <Badge className="bg-rose-600 text-white text-xs px-2 py-0.5 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    ACIMA DO ORÇAMENTO ({summary.percentualConsumoOrcamento.toFixed(1)}%)
                  </Badge>
                ) : summary.statusConsumo === 'atencao' ? (
                  <Badge className="bg-amber-500 text-slate-900 text-xs px-2 py-0.5 flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    ALERTA: PRÓXIMO DO LIMITE ({summary.percentualConsumoOrcamento.toFixed(1)}%)
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-600 text-white text-xs px-2 py-0.5 flex items-center gap-1">
                    <CheckCircle className="h-3.5 w-3.5" />
                    DENTRO DA EXPECTATIVA ({summary.percentualConsumoOrcamento.toFixed(1)}%)
                  </Badge>
                )}
                <span className="text-xs text-slate-600">
                  {summary.orcamentoPrevisto > 0
                    ? `Custo apontado de ${formatCurrency(summary.custoTotalApontado)} sobre expectativa de ${formatCurrency(summary.orcamentoPrevisto)}`
                    : 'Sem expectativa orçada definida no cadastro do projeto.'}
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className="text-[11px] text-slate-400">Saldo Restante do Orçamento</span>
              <div
                className={`text-xl font-bold font-mono ${
                  summary.saldoOrcamento < 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {formatCurrency(summary.saldoOrcamento)}
              </div>
            </div>
          </div>

          {/* Barra de Consumo Visual */}
          {summary.orcamentoPrevisto > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-500">
                <span>0%</span>
                <span className="font-semibold text-amber-700">80% (Alerta de Atenção)</span>
                <span className="font-semibold text-rose-700">100% (Teto Orçado)</span>
                <span>{Math.max(100, Math.round(summary.percentualConsumoOrcamento))}%</span>
              </div>
              <div className="relative w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all rounded-full ${
                    summary.statusConsumo === 'estourado'
                      ? 'bg-rose-600'
                      : summary.statusConsumo === 'atencao'
                        ? 'bg-amber-500'
                        : 'bg-teal-600'
                  }`}
                  style={{ width: `${Math.min(100, summary.percentualConsumoOrcamento)}%` }}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* 4 CARDS RESUMO: ORÇADO, APONTADO, RECEITA E RESULTADO / MARGEM */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Custo Estimado (Previsto)</span>
              {project.origem === 'Proposta' && (
                <span className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-mono font-bold">
                  Proposta
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrency(summary.orcamentoPrevisto)}
            </div>
            <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
              <div>
                Materiais previstos:{' '}
                <strong className="text-slate-800 font-mono">
                  {formatCurrency(summary.orcamentoMateriaisPrevisto)}
                </strong>
              </div>
              <div>
                Equipe padrão ({summary.prazoDiasPrevisto > 0 ? summary.prazoDiasPrevisto : 1}d × R$
                206,67):{' '}
                <strong className="text-slate-800 font-mono">
                  {formatCurrency(summary.orcamentoMoPrevisto)}
                </strong>
              </div>
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              Teto planejado de despesas
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
              Custo Total Apontado (Real)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-700 font-mono">
              {formatCurrency(summary.custoTotalApontado)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Materiais: {formatCurrency(summary.custoMateriais)} | MO:{' '}
              {formatCurrency(summary.custoMaoDeObra)}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
              Valor Contratado / Receita
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700 font-mono">
              {formatCurrency(summary.valorContratado)}
            </div>
            <span className="text-[11px] text-slate-400">
              {project.expand?.proposta
                ? `Proposta ${project.expand.proposta.numero}`
                : 'Contrato direto'}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
              Resultado &amp; Margem
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                summary.resultadoProjetado >= 0 ? 'text-teal-800' : 'text-rose-700'
              }`}
            >
              {formatCurrency(summary.resultadoProjetado)}
            </div>
            <div className="text-[11px] font-semibold text-teal-700 mt-0.5">
              Margem:{' '}
              {summary.valorContratado > 0
                ? `${summary.margemLucroPercentual.toFixed(1)}%`
                : 'N/A (sem receita cadastrada)'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ========================================================================= */}
      {/* SEÇÃO 2 COLUNAS: DETALHAMENTO POR CATEGORIA & VÍNCULOS TÉCNICOS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Detalhamento por Categoria */}
        <Card className="border-slate-200 lg:col-span-2 shadow-2xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-xs font-bold text-slate-800 uppercase flex items-center gap-1.5">
              <PieChart className="h-4 w-4 text-teal-700" /> Detalhamento de Custos por Categoria
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            {categoryBreakdown.length > 0 ? (
              <div className="space-y-2.5">
                {categoryBreakdown.map((item, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-800">{item.categoria}</span>
                      <span className="font-mono text-slate-700">
                        {formatCurrency(item.valor)} ({item.percentual.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full"
                        style={{ width: `${Math.min(100, item.percentual)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">
                Nenhum custo apontado ainda neste projeto.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Metadados e Vínculos Técnicos */}
        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-xs font-bold text-slate-800 uppercase flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-teal-700" /> Dados Operacionais
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Gestor Responsável:</span>
              <strong className="text-slate-800">
                {project.expand?.responsavel?.name ||
                  project.expand?.responsavel?.email ||
                  'Não definido'}
              </strong>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Proposta Comercial:</span>
              {project.expand?.proposta ? (
                <div className="flex items-center gap-1 text-teal-700 font-semibold">
                  <FileText className="h-3.5 w-3.5" />
                  <span>{project.expand.proposta.numero}</span>
                </div>
              ) : (
                <span className="text-slate-500">Nenhuma proposta vinculada</span>
              )}
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Ordem de Serviço:</span>
              {project.expand?.ordem_servico ? (
                <div className="flex items-center gap-1 text-teal-700 font-semibold">
                  <Wrench className="h-3.5 w-3.5" />
                  <span>OS #{project.expand.ordem_servico.numero}</span>
                </div>
              ) : (
                <span className="text-slate-500">Nenhuma OS vinculada</span>
              )}
            </div>

            <div className="space-y-1 pt-1 border-t border-slate-100">
              <span className="text-[11px] text-slate-400 block">Cronograma Previsto:</span>
              <span className="text-slate-700">
                {project.data_inicio_prevista
                  ? formatDate(project.data_inicio_prevista)
                  : 'Sem início'}{' '}
                até{' '}
                {project.data_fim_prevista ? formatDate(project.data_fim_prevista) : 'Sem término'}
              </span>
            </div>

            {project.observacoes && (
              <div className="space-y-1 pt-1 border-t border-slate-100">
                <span className="text-[11px] text-slate-400 block">Observações:</span>
                <p className="text-slate-600 text-[11px] italic">{project.observacoes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ========================================================================= */}
      {/* TABELA DE APONTAMENTOS DE CUSTOS REALIZADOS */}
      {/* ========================================================================= */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <span>Histórico de Lançamentos de Custos Apontados</span>
                <Badge variant="outline" className="font-mono text-xs">
                  {filteredEntries.length} lançamentos
                </Badge>
              </CardTitle>
              <p className="text-xs text-slate-500">
                Materiais de NF, mão de obra e custos diretos computados no resultado individual.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Buscar apontamento..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <select
                value={tipoFilter}
                onChange={(e) => setTipoFilter(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="todos">Todos os Tipos</option>
                <option value="material_nf">Material de NF</option>
                <option value="mao_de_obra">Mão de Obra</option>
                <option value="outro_direto">Outros Custos</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Tipo / Via</th>
                  <th className="px-4 py-3">Descrição &amp; Detalhes</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Alocação / Quantidade</th>
                  <th className="px-4 py-3 text-right">Valor (R$)</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {formatDate(e.data)}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {e.tipo === 'material_nf' ? (
                        <Badge className="bg-teal-100 text-teal-800 border-teal-200 text-[10px] flex items-center gap-1 w-fit">
                          <Receipt className="h-3 w-3" /> Material NF
                        </Badge>
                      ) : e.tipo === 'mao_de_obra' ? (
                        <Badge className="bg-sky-100 text-sky-800 border-sky-200 text-[10px] flex items-center gap-1 w-fit">
                          <Users className="h-3 w-3" /> Mão de Obra
                        </Badge>
                      ) : (
                        <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-[10px] flex items-center gap-1 w-fit">
                          <Layers className="h-3 w-3" /> Custo Direto
                        </Badge>
                      )}
                    </td>

                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div>{e.descricao}</div>
                      {e.tipo === 'material_nf' && e.expand?.nota_fiscal && (
                        <div className="text-[11px] text-teal-700 font-mono mt-0.5">
                          Nota Fiscal #{e.expand.nota_fiscal.numero_nota} (
                          {e.expand.nota_fiscal.emitente_nome})
                        </div>
                      )}
                      {e.tipo === 'mao_de_obra' && (
                        <div className="mt-1 space-y-0.5">
                          {e.equipe_json &&
                          Array.isArray(e.equipe_json) &&
                          e.equipe_json.length > 0 ? (
                            <div className="text-[11px] text-slate-600">
                              <span className="font-semibold text-teal-800">
                                Equipe ({e.equipe_json.length} colaborador
                                {e.equipe_json.length > 1 ? 'es' : ''}):
                              </span>{' '}
                              {e.equipe_json.map((m, idx) => (
                                <span
                                  key={idx}
                                  className="inline-block mr-2 text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200"
                                >
                                  {m.funcionarioNome} ({m.dias}d •{' '}
                                  {formatCurrency(m.custoTotalColaborador)})
                                </span>
                              ))}
                            </div>
                          ) : e.expand?.funcionario ? (
                            <div className="text-[11px] text-sky-700">
                              Colaborador: {e.expand.funcionario.nome} (
                              {e.expand.funcionario.cargo || 'Equipe'})
                            </div>
                          ) : null}

                          {e.custo_combustivel_total !== undefined &&
                            e.custo_combustivel_total !== null &&
                            Number(e.custo_combustivel_total) > 0 && (
                              <div className="text-[10px] text-amber-700">
                                Combustível alocado: {formatCurrency(e.custo_combustivel_total)}
                                {e.distancia_km_total
                                  ? ` (${e.distancia_km_total} km rodados)`
                                  : ''}
                              </div>
                            )}
                        </div>
                      )}
                      {e.observacoes && (
                        <div className="text-[11px] text-slate-400 italic mt-0.5">
                          Obs: {e.observacoes}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <Badge variant="outline" className="border-slate-200 text-slate-600">
                        {e.categoria || 'Geral'}
                      </Badge>
                    </td>

                    <td className="px-4 py-3 text-slate-600">
                      {e.tipo === 'material_nf' && e.quantidade_alocada ? (
                        <div>
                          <strong>{e.quantidade_alocada}</strong> {e.unidade_medida || 'un'}
                          {e.valor_unitario && (
                            <span className="text-[10px] text-slate-400 block font-mono">
                              Unit: {formatCurrency(e.valor_unitario)}
                            </span>
                          )}
                        </div>
                      ) : e.tipo === 'mao_de_obra' ? (
                        <div>
                          {e.equipe_json &&
                          Array.isArray(e.equipe_json) &&
                          e.equipe_json.length > 0 ? (
                            <div>
                              <strong>
                                {Math.round(
                                  e.equipe_json.reduce((acc, c) => acc + (c.dias || 0), 0) * 10,
                                ) / 10}{' '}
                                dia(s)
                              </strong>
                              <span className="text-[10px] text-teal-700 block font-mono">
                                {e.equipe_json.length} pessoa(s)
                              </span>
                            </div>
                          ) : e.quantidade_tempo ? (
                            <div>
                              <strong>{e.quantidade_tempo}</strong> {e.unidade_tempo || 'horas'}
                              {e.valor_taxa_tempo && (
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  Taxa: {formatCurrency(e.valor_taxa_tempo)}/
                                  {e.unidade_tempo === 'dias' ? 'dia' : 'h'}
                                </span>
                              )}
                            </div>
                          ) : (
                            '-'
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className="px-4 py-3 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(e.valor)}
                    </td>

                    <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                      {podeEditar && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditCostModal(e)}
                          className="h-7 w-7 text-slate-600 hover:text-teal-700"
                          title="Editar Apontamento"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {podeExcluir && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteEntryId(e.id)}
                          className="h-7 w-7 text-slate-400 hover:text-rose-600"
                          title="Excluir Apontamento"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}

                {filteredEntries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhum custo apontado encontrado para os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Edição de Dados do Projeto */}
      <ProjectFormDialog
        open={editProjectOpen}
        onOpenChange={setEditProjectOpen}
        projectToEdit={project}
        onSaved={() => loadData()}
      />

      {/* Modal de Apontamento de Custos */}
      <CostEntryDialog
        open={costModalOpen}
        onOpenChange={setCostModalOpen}
        project={project}
        entryToEdit={entryToEdit}
        initialType={costModalType}
        onSaved={() => loadData()}
      />

      {/* Confirmação de Exclusão de Apontamento */}
      <Dialog open={!!deleteEntryId} onOpenChange={(open) => !open && setDeleteEntryId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão de Apontamento</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            Deseja remover este apontamento de custo do projeto? O valor será estornado do resultado
            individual do projeto. A nota fiscal e o estoque não serão alterados.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteEntryId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDeleteEntry}>
              Excluir Apontamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de Conclusão do Projeto */}
      <AlertDialog
        open={confirmConcluirOpen}
        onOpenChange={(open) => {
          if (!open && !concluindo) setConfirmConcluirOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Concluir projeto?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-xs">
                <p>
                  O projeto será marcado como <strong>Concluído</strong> e ficará em{' '}
                  <strong>modo somente leitura</strong>: nenhum campo, lançamento de custo ou
                  alocação de nota poderá ser editado, incluído ou excluído.
                </p>
                <p>
                  Ele também deixará de aparecer no seletor de alocação de notas fiscais. Para
                  voltar a editar, um gestor precisará usar a opção{' '}
                  <strong>Reativar Projeto</strong>.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={concluindo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={concluindo}
              onClick={(e) => {
                e.preventDefault()
                handleConcluirProjeto()
              }}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {concluindo ? 'Concluindo...' : 'Concluir projeto'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
