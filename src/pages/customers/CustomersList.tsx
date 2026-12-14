import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel } from '@/types/erp'
import { formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  UserPlus,
  Search,
  Edit2,
  Trash2,
  Building,
  User,
  Mail,
  Phone,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MapPin,
  RefreshCw,
  X,
  SlidersHorizontal,
} from 'lucide-react'
import { sortByNome } from '@/lib/sortUtils'
import { matchTolerantSearch } from '@/lib/productSearch'
import { Network } from 'lucide-react'
import { MatrizBadge, FilialBadge, nomeExibicaoCliente } from './MatrizFilialBadges'
import type { MatrizFilialIndex } from '@/services/clienteMatrizFilialService'

export default function CustomersList() {
  const [allCustomers, setAllCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<
    'todos' | 'Ativo' | 'Inativo' | 'Lead' | 'Negociação'
  >('todos')
  const [tipoFilter, setTipoFilter] = useState<'todos' | 'PJ' | 'PF'>('todos')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [indiceMatriz, setIndiceMatriz] = useState<MatrizFilialIndex | null>(null)

  // Paginação: 10, 25, 50 ou 0 (Todos)
  const [pageSize, setPageSize] = useState<number>(10)
  const [page, setPage] = useState<number>(1)

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const loadCustomers = async () => {
    setLoading(true)
    try {
      // Carrega a base completa ordenada por nome_razao
      // Isso garante que a busca multi-termo, filtros e ordenação pt-BR funcionem em 100% dos registros
      const res = await pb.collection('customers').getFullList<CustomerModel>({
        sort: 'nome_razao',
        expand: 'vendedor_responsavel',
      })
      // Ordenação alfabética pt-BR sensível a acentos (prioriza fantasia ou razão)
      const sorted = sortByNome(res, (c) => c.nome_fantasia || c.nome_razao || '')
      setAllCustomers(sorted)

      // Índice MATRIZ/FILIAL derivado da mesma lista (relation cliente_matriz)
      const matrizPorFilial: Record<string, string> = {}
      const filiaisPorMatriz: Record<string, CustomerModel[]> = {}
      for (const c of res) {
        const m = (c as any).cliente_matriz
        if (m && typeof m === 'string' && m !== c.id) {
          matrizPorFilial[c.id] = m
          if (!filiaisPorMatriz[m]) filiaisPorMatriz[m] = []
          filiaisPorMatriz[m].push(c)
        }
      }
      setIndiceMatriz({ matrizPorFilial, filiaisPorMatriz })
    } catch (err) {
      console.error('Erro ao carregar clientes:', err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os clientes cadastrados.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCustomers()
  }, [])

  // Filtragem tolerante com busca em toda a base de clientes
  const filteredCustomers = useMemo(() => {
    return allCustomers.filter((c) => {
      // Filtro de status
      if (statusFilter !== 'todos') {
        const itemStatus = c.status || 'Ativo'
        if (itemStatus !== statusFilter) return false
      }

      // Filtro de tipo (PF / PJ)
      if (tipoFilter !== 'todos') {
        if (c.tipo !== tipoFilter) return false
      }

      // Busca por múltiplos termos tolerante a acentos e pontuações
      const term = search.trim()
      if (term) {
        const cleanDoc = (c.documento || '').replace(/\D/g, '')
        const formattedDoc = c.documento ? formatCPFCNPJ(c.documento) : ''
        const targets = [
          c.nome_razao,
          c.nome_fantasia,
          cleanDoc,
          formattedDoc,
          c.email,
          c.telefone,
          c.telefone_secundario,
          c.contato_nome,
          c.cidade,
          c.uf,
          c.bairro,
          c.logradouro,
        ]
        if (!matchTolerantSearch(targets, term)) {
          return false
        }
      }

      return true
    })
  }, [allCustomers, search, statusFilter, tipoFilter])

  // Cálculo da paginação
  const totalItems = filteredCustomers.length
  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(totalItems / pageSize))

  // Ajusta a página atual caso a filtragem reduza o número de páginas
  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages)
    }
  }, [page, totalPages])

  // Clientes visíveis na página atual
  const paginatedCustomers = useMemo(() => {
    if (pageSize === 0) return filteredCustomers
    const start = (page - 1) * pageSize
    return filteredCustomers.slice(start, start + pageSize)
  }, [filteredCustomers, page, pageSize])

  const startIndex = totalItems === 0 ? 0 : pageSize === 0 ? 1 : (page - 1) * pageSize + 1
  const endIndex = pageSize === 0 ? totalItems : Math.min(page * pageSize, totalItems)

  const handleDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await pb.collection('customers').delete(deleteId)
      toast({
        title: 'Cliente excluído',
        description: 'Registro removido com sucesso.',
      })
      setDeleteId(null)
      loadCustomers()
    } catch (err: any) {
      toast({
        title: 'Erro na exclusão',
        description: err?.message || 'Não foi possível excluir o cliente.',
        variant: 'destructive',
      })
    } finally {
      setDeleting(false)
    }
  }

  const handleClearFilters = () => {
    setSearch('')
    setStatusFilter('todos')
    setTipoFilter('todos')
    setPage(1)
  }

  const hasActiveFilters =
    search.trim() !== '' || statusFilter !== 'todos' || tipoFilter !== 'todos'

  // Helpers MATRIZ/FILIAL para a linha/card atual
  const matrizIdDe = (c: CustomerModel) => indiceMatriz?.matrizPorFilial[c.id] || ''
  const nomeMatrizDe = (c: CustomerModel) => {
    const mid = matrizIdDe(c)
    if (!mid) return ''
    const m = allCustomers.find((x) => x.id === mid)
    return m ? nomeExibicaoCliente(m) : ''
  }
  const qtdFiliaisDe = (c: CustomerModel) => indiceMatriz?.filiaisPorMatriz[c.id]?.length || 0
  const eMatriz = (c: CustomerModel) => qtdFiliaisDe(c) > 0

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Clientes</h2>
            <Badge
              variant="outline"
              className="text-xs bg-slate-50 text-slate-700 border-slate-300"
            >
              {totalItems} {totalItems === 1 ? 'cadastrado' : 'cadastrados'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Gerencie o cadastro de pessoas físicas e jurídicas, contatos e endereços fiscais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={loadCustomers}
            disabled={loading}
            title="Recarregar lista"
            className="h-8 text-xs border-slate-300 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline ml-1.5">Atualizar</span>
          </Button>

          {hasPermission('clientes', 'create') && (
            <Link to="/clientes/novo">
              <Button
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs h-8"
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Novo Cliente
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            {/* Campo de busca */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Buscar por nome, fantasia, CPF/CNPJ, e-mail, telefone ou cidade..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                className="pl-9 pr-8 text-xs h-9 bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setPage(1)
                  }}
                  className="absolute right-2.5 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 rounded"
                  title="Limpar busca"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filtros rápidos: Tipo e Status */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <select
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-hidden focus:ring-1 focus:ring-teal-600"
                  value={tipoFilter}
                  onChange={(e) => {
                    setTipoFilter(e.target.value as any)
                    setPage(1)
                  }}
                  title="Filtrar por tipo"
                >
                  <option value="todos">Tipo: Todos</option>
                  <option value="PJ">Pessoa Jurídica (PJ)</option>
                  <option value="PF">Pessoa Física (PF)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <select
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-hidden focus:ring-1 focus:ring-teal-600"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as any)
                    setPage(1)
                  }}
                  title="Filtrar por status"
                >
                  <option value="todos">Status: Todos</option>
                  <option value="Lead">Lead (Novo Negócio)</option>
                  <option value="Negociação">Negociação</option>
                  <option value="Ativo">Apenas Ativos (Base)</option>
                  <option value="Inativo">Apenas Inativos</option>
                </select>
              </div>

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-9 text-xs text-slate-500 hover:text-slate-800 px-2"
                  title="Limpar todos os filtros"
                >
                  <X className="h-3.5 w-3.5 mr-1" /> Limpar
                </Button>
              )}
            </div>
          </div>

          {/* Barra de resumo e controle de itens por página */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
            <div>
              {loading ? (
                <span>Carregando clientes...</span>
              ) : totalItems === 0 ? (
                <span>Nenhum cliente encontrado com os filtros atuais</span>
              ) : (
                <span>
                  Mostrando <strong className="text-slate-800">{startIndex}</strong> a{' '}
                  <strong className="text-slate-800">{endIndex}</strong> de{' '}
                  <strong className="text-slate-800">{totalItems}</strong> clientes
                  {hasActiveFilters && allCustomers.length > 0 && (
                    <span className="text-slate-400"> (total da base: {allCustomers.length})</span>
                  )}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span>Exibir por página:</span>
              <select
                className="h-8 rounded border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:outline-hidden focus:ring-1 focus:ring-teal-600"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setPage(1)
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={0}>Todos ({totalItems})</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* LISTA MOBILE (CARDS RESPONSIVOS PARA TELAS PEQUENAS) */}
      <div className="block md:hidden space-y-3">
        {loading && (
          <Card className="border-slate-200 p-8 text-center text-xs text-slate-500">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-teal-600" />
            Carregando lista de clientes...
          </Card>
        )}

        {!loading && paginatedCustomers.length === 0 && (
          <Card className="border-slate-200 p-8 text-center text-xs text-slate-500">
            <Building className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-700">Nenhum cliente encontrado</p>
            <p className="text-slate-400 text-[11px] mt-1">
              Tente buscar com outro termo ou limpe os filtros.
            </p>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                className="mt-3 text-xs"
              >
                Limpar Filtros
              </Button>
            )}
          </Card>
        )}

        {!loading &&
          paginatedCustomers.map((c) => (
            <Card
              key={c.id}
              className="border-slate-200 shadow-xs hover:border-slate-300 transition-colors"
            >
              <CardContent className="p-3.5 space-y-2.5">
                {/* Cabeçalho do Card */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    {c.tipo === 'PJ' ? (
                      <div className="p-1.5 rounded-md bg-teal-50 text-teal-700 shrink-0 mt-0.5">
                        <Building className="h-4 w-4" />
                      </div>
                    ) : (
                      <div className="p-1.5 rounded-md bg-blue-50 text-blue-700 shrink-0 mt-0.5">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-slate-900 text-xs leading-snug break-words">
                        {c.nome_fantasia ? c.nome_fantasia : c.nome_razao}
                      </h3>
                      {c.nome_fantasia && c.nome_razao && c.nome_fantasia !== c.nome_razao && (
                        <p className="text-[11px] text-slate-500 break-words leading-tight mt-0.5">
                          {c.nome_razao}
                        </p>
                      )}
                      {c.contato_nome && (
                        <p className="text-[11px] text-blue-700 font-medium mt-0.5">
                          A/C: {c.contato_nome}
                        </p>
                      )}
                      {c.expand?.vendedor_responsavel?.name && (
                        <p className="text-[10px] text-emerald-800 font-medium mt-0.5 flex items-center gap-1">
                          <span className="text-emerald-600">👤 Vendedor:</span>
                          {c.expand.vendedor_responsavel.name}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge
                      className={`text-[10px] px-1.5 py-0 ${
                        c.status === 'Lead'
                          ? 'bg-blue-100 text-blue-800'
                          : c.status === 'Negociação'
                            ? 'bg-amber-100 text-amber-800'
                            : c.status === 'Inativo'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {c.status || 'Ativo'}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`text-[9px] px-1 py-0 ${
                        c.tipo === 'PJ'
                          ? 'border-teal-200 text-teal-700'
                          : 'border-blue-200 text-blue-700'
                      }`}
                    >
                      {c.tipo === 'PJ' ? 'PJ' : 'PF'}
                    </Badge>
                    {(eMatriz(c) || matrizIdDe(c)) &&
                      (eMatriz(c) ? (
                        <MatrizBadge filiaisCount={qtdFiliaisDe(c)} />
                      ) : (
                        <FilialBadge matrizNome={nomeMatrizDe(c)} />
                      ))}
                  </div>
                </div>

                {/* Detalhes de Documento, Contato e Endereço */}
                <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                  {matrizIdDe(c) && (
                    <div className="flex items-center gap-1.5 text-indigo-800">
                      <Network className="h-3 w-3 text-indigo-400 shrink-0" />
                      <span className="font-medium">Filial de {nomeMatrizDe(c)}</span>
                    </div>
                  )}
                  {c.documento && (
                    <div className="flex items-center gap-1.5 font-mono text-slate-700">
                      <span className="text-slate-400 font-sans text-[10px]">Doc:</span>
                      <span>{formatCPFCNPJ(c.documento)}</span>
                    </div>
                  )}

                  {c.telefone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                      <a
                        href={`tel:${c.telefone.replace(/\D/g, '')}`}
                        className="text-teal-700 hover:underline"
                      >
                        {formatPhone(c.telefone)}
                      </a>
                    </div>
                  )}

                  {c.email && (
                    <div className="flex items-center gap-1.5 truncate">
                      <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                      <a
                        href={`mailto:${c.email}`}
                        className="text-teal-700 hover:underline truncate"
                      >
                        {c.email}
                      </a>
                    </div>
                  )}

                  {(c.cidade || c.uf) && (
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {[c.bairro, c.cidade, c.uf].filter(Boolean).join(' - ')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Ações do Card */}
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
                  {hasPermission('clientes', 'update') && (
                    <Link to={`/clientes/${c.id}/editar`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs px-2.5 text-slate-700 hover:text-teal-800 hover:bg-teal-50/50"
                      >
                        <Edit2 className="h-3 w-3 mr-1 text-teal-700" /> Editar
                      </Button>
                    </Link>
                  )}
                  {hasPermission('clientes', 'delete') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteId(c.id)}
                      className="h-7 text-xs px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3 w-3 mr-1" /> Excluir
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
      </div>

      {/* TABELA DESKTOP (MD PRA CIMA) */}
      <Card className="hidden md:block border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nome / Razão Social</th>
                  <th className="px-4 py-3">CPF / CNPJ</th>
                  <th className="px-4 py-3">Contato & Cidade</th>
                  <th className="px-4 py-3 text-center">Tipo</th>
                  <th className="px-4 py-3 text-center">Vínculo</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        {c.tipo === 'PJ' ? (
                          <Building className="h-4 w-4 text-teal-600 shrink-0" />
                        ) : (
                          <User className="h-4 w-4 text-blue-600 shrink-0" />
                        )}
                        <div>
                          <span className="font-semibold text-slate-900 block">
                            {c.nome_fantasia ? c.nome_fantasia : c.nome_razao}
                          </span>
                          {c.nome_fantasia && c.nome_razao && c.nome_fantasia !== c.nome_razao && (
                            <span className="text-[11px] text-slate-400 block">{c.nome_razao}</span>
                          )}
                          {c.contato_nome && (
                            <span className="text-[11px] text-blue-700 font-semibold block">
                              A/C: {c.contato_nome}
                            </span>
                          )}
                          {c.expand?.vendedor_responsavel?.name && (
                            <span className="text-[10px] text-emerald-700 font-medium block">
                              Vendedor: {c.expand.vendedor_responsavel.name}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-700">
                      {formatCPFCNPJ(c.documento)}
                    </td>
                    <td className="px-4 py-3.5 space-y-0.5">
                      {c.email && (
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <Mail className="h-3 w-3 text-slate-400" />
                          <span>{c.email}</span>
                        </div>
                      )}
                      {c.telefone && (
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <Phone className="h-3 w-3 text-slate-400" />
                          <span>{formatPhone(c.telefone)}</span>
                        </div>
                      )}
                      {(c.cidade || c.uf) && (
                        <div className="flex items-center gap-1 text-[11px] text-slate-400">
                          <MapPin className="h-3 w-3 text-slate-300" />
                          <span>{[c.cidade, c.uf].filter(Boolean).join('/')}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge
                        variant="outline"
                        className="border-blue-200 text-blue-800 bg-blue-50/50 font-medium text-[11px]"
                      >
                        {(c as any).classificacao ||
                          (c.tipo === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {matrizIdDe(c) ? (
                        <FilialBadge matrizNome={nomeMatrizDe(c)} />
                      ) : eMatriz(c) ? (
                        <MatrizBadge filiaisCount={qtdFiliaisDe(c)} />
                      ) : (
                        <span className="text-[11px] text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge
                        className={
                          c.status === 'Lead'
                            ? 'bg-blue-100 text-blue-800'
                            : c.status === 'Negociação'
                              ? 'bg-amber-100 text-amber-800'
                              : c.status === 'Inativo'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-emerald-100 text-emerald-800'
                        }
                      >
                        {c.status || 'Ativo'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      {hasPermission('clientes', 'update') && (
                        <Link to={`/clientes/${c.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar Cliente"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {hasPermission('clientes', 'delete') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(c.id)}
                          title="Excluir Cliente"
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && paginatedCustomers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Nenhum cliente encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* CONTROLES DE PAGINAÇÃO (FUNCIONAIS TANTO NO MOBILE QUANTO DESKTOP) */}
      {pageSize > 0 && totalPages > 1 && (
        <Card className="border-slate-200 shadow-2xs">
          <CardContent className="p-3">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-600 order-2 sm:order-1 text-center sm:text-left">
                Página <strong className="text-slate-900">{page}</strong> de{' '}
                <strong className="text-slate-900">{totalPages}</strong> (
                <strong className="text-slate-900">{totalItems}</strong> clientes no total)
              </div>

              <div className="flex items-center gap-1.5 order-1 sm:order-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(1)}
                  disabled={page <= 1}
                  title="Primeira página"
                  className="h-8 px-2 text-xs border-slate-300"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                  <span className="sr-only sm:not-sr-only sm:ml-1 text-[11px]">Primeira</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  title="Página anterior"
                  className="h-8 px-2.5 text-xs border-slate-300 font-medium"
                >
                  <ChevronLeft className="h-3.5 w-3.5 sm:mr-1" />
                  <span>Anterior</span>
                </Button>

                {/* Números de página diretos para desktop e telas médias */}
                <div className="hidden md:flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .filter((p) => {
                      // Mostra primeira, última e páginas próximas à atual
                      return p === 1 || p === totalPages || Math.abs(p - page) <= 1
                    })
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1]
                      const showEllipsisBefore = prev && p - prev > 1
                      return (
                        <React.Fragment key={p}>
                          {showEllipsisBefore && (
                            <span className="px-1 text-slate-400 text-xs">...</span>
                          )}
                          <Button
                            variant={page === p ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => setPage(p)}
                            className={`h-8 w-8 p-0 text-xs ${
                              page === p
                                ? 'bg-teal-700 hover:bg-teal-800 text-white font-bold'
                                : 'border-slate-300 text-slate-700'
                            }`}
                          >
                            {p}
                          </Button>
                        </React.Fragment>
                      )
                    })}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  title="Próxima página"
                  className="h-8 px-2.5 text-xs border-slate-300 font-medium"
                >
                  <span>Próxima</span>
                  <ChevronRight className="h-3.5 w-3.5 sm:ml-1" />
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(totalPages)}
                  disabled={page >= totalPages}
                  title="Última página"
                  className="h-8 px-2 text-xs border-slate-300"
                >
                  <span className="sr-only sm:not-sr-only sm:mr-1 text-[11px]">Última</span>
                  <ChevronsRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir este cliente? Esta ação não pode ser desfeita e pode
              afetar orçamentos, propostas, ordens de serviço e históricos vinculados.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDeleteId(null)} disabled={deleting}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Excluindo...' : 'Excluir Definitivamente'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
