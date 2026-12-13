import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  listProjects,
  listProjectCostEntries,
  calculateProjectSummary,
  deleteProject,
  ProjectSummary,
} from '@/services/projectCostService'
import { ProjectModel, ProjectStatus } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ProjectFormDialog } from './ProjectFormDialog'
import {
  Building2,
  Plus,
  Search,
  Filter,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Eye,
  Calendar,
  Briefcase,
  Layers,
  Receipt,
  Users,
  Trash2,
} from 'lucide-react'

export function ProjectsList() {
  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const [projects, setProjects] = useState<ProjectModel[]>([])
  const [summaries, setSummaries] = useState<Record<string, ProjectSummary>>({})
  const [loading, setLoading] = useState(true)

  // Filtros
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('todos')
  const [alertaFilter, setAlertaFilter] = useState<string>('todos')

  // Modais
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const handleDeleteProject = async () => {
    if (!deleteProjectId) return
    setDeleting(true)
    try {
      await deleteProject(deleteProjectId)
      toast({ title: 'Projeto excluído com sucesso!' })
      setDeleteProjectId(null)
      loadData()
    } catch (err: any) {
      // O backend recusa exclusão com vínculos (custos, OS, proposta) — repassa a mensagem.
      toast({
        title: 'Não foi possível excluir o projeto',
        description: err?.response?.message || err?.message,
        variant: 'destructive',
      })
      setDeleteProjectId(null)
    } finally {
      setDeleting(false)
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const projs = await listProjects({
        status: statusFilter !== 'todos' ? statusFilter : undefined,
      })
      setProjects(projs)

      // Carregar lançamentos de cada projeto para consolidar resumos
      const summaryMap: Record<string, ProjectSummary> = {}
      await Promise.all(
        projs.map(async (p) => {
          try {
            const entries = await listProjectCostEntries(p.id)
            summaryMap[p.id] = calculateProjectSummary(p, entries)
          } catch (e) {
            console.warn(`Erro ao calcular resumo do projeto ${p.id}:`, e)
          }
        }),
      )
      setSummaries(summaryMap)
    } catch (err: any) {
      console.error('Erro ao carregar projetos:', err)
      toast({
        title: 'Erro ao carregar projetos',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [statusFilter])

  // Filtragem local + ordenação alfabética
  const filteredProjects = useMemo(() => {
    const list = projects.filter((p) => {
      const q = search.toLowerCase()
      const matchSearch =
        p.nome.toLowerCase().includes(q) ||
        (p.codigo || '').toLowerCase().includes(q) ||
        (p.expand?.cliente?.nome_razao || '').toLowerCase().includes(q)

      const s = summaries[p.id]
      const matchAlerta =
        alertaFilter === 'todos' ||
        (alertaFilter === 'estourado' && s?.statusConsumo === 'estourado') ||
        (alertaFilter === 'atencao' && s?.statusConsumo === 'atencao') ||
        (alertaFilter === 'normal' && s?.statusConsumo === 'normal')

      return matchSearch && matchAlerta
    })
    return [...list].sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' }),
    )
  }, [projects, search, alertaFilter, summaries])

  // Totais Gerais de Todos os Projetos
  const globalKpis = useMemo(() => {
    let orcado = 0
    let contratado = 0
    let custoReal = 0
    let totalEstourados = 0
    let totalEmAtencao = 0

    Object.values(summaries).forEach((s) => {
      orcado += s.orcamentoPrevisto
      contratado += s.valorContratado
      custoReal += s.custoTotalApontado
      if (s.statusConsumo === 'estourado') totalEstourados++
      if (s.statusConsumo === 'atencao') totalEmAtencao++
    })

    const resultadoGeral = contratado - custoReal

    return {
      orcado,
      contratado,
      custoReal,
      resultadoGeral,
      totalEstourados,
      totalEmAtencao,
      totalProjetos: projects.length,
    }
  }, [projects, summaries])

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-teal-100 text-teal-800 rounded-lg">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                Controle de Custos por Projeto &amp; Obras
              </h1>
              <p className="text-xs text-slate-500">
                Acompanhamento individual de expectativas de custos, despesas de NFs, mão de obra e
                margem de lucro por obra.
              </p>
            </div>
          </div>
        </div>

        {hasPermission('financeiro', 'incluir') && (
          <Button
            onClick={() => setCreateDialogOpen(true)}
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
          >
            <Plus className="h-4 w-4 mr-1.5" /> Novo Projeto / Obra
          </Button>
        )}
      </div>

      {/* 4 Cards de KPI Geral da Carteira de Projetos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Expectativa Total (Orçada)</span>
              <DollarSign className="h-4 w-4 text-slate-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrency(globalKpis.orcado)}
            </div>
            <span className="text-[11px] text-slate-400">
              Soma dos orçamentos previstos dos projetos
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Custo Real Apontado</span>
              <Briefcase className="h-4 w-4 text-rose-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-700 font-mono">
              {formatCurrency(globalKpis.custoReal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {globalKpis.totalEstourados > 0 && (
                <span className="text-rose-600 font-semibold mr-2">
                  {globalKpis.totalEstourados} estourado(s)
                </span>
              )}
              {globalKpis.totalEmAtencao > 0 && (
                <span className="text-amber-600 font-semibold">
                  {globalKpis.totalEmAtencao} em atenção (&gt;80%)
                </span>
              )}
              {globalKpis.totalEstourados === 0 && globalKpis.totalEmAtencao === 0 && (
                <span className="text-emerald-700 font-semibold">Todos dentro do orçamento</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Receita Contratada</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700 font-mono">
              {formatCurrency(globalKpis.contratado)}
            </div>
            <span className="text-[11px] text-slate-400">
              Total vendido/contratado aos clientes
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Resultado Consolidado</span>
              <DollarSign className="h-4 w-4 text-teal-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                globalKpis.resultadoGeral >= 0 ? 'text-teal-800' : 'text-rose-700'
              }`}
            >
              {formatCurrency(globalKpis.resultadoGeral)}
            </div>
            <span className="text-[11px] text-teal-700 font-medium">
              Lucro projetado da carteira de obras
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Barra de Filtros e Busca */}
      <Card className="border-slate-200 shadow-2xs">
        <CardContent className="p-3">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full sm:w-auto">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar projeto por nome, código ou cliente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="todos">Todos os Status</option>
                <option value="planejamento">Planejamento</option>
                <option value="em_andamento">Em Andamento</option>
                <option value="concluido">Concluído (Garantia)</option>
                <option value="cancelado">Cancelado</option>
              </select>

              <select
                value={alertaFilter}
                onChange={(e) => setAlertaFilter(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="todos">Todos os Consumos</option>
                <option value="normal">Dentro do Orçamento (&lt;80%)</option>
                <option value="atencao">Em Atenção (80% a 100%)</option>
                <option value="estourado">Acima do Orçamento (&gt;100%)</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de Projetos em Tabela */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código / Projeto</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Consumo do Orçamento</th>
                  <th className="px-4 py-3 text-right">Orçado (Expectativa)</th>
                  <th className="px-4 py-3 text-right">Custo Apontado</th>
                  <th className="px-4 py-3 text-right">Receita Contratada</th>
                  <th className="px-4 py-3 text-right">Margem / Resultado</th>
                  <th className="px-4 py-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProjects.map((p) => {
                  const s = summaries[p.id]
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Código e Nome */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] text-teal-800 font-bold">
                            {p.codigo || 'PRJ'}
                          </span>
                          {(p.origem === 'Proposta' || p.proposta) && (
                            <Badge
                              variant="outline"
                              className="bg-blue-50 text-blue-800 border-blue-300 text-[10px] px-1.5 py-0 h-4 font-semibold"
                              title="Projeto gerado automaticamente pela aprovação de proposta comercial"
                            >
                              Proposta
                            </Badge>
                          )}
                        </div>
                        <Link
                          to={`/financeiro/projetos/${p.id}`}
                          className="font-bold text-slate-900 hover:text-teal-700 hover:underline text-xs block mt-0.5"
                        >
                          {p.nome}
                        </Link>
                        {p.descricao && (
                          <div className="text-[11px] text-slate-400 line-clamp-1">
                            {p.descricao}
                          </div>
                        )}
                      </td>

                      {/* Cliente */}
                      <td className="px-4 py-3 text-slate-700">
                        {p.expand?.cliente ? (
                          <div className="font-medium">{p.expand.cliente.nome_razao}</div>
                        ) : (
                          <span className="text-slate-400 italic">Não vinculado</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge
                          className={
                            p.status === 'concluido'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : p.status === 'em_andamento'
                                ? 'bg-sky-100 text-sky-800 border-sky-300'
                                : p.status === 'cancelado'
                                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                                  : 'bg-amber-100 text-amber-800 border-amber-300'
                          }
                        >
                          {p.status === 'planejamento'
                            ? 'Planejamento'
                            : p.status === 'em_andamento'
                              ? 'Em Andamento'
                              : p.status === 'concluido'
                                ? 'Concluído (Garantia)'
                                : 'Cancelado'}
                        </Badge>
                      </td>

                      {/* Consumo do Orçamento & Alerta Visual */}
                      <td className="px-4 py-3 min-w-[160px]">
                        {s && s.orcamentoPrevisto > 0 ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={`font-bold ${
                                  s.statusConsumo === 'estourado'
                                    ? 'text-rose-600'
                                    : s.statusConsumo === 'atencao'
                                      ? 'text-amber-600'
                                      : 'text-teal-700'
                                }`}
                              >
                                {s.percentualConsumoOrcamento.toFixed(1)}%
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {s.statusConsumo === 'estourado'
                                  ? 'Estourado'
                                  : s.statusConsumo === 'atencao'
                                    ? 'Atenção'
                                    : 'Normal'}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  s.statusConsumo === 'estourado'
                                    ? 'bg-rose-600'
                                    : s.statusConsumo === 'atencao'
                                      ? 'bg-amber-500'
                                      : 'bg-teal-600'
                                }`}
                                style={{ width: `${Math.min(100, s.percentualConsumoOrcamento)}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px] italic">Sem teto orçado</span>
                        )}
                      </td>

                      {/* Orçado */}
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {s ? formatCurrency(s.orcamentoPrevisto) : '-'}
                      </td>

                      {/* Custo Apontado */}
                      <td className="px-4 py-3 text-right font-mono font-bold text-rose-700">
                        {s ? formatCurrency(s.custoTotalApontado) : '-'}
                        {s && s.totalLancamentos > 0 && (
                          <div className="text-[10px] text-slate-400 font-normal">
                            {s.totalLancamentos} apontamento(s)
                          </div>
                        )}
                      </td>

                      {/* Receita */}
                      <td className="px-4 py-3 text-right font-mono text-emerald-700 font-bold">
                        {s ? formatCurrency(s.valorContratado) : '-'}
                      </td>

                      {/* Margem / Resultado */}
                      <td className="px-4 py-3 text-right font-mono">
                        {s ? (
                          <div>
                            <div
                              className={`font-bold ${
                                s.resultadoProjetado >= 0 ? 'text-teal-800' : 'text-rose-700'
                              }`}
                            >
                              {formatCurrency(s.resultadoProjetado)}
                            </div>
                            {s.valorContratado > 0 && (
                              <div className="text-[10px] text-teal-700 font-medium">
                                {s.margemLucroPercentual.toFixed(1)}% margem
                              </div>
                            )}
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <Link to={`/financeiro/projetos/${p.id}`}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs border-slate-300 hover:border-teal-600 hover:text-teal-700"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" /> Acompanhar
                            </Button>
                          </Link>
                          {hasPermission('financeiro', 'excluir') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Excluir projeto ${p.nome}`}
                              title="Excluir Projeto"
                              disabled={deleting}
                              onClick={() => setDeleteProjectId(p.id)}
                              className="h-7 w-7 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {filteredProjects.length === 0 && !loading && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Nenhum projeto ou obra encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Criação de Projeto */}
      <ProjectFormDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        onSaved={() => loadData()}
      />

      {/* Confirmação de Exclusão de Projeto */}
      <AlertDialog
        open={!!deleteProjectId}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteProjectId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir projeto?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-xs">
                <p>
                  Esta ação é permanente e o projeto deixará de aparecer na listagem e em todos os
                  seletores (incluindo a alocação de notas fiscais a projeto).
                </p>
                <p>
                  Projetos com apontamentos de custo, Ordem de Serviço vinculada ou origem em
                  proposta comercial <strong>não podem ser excluídos</strong> — isso apagaria custos
                  que alimentam o Financeiro. Nesses casos, use o status <strong>Cancelado</strong>{' '}
                  na edição do projeto.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                handleDeleteProject()
              }}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {deleting ? 'Excluindo...' : 'Excluir definitivamente'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
