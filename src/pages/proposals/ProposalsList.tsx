import React, { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProposalModel,
  ProposalStatus,
  ContractModel,
  CustomerModel,
  QuoteModel,
  getNextSequence,
} from '@/types/erp'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  FileText,
  CheckCircle2,
  RefreshCw,
  Eye,
  Copy,
  GitBranch,
  Filter,
  X,
  ChevronDown,
  Check,
  User,
  History,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { normalizeSearchText } from '@/lib/productSearch'
import { DuplicateProposalDialog } from '@/components/proposals/DuplicateProposalDialog'
import { ProposalVersionHistoryDialog } from '@/components/proposals/ProposalVersionHistoryDialog'

export default function ProposalsList() {
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [contracts, setContracts] = useState<ContractModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [generatingContractId, setGeneratingContractId] = useState<string | null>(null)
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null)
  const [duplicateTarget, setDuplicateTarget] = useState<ProposalModel | null>(null)
  const [historyTarget, setHistoryTarget] = useState<ProposalModel | null>(null)
  const [versionCountsMap, setVersionCountsMap] = useState<Record<string, number>>({})

  const { user, isAdmin, isGestor, isSupervisor, isConsultor, hasPermission } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [propsRes, custsRes, contsRes] = await Promise.all([
        pb.collection('proposals').getFullList<ProposalModel>({
          sort: '-created',
          expand: 'cliente,orcamento_origem,vendedor',
        }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('contracts').getFullList<ContractModel>({
          expand: 'vendedor',
        }),
      ])
      setProposals(propsRes)
      setCustomers(custsRes)
      setContracts(contsRes)

      // Carregar contagem real de versões salvas em proposal_versions
      try {
        const versionsRes = await pb.collection('proposal_versions').getFullList<{
          id: string
          proposta: string
          versao: string
        }>({
          fields: 'id,proposta,versao',
        })
        const vMap: Record<string, number> = {}
        versionsRes.forEach((v) => {
          if (v.proposta) {
            vMap[v.proposta] = (vMap[v.proposta] || 0) + 1
          }
        })
        setVersionCountsMap(vMap)
      } catch (verErr) {
        console.warn('Aviso ao carregar contagem de versões:', verErr)
      }
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar propostas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleUpdateStatus = async (prop: ProposalModel, newStatus: ProposalStatus) => {
    if (prop.status === newStatus) return
    setUpdatingStatusId(prop.id)
    try {
      const updated = await pb.collection('proposals').update<ProposalModel>(prop.id, {
        status: newStatus,
      })

      // Se mudou para Aceita, gerar financeiro automático (Item 2)
      if (newStatus === 'Aceita') {
        const finResult = await generateReceivablesForProposal(updated)
        if (finResult.generated) {
          toast({
            title: 'Proposta Aceita e Financeiro Gerado!',
            description: finResult.message,
          })
        } else if (finResult.alreadyExisted) {
          toast({
            title: 'Proposta Aceita!',
            description: finResult.message,
          })
        } else {
          toast({
            title: 'Status atualizado para Aceita',
          })
        }
      } else {
        toast({
          title: `Status atualizado para "${newStatus}"`,
        })
      }

      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar status',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const handleGenerateContract = async (prop: ProposalModel) => {
    try {
      setGeneratingContractId(prop.id)
      const count = contracts.length + 1
      const numContract = `CON-${String(count).padStart(4, '0')}`

      await pb.collection('contracts').create({
        numero: numContract,
        nome: `Contrato decorrente da proposta ${prop.numero}`,
        cliente: prop.cliente,
        valor_mensal: prop.valor || 0,
        data_inicio: new Date().toISOString().slice(0, 10),
        recorrente: true,
        automatico: false,
        intervalo: 'Mensal',
        dia_referencia: 5,
        status: 'Ativo',
        proposta_id: prop.id,
        descricao: prop.descricao || '',
      })

      // Atualizar status da proposta para "Contrato Gerado"
      await pb.collection('proposals').update(prop.id, {
        status: 'Contrato Gerado',
      })

      toast({
        title: 'Contrato gerado com sucesso!',
        description: `Contrato ${numContract} criado com status Ativo.`,
      })
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao gerar contrato', description: err?.message, variant: 'destructive' })
    } finally {
      setGeneratingContractId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('proposals').delete(deleteId)
      toast({ title: 'Proposta excluída.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  // Configuração visual dos status idêntica aos badges e ao formulário de proposta
  const STATUS_CONFIG: Record<string, { label: string; badgeClasses: string; dotColor: string }> = {
    Rascunho: {
      label: 'Rascunho',
      badgeClasses: 'bg-slate-100 border-slate-300 text-slate-700',
      dotColor: 'bg-slate-500',
    },
    Enviada: {
      label: 'Enviada',
      badgeClasses: 'bg-amber-100 border-amber-300 text-amber-900',
      dotColor: 'bg-amber-500',
    },
    Aceita: {
      label: 'Aceita',
      badgeClasses: 'bg-emerald-100 border-emerald-300 text-emerald-900',
      dotColor: 'bg-emerald-500',
    },
    'Em Andamento': {
      label: 'Em Andamento',
      badgeClasses: 'bg-sky-100 border-sky-300 text-sky-900',
      dotColor: 'bg-sky-500',
    },
    Concluída: {
      label: 'Concluída',
      badgeClasses: 'bg-indigo-100 border-indigo-300 text-indigo-900',
      dotColor: 'bg-indigo-500',
    },
    Rejeitada: {
      label: 'Rejeitada',
      badgeClasses: 'bg-rose-100 border-rose-300 text-rose-900',
      dotColor: 'bg-rose-500',
    },
    'Contrato Gerado': {
      label: 'Contrato Gerado',
      badgeClasses: 'bg-blue-100 border-blue-300 text-blue-900',
      dotColor: 'bg-blue-500',
    },
  }

  const STATUS_OPTIONS = [
    'Rascunho',
    'Enviada',
    'Aceita',
    'Em Andamento',
    'Concluída',
    'Rejeitada',
    'Contrato Gerado',
  ]

  // Contagem de propostas por status (respeitando regra de acesso do usuário)
  const accessibleProposals = proposals.filter((p) => {
    if (!isAdmin && !isGestor && !isSupervisor && isConsultor) {
      if (p.vendedor && p.vendedor !== user?.id) {
        return false
      }
    }
    return true
  })

  const statusCounts = accessibleProposals.reduce<Record<string, number>>((acc, p) => {
    const st = p.status || 'Rascunho'
    acc[st] = (acc[st] || 0) + 1
    return acc
  }, {})

  const filtered = accessibleProposals.filter((p) => {
    // 1. Filtro por status
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter

    // 2. Filtro geral de busca (número, cliente ou descrição)
    const normalizedGlobalSearch = normalizeSearchText(search)
    let matchesSearch = true
    if (normalizedGlobalSearch) {
      const targetStr = normalizeSearchText(
        `${p.numero} ${p.expand?.cliente?.nome_razao || ''} ${p.descricao || ''}`,
      )
      matchesSearch = targetStr.includes(normalizedGlobalSearch)
    }

    // 3. Filtro específico por nome do cliente (com normalização e insensibilidade a acentos)
    const normalizedCustomerSearch = normalizeSearchText(customerSearch)
    let matchesCustomerSearch = true
    if (normalizedCustomerSearch) {
      const clientName = normalizeSearchText(p.expand?.cliente?.nome_razao || '')
      matchesCustomerSearch = clientName.includes(normalizedCustomerSearch)
    }

    return matchesStatus && matchesSearch && matchesCustomerSearch
  })

  const hasActiveFilters =
    statusFilter !== 'all' || search.trim() !== '' || customerSearch.trim() !== ''

  const handleClearFilters = () => {
    setStatusFilter('all')
    setCustomerSearch('')
    setSearch('')
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Propostas Comerciais</h2>
          <p className="text-xs text-slate-500">
            Módulo unificado de Propostas e Orçamentos com ambientes, itens, serviços e condições
            comerciais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/propostas-contratos/contratos">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Ver Contratos Ativos
            </Button>
          </Link>
          {hasPermission('propostas', 'create') && (
            <Link to="/propostas-contratos/novo">
              <Button
                size="sm"
                className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Proposta
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            {/* 1. Botão com Caixa de Seleção / Dropdown para Filtrar por Status */}
            <div className="md:col-span-4 flex items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className={`h-9 w-full justify-between text-xs font-medium border transition-colors ${
                      statusFilter !== 'all'
                        ? 'border-teal-500 bg-teal-50/60 text-teal-900 shadow-2xs'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Filter
                        className={`h-3.5 w-3.5 shrink-0 ${
                          statusFilter !== 'all' ? 'text-teal-700' : 'text-slate-400'
                        }`}
                      />
                      <span className="text-slate-500 font-normal">Status:</span>
                      {statusFilter === 'all' ? (
                        <span className="font-semibold text-slate-800">Todos os Status</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              STATUS_CONFIG[statusFilter]?.dotColor || 'bg-slate-400'
                            }`}
                          />
                          <span>{statusFilter}</span>
                        </span>
                      )}
                    </div>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 ml-1 shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56 p-1">
                  <DropdownMenuItem
                    onClick={() => setStatusFilter('all')}
                    className="text-xs cursor-pointer flex items-center justify-between py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-slate-300" />
                      <span className={statusFilter === 'all' ? 'font-bold text-slate-900' : ''}>
                        Todos os Status
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                        {accessibleProposals.length}
                      </span>
                      {statusFilter === 'all' && <Check className="h-3.5 w-3.5 text-teal-700" />}
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {STATUS_OPTIONS.map((st) => {
                    const cfg = STATUS_CONFIG[st]
                    const count = statusCounts[st] || 0
                    const isSelected = statusFilter === st
                    return (
                      <DropdownMenuItem
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        className="text-xs cursor-pointer flex items-center justify-between py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${cfg?.dotColor || 'bg-slate-400'}`}
                          />
                          <span
                            className={isSelected ? 'font-bold text-slate-900' : 'text-slate-700'}
                          >
                            {st}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {count}
                          </span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-teal-700" />}
                        </div>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {statusFilter !== 'all' && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setStatusFilter('all')}
                  className="h-9 w-9 shrink-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  title="Limpar filtro de status"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            {/* 2. Campo para Filtrar pelo Nome do Cliente */}
            <div className="md:col-span-4 relative">
              <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Filtrar por nome do cliente..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className={`pl-9 text-xs h-9 pr-8 transition-colors ${
                  customerSearch.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                }`}
              />
              {customerSearch.trim() && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  title="Limpar busca de cliente"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 3. Busca Geral (número ou descrição) */}
            <div className="md:col-span-4 relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Buscar por número ou descrição..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`pl-9 text-xs h-9 pr-8 transition-colors ${
                  search.trim() ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                }`}
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  title="Limpar busca geral"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Chips de filtros ativos e resumo de contagem */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Filtros ativos:</span>
              {statusFilter === 'all' && !customerSearch.trim() && !search.trim() && (
                <span className="text-[11px] text-slate-400 italic">Nenhum (exibindo todas)</span>
              )}

              {statusFilter !== 'all' && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    STATUS_CONFIG[statusFilter]?.badgeClasses ||
                    'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      STATUS_CONFIG[statusFilter]?.dotColor || 'bg-slate-500'
                    }`}
                  />
                  <span>Status: {statusFilter}</span>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="hover:opacity-75 focus:outline-hidden"
                    title="Remover filtro de status"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {customerSearch.trim() && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 border border-teal-200 text-teal-800">
                  <span>Cliente: &ldquo;{customerSearch.trim()}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => setCustomerSearch('')}
                    className="hover:opacity-75 focus:outline-hidden"
                    title="Remover filtro de cliente"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {search.trim() && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 border border-slate-200 text-slate-700">
                  <span>Busca: &ldquo;{search.trim()}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="hover:opacity-75 focus:outline-hidden"
                    title="Remover busca geral"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-5 px-1.5 text-[10px] text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                >
                  Limpar todos
                </Button>
              )}
            </div>

            <div className="text-[11px] font-medium text-slate-600">
              Mostrando <strong className="font-semibold text-slate-900">{filtered.length}</strong>{' '}
              de{' '}
              <strong className="font-semibold text-slate-900">{accessibleProposals.length}</strong>{' '}
              {accessibleProposals.length === 1 ? 'proposta' : 'propostas'}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Descrição da Proposta</th>
                  <th className="px-4 py-3 text-center">Hall de Versões</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const dbCount = versionCountsMap[p.id] || 0
                  const histCount = Array.isArray(p.historico_versoes)
                    ? p.historico_versoes.length
                    : 0
                  const totalVersions = Math.max(dbCount, histCount, 1)

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{formatProposalNumberDisplay(p.numero)}</span>
                          {p.versao && (
                            <span className="text-[10px] bg-teal-50 border border-teal-200 text-teal-800 font-sans font-medium px-1.5 py-0.2 rounded">
                              ver {p.versao}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">
                        {p.expand?.cliente?.nome_razao || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 truncate max-w-[200px]">
                        {p.descricao || 'Proposta padrão'}
                      </td>
                      {/* Coluna Explícita: Hall de Versões */}
                      <td className="px-4 py-3.5 text-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setHistoryTarget(p)}
                          className="h-7 text-[11px] border-teal-200 bg-teal-50/60 hover:bg-teal-100/90 text-teal-900 font-medium inline-flex items-center gap-1.5 px-2.5 shadow-2xs"
                          title="Abrir o Hall de Versões: ver snapshots completos, datas, autores e restaurar variações"
                        >
                          <GitBranch className="h-3.5 w-3.5 text-teal-700" />
                          <span>Versões ({totalVersions})</span>
                        </Button>
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">{formatDate(p.data)}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                        {formatCurrency(p.valor)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <select
                          value={p.status || 'Rascunho'}
                          disabled={updatingStatusId === p.id}
                          onChange={(e) => handleUpdateStatus(p, e.target.value as ProposalStatus)}
                          className={`text-[11px] font-semibold px-2 py-1 rounded-md border cursor-pointer transition-colors ${
                            p.status === 'Aceita'
                              ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                              : p.status === 'Em Andamento'
                                ? 'bg-sky-100 border-sky-300 text-sky-900'
                                : p.status === 'Concluída'
                                  ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                  : p.status === 'Enviada'
                                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                                    : p.status === 'Contrato Gerado'
                                      ? 'bg-blue-100 border-blue-300 text-blue-900'
                                      : p.status === 'Rejeitada'
                                        ? 'bg-rose-100 border-rose-300 text-rose-900'
                                        : 'bg-slate-100 border-slate-300 text-slate-700'
                          }`}
                          title="Alterar status da proposta"
                        >
                          <option value="Rascunho">Rascunho</option>
                          <option value="Enviada">Enviada</option>
                          <option value="Aceita">Aceita</option>
                          <option value="Em Andamento">Em Andamento</option>
                          <option value="Concluída">Concluída</option>
                          <option value="Rejeitada">Rejeitada</option>
                          <option value="Contrato Gerado">Contrato Gerado</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1">
                        {p.status !== 'Contrato Gerado' &&
                          hasPermission('propostas_contratos', 'incluir') && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleGenerateContract(p)}
                              disabled={generatingContractId === p.id}
                              className="h-7 text-xs border-teal-200 text-teal-800 hover:bg-teal-50"
                            >
                              <CheckCircle2 className="mr-1 h-3 w-3" /> Gerar Contrato
                            </Button>
                          )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setHistoryTarget(p)}
                          title="Abrir Hall de Versões (Visualizar snapshots e Restaurar)"
                          className="h-8 w-8 text-teal-700 hover:text-teal-900 hover:bg-teal-50"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>
                        {hasPermission('propostas_contratos', 'editar') && (
                          <Link to={`/propostas-contratos/${p.id}/editar`} title="Editar Proposta">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-600 hover:text-teal-700"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        )}
                        {hasPermission('propostas_contratos', 'incluir') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDuplicateTarget(p)}
                            title="Duplicar Proposta (Novo número e cliente)"
                            className="h-8 w-8 text-slate-500 hover:text-teal-700"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {hasPermission('propostas_contratos', 'excluir') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(p.id)}
                            title="Excluir Proposta"
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FileText className="h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-600">
                          {hasActiveFilters
                            ? 'Nenhuma proposta encontrada para os filtros aplicados.'
                            : 'Nenhuma proposta cadastrada.'}
                        </p>
                        {hasActiveFilters && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleClearFilters}
                            className="mt-1 text-xs border-slate-300"
                          >
                            Limpar filtros
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Version History Dialog */}
      <ProposalVersionHistoryDialog
        open={Boolean(historyTarget)}
        onOpenChange={(open) => !open && setHistoryTarget(null)}
        proposal={historyTarget}
        customers={customers}
        onVersionRestored={() => {
          loadData()
        }}
      />

      {/* Duplicate Dialog */}
      <DuplicateProposalDialog
        open={Boolean(duplicateTarget)}
        onOpenChange={(open) => !open && setDuplicateTarget(null)}
        proposal={duplicateTarget}
        customers={customers}
        onSuccess={() => {
          loadData()
        }}
      />

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja realmente excluir esta proposta comercial?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
