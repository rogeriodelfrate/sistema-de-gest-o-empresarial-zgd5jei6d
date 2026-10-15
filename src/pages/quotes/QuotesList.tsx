import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { QuoteModel, CustomerModel } from '@/types/erp'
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
import { Plus, Search, Edit2, Trash2, Copy, FileSpreadsheet, Eye, Printer } from 'lucide-react'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'

export default function QuotesList() {
  const [quotes, setQuotes] = useState<QuoteModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [quoteItemsTotals, setQuoteItemsTotals] = useState<Record<string, number>>({})
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [customerFilter, setCustomerFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [previewQuote, setPreviewQuote] = useState<QuoteModel | null>(null)
  const [previewItems, setPreviewItems] = useState<any[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const handleOpenPreview = async (q: QuoteModel) => {
    try {
      const items = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${q.id}"`,
        expand: 'produto',
      })
      setPreviewQuote(q)
      setPreviewItems(items)
      setPreviewOpen(true)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao abrir prévia', variant: 'destructive' })
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const [quotesRes, custsRes, itemsRes] = await Promise.all([
        pb.collection('quotes').getFullList<QuoteModel>({
          sort: '-created',
          expand: 'cliente,orcamento_origem,vendedor,endereco_execucao',
        }),
        pb.collection('customers').getFullList<CustomerModel>({
          sort: 'nome_razao',
        }),
        pb.collection('quote_items').getFullList(),
      ])

      // Somar total por orçamento
      const totals: Record<string, number> = {}
      itemsRes.forEach((it: any) => {
        if (!totals[it.orcamento]) totals[it.orcamento] = 0
        totals[it.orcamento] += it.subtotal || 0
      })

      setQuotes(quotesRes)
      setCustomers(custsRes)
      setQuoteItemsTotals(totals)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar orçamentos.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('quotes').delete(deleteId)
      toast({ title: 'Orçamento excluído com sucesso.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDuplicate = async (q: QuoteModel) => {
    try {
      const count = (await pb.collection('quotes').getList(1, 1)).totalItems + 1
      const newNumero = `ORC-${String(count).padStart(4, '0')}`

      const newQuote = await pb.collection('quotes').create({
        numero: newNumero,
        cliente: q.cliente,
        ambiente: q.ambiente ? `${q.ambiente} (Cópia)` : '',
        data_emissao: new Date().toISOString().slice(0, 10),
        status: 'Rascunho',
        observacoes: q.observacoes || '',
      })

      // Duplicar itens vinculados
      const items = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${q.id}"`,
      })

      for (const it of items) {
        await pb.collection('quote_items').create({
          orcamento: newQuote.id,
          ambiente: it.ambiente,
          grupo_nome: it.grupo_nome,
          produto: it.produto,
          nome_item: it.nome_item,
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          desconto_percentual: it.desconto_percentual,
          subtotal: it.subtotal,
          tipo_item: it.tipo_item,
        })
      }

      toast({
        title: 'Orçamento duplicado com sucesso!',
        description: `Novo orçamento: ${newNumero}`,
      })
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao duplicar', description: err?.message, variant: 'destructive' })
    }
  }

  const filteredQuotes = quotes.filter((q) => {
    const matchesSearch =
      q.numero.toLowerCase().includes(search.toLowerCase()) ||
      (q.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase()) ||
      (q.ambiente || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || q.status === statusFilter
    const matchesCustomer = customerFilter === 'all' || q.cliente === customerFilter
    return matchesSearch && matchesStatus && matchesCustomer
  })

  // Summary Metrics
  const metrics = useMemo(() => {
    let abertos = 0
    let aprovados = 0
    let convertidos = 0
    let valorEnviados = 0

    filteredQuotes.forEach((q) => {
      const val = quoteItemsTotals[q.id] || 0
      if (q.status === 'Rascunho' || q.status === 'Enviado') abertos++
      if (q.status === 'Aprovado') aprovados++
      if (q.status === 'Convertido') convertidos++
      if (q.status === 'Enviado') valorEnviados += val
    })

    return { abertos, aprovados, convertidos, valorEnviados }
  }, [filteredQuotes, quoteItemsTotals])

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'Aprovado':
        return <Badge className="bg-emerald-100 text-emerald-800">Aprovado</Badge>
      case 'Enviado':
        return <Badge className="bg-amber-100 text-amber-800">Enviado</Badge>
      case 'Convertido':
        return <Badge className="bg-blue-100 text-blue-800">Convertido</Badge>
      case 'Recusado':
        return <Badge className="bg-rose-100 text-rose-800">Recusado</Badge>
      case 'Expirado':
        return <Badge className="bg-slate-100 text-slate-600">Expirado</Badge>
      default:
        return <Badge className="bg-slate-100 text-slate-700">Rascunho</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Orçamentos</h2>
          <p className="text-xs text-slate-500">
            Elabore orçamentos complexos organizados por Ambientes, Sistemas e Grupos de Produtos.
          </p>
        </div>
        {hasPermission('orcamentos', 'create') && (
          <Link to="/orcamentos/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Orçamento
            </Button>
          </Link>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Abertos</span>
          <div className="text-xl font-bold text-slate-800 mt-1">{metrics.abertos}</div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Aprovados</span>
          <div className="text-xl font-bold text-emerald-700 mt-1">{metrics.aprovados}</div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Convertidos</span>
          <div className="text-xl font-bold text-blue-700 mt-1">{metrics.convertidos}</div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Total de Enviados
          </span>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatCurrency(metrics.valorEnviados)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por número, cliente ou ambiente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos os Status</option>
                <option value="Rascunho">Rascunho</option>
                <option value="Enviado">Enviado</option>
                <option value="Aprovado">Aprovado</option>
                <option value="Convertido">Convertido</option>
                <option value="Recusado">Recusado</option>
                <option value="Expirado">Expirado</option>
              </select>
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value)}
              >
                <option value="all">Todos os Clientes</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome_razao}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Ambiente / Sistema</th>
                  <th className="px-4 py-3">Emissão</th>
                  <th className="px-4 py-3">Validade</th>
                  <th className="px-4 py-3 text-right">Valor Total</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQuotes.map((q) => {
                  const total = quoteItemsTotals[q.id] || 0

                  return (
                    <tr key={q.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                        {q.numero}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">
                        {q.expand?.cliente?.nome_razao || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {q.ambiente || 'Ambiente Padrão'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">{formatDate(q.data_emissao)}</td>
                      <td className="px-4 py-3.5 text-slate-500">{formatDate(q.validade)}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                        {formatCurrency(total)}
                      </td>
                      <td className="px-4 py-3.5 text-center">{getStatusBadge(q.status)}</td>
                      <td className="px-4 py-3.5 text-right space-x-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenPreview(q)}
                          title="Prévia / Imprimir Layout RD"
                          className="h-8 w-8 text-blue-900 hover:text-blue-950 hover:bg-blue-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDuplicate(q)}
                          title="Duplicar Orçamento"
                          className="h-8 w-8 text-slate-500 hover:text-blue-600"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Link to={`/orcamentos/${q.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar Orçamento"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        {hasPermission('orcamentos', 'delete') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(q.id)}
                            title="Excluir Orçamento"
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {!loading && filteredQuotes.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhum orçamento encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Document Preview RD Dialog */}
      {previewQuote && (
        <DocumentPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          type="orcamento"
          documentNumber={previewQuote.numero}
          title={previewQuote.ambiente || 'Orçamento Comercial RD'}
          client={previewQuote.expand?.cliente || null}
          items={previewItems}
          quote={previewQuote}
          enderecoExecucao={(previewQuote.expand as any)?.endereco_execucao || null}
        />
      )}

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja excluir este orçamento e todos os itens de ambientes associados?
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
