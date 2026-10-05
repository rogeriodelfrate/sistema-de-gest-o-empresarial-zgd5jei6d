import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel, ProductModel, ServiceOrderNoteModel, getNextSequence } from '@/types/erp'
import { formatCurrency, formatDateTime } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Clock,
  MessageSquare,
  Receipt,
  Boxes,
  Loader2,
  CheckCircle2,
} from 'lucide-react'

interface OSItem {
  id?: string
  produtoId: string
  tipo: 'produto' | 'servico'
  nome: string
  quantidade: number
  preco: number
  subtotal: number
}

export default function ServiceOrderForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [usersList, setUsersList] = useState<{ id: string; name?: string; email: string }[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [notes, setNotes] = useState<ServiceOrderNoteModel[]>([])
  const [loading, setLoading] = useState(false)
  const [newNoteText, setNewNoteText] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [invoicePromptOpen, setInvoicePromptOpen] = useState(false)

  // Form Fields
  const [numero, setNumero] = useState('')
  const [cliente, setCliente] = useState('')
  const [descricao, setDescricao] = useState('')
  const [responsavel, setResponsavel] = useState('')
  const [prioridade, setPrioridade] = useState<'Baixa' | 'Media' | 'Alta' | 'Urgente'>('Media')
  const [status, setStatus] = useState<
    'Aberta' | 'Em Andamento' | 'Aguardando Pecas' | 'Concluida' | 'Cancelada'
  >('Aberta')
  const [dataAbertura, setDataAbertura] = useState(new Date().toISOString().slice(0, 10))
  const [dataConclusao, setDataConclusao] = useState('')
  const [items, setItems] = useState<OSItem[]>([])

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, usersRes, prodRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('users').getFullList(),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
        ])
        setCustomers(custRes)
        setUsersList(usersRes as any)
        setProducts(prodRes)

        if (id) {
          const rec = await pb.collection('service_orders').getOne(id)
          setNumero(rec.numero)
          setCliente(rec.cliente || '')
          setDescricao(rec.descricao || '')
          setResponsavel(rec.responsavel || '')
          setPrioridade(rec.prioridade || 'Media')
          setStatus(rec.status || 'Aberta')
          setDataAbertura(rec.data_abertura ? rec.data_abertura.slice(0, 10) : '')
          setDataConclusao(rec.data_conclusao ? rec.data_conclusao.slice(0, 10) : '')

          // Carregar Itens da OS
          const osItems = await pb.collection('service_order_items').getFullList({
            filter: `os = "${id}"`,
            expand: 'produto',
          })
          setItems(
            osItems.map((i: any) => ({
              id: i.id,
              produtoId: i.produto || '',
              tipo: i.tipo_item || 'produto',
              nome: i.nome_item || '',
              quantidade: i.quantidade || 1,
              preco: i.preco_unitario || 0,
              subtotal: i.subtotal || 0,
            })),
          )

          // Carregar Notas / Apontamentos
          const osNotes = await pb
            .collection('service_order_notes')
            .getList<ServiceOrderNoteModel>(1, 10, {
              filter: `os = "${id}"`,
              sort: '-created',
              expand: 'criado_por',
            })
          setNotes(osNotes.items)
        } else {
          const num = await getNextSequence('service_orders', 'OS')
          setNumero(num)
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  const addItem = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId)
    if (!prod) return
    setItems((prev) => [
      ...prev,
      {
        produtoId: prod.id,
        tipo: prod.tipo === 'Produto' ? 'produto' : 'servico',
        nome: prod.nome,
        quantidade: 1,
        preco: prod.preco_venda || 0,
        subtotal: prod.preco_venda || 0,
      },
    ])
  }

  const updateItem = (index: number, fields: Partial<OSItem>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it
        const updated = { ...it, ...fields }
        updated.subtotal = updated.quantidade * updated.preco
        return updated
      }),
    )
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const totalOS = items.reduce((acc, it) => acc + it.subtotal, 0)

  const handleAddNote = async () => {
    if (!newNoteText.trim() || !id) return
    setAddingNote(true)
    try {
      const rec = await pb.collection('service_order_notes').create({
        os: id,
        texto: newNoteText,
        criado_por: user?.id || null,
      })
      const fullRec = await pb
        .collection('service_order_notes')
        .getOne<ServiceOrderNoteModel>(rec.id, {
          expand: 'criado_por',
        })
      setNotes((prev) => [fullRec, ...prev])
      setNewNoteText('')
      toast({ title: 'Apontamento registrado com sucesso.' })
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    } finally {
      setAddingNote(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cliente) {
      toast({ title: 'Atenção', description: 'Selecione um cliente.', variant: 'destructive' })
      return
    }

    setLoading(true)
    try {
      const payload = {
        numero,
        cliente,
        descricao,
        responsavel: responsavel || null,
        prioridade,
        status,
        data_abertura: dataAbertura,
        data_conclusao:
          status === 'Concluida'
            ? dataConclusao || new Date().toISOString().slice(0, 10)
            : dataConclusao || null,
        total: totalOS,
      }

      let osId = id

      if (isEditing && id) {
        await pb.collection('service_orders').update(id, payload)
      } else {
        const created = await pb.collection('service_orders').create(payload)
        osId = created.id
      }

      // Se for edição, limpar itens antigos e regravá-los
      if (isEditing && id) {
        const old = await pb
          .collection('service_order_items')
          .getFullList({ filter: `os = "${id}"` })
        for (const o of old) await pb.collection('service_order_items').delete(o.id)
      }

      // Gravar itens da OS e se for produto físico, dar baixa no estoque
      for (const it of items) {
        await pb.collection('service_order_items').create({
          os: osId,
          produto: it.produtoId || null,
          tipo_item: it.tipo,
          nome_item: it.nome,
          quantidade: it.quantidade,
          preco_unitario: it.preco,
          subtotal: it.subtotal,
        })

        // Dar baixa no estoque se for item do tipo produto
        if (it.tipo === 'produto' && it.produtoId) {
          try {
            await pb.collection('stock_movements').create({
              produto: it.produtoId,
              tipo: 'saida',
              quantidade: it.quantidade,
              motivo: 'os',
              data: new Date().toISOString(),
              observacoes: `Baixa automática gerada pela OS ${numero}`,
              usuario: user?.id || null,
            })
          } catch (stkErr) {
            console.error('Falha ao movimentar estoque:', stkErr)
          }
        }
      }

      toast({ title: 'Ordem de Serviço salva com sucesso!' })

      // Se concluída, oferecer gerar fatura
      if (status === 'Concluida') {
        setInvoicePromptOpen(true)
      } else {
        navigate('/ordens-servico')
      }
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleGenerateInvoiceFromOS = async () => {
    try {
      const invNum = await getNextSequence('invoices', 'NFS')
      const inv = await pb.collection('invoices').create({
        numero: invNum,
        cliente,
        tipo: 'servico',
        data_emissao: new Date().toISOString().slice(0, 10),
        data_vencimento: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        status: 'Rascunho',
        valor: totalOS,
        custo_total: 0,
        margem: 100,
        provedor: 'manual',
        link_os: id,
        observacoes: `Fatura gerada a partir da conclusão da OS ${numero}`,
      })

      // Inserir itens na fatura
      for (const it of items) {
        await pb.collection('invoice_items').create({
          fatura: inv.id,
          produto: it.produtoId || null,
          nome_item: it.nome,
          quantidade: it.quantidade,
          preco_unitario: it.preco,
          subtotal: it.subtotal,
        })
      }

      toast({
        title: 'Fatura gerada com sucesso!',
        description: `Fatura ${invNum} criada em Rascunho.`,
      })
      navigate('/financeiro/faturas')
    } catch (err: any) {
      toast({ title: 'Erro ao gerar fatura', description: err?.message, variant: 'destructive' })
      navigate('/ordens-servico')
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      <div className="flex items-center gap-3">
        <Link to="/ordens-servico">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar OS ${numero}` : 'Nova Ordem de Serviço'}
          </h2>
          <p className="text-xs text-slate-500">
            Cadastre os dados da ordem, aloque materiais com baixa em estoque e registre
            apontamentos.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Identificação */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados da Ordem de Serviço
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da OS</Label>
              <Input
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <Select value={cliente} onValueChange={(val) => setCliente(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o cliente atendido..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_razao}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Serviço / Demanda
              </Label>
              <Input
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Instalação e teste de painel elétrico na sede do cliente"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Técnico Responsável</Label>
              <Select
                value={responsavel || 'none'}
                onValueChange={(val) => setResponsavel(val === 'none' ? '' : val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum Responsável</SelectItem>
                  {usersList.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Prioridade</Label>
              <Select value={prioridade} onValueChange={(val: any) => setPrioridade(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Baixa">Baixa</SelectItem>
                  <SelectItem value="Media">Média</SelectItem>
                  <SelectItem value="Alta">Alta</SelectItem>
                  <SelectItem value="Urgente">Urgente</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status da OS</Label>
              <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                <SelectTrigger className="h-9 text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Aberta">Aberta</SelectItem>
                  <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                  <SelectItem value="Aguardando Pecas">Aguardando Peças</SelectItem>
                  <SelectItem value="Concluida">Concluída</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Abertura</Label>
              <Input
                type="date"
                value={dataAbertura}
                onChange={(e) => setDataAbertura(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Conclusão</Label>
              <Input
                type="date"
                value={dataConclusao}
                onChange={(e) => setDataConclusao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </CardContent>
        </Card>

        {/* Peças, Materiais & Mão de Obra */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900">
                Itens, Peças e Serviços Aplicados
              </CardTitle>
              <span className="text-[11px] text-slate-400">
                Produtos selecionados terão baixa registrada no estoque ao salvar.
              </span>
            </div>
            <Select onValueChange={(pId) => addItem(pId)}>
              <SelectTrigger className="h-8 text-xs w-56">
                <SelectValue placeholder="+ Adicionar Peça / Serviço..." />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    [{p.tipo === 'Produto' ? 'PROD' : 'SERV'}] {p.nome} (
                    {formatCurrency(p.preco_venda)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center text-xs bg-slate-50 p-2 rounded"
              >
                <div className="col-span-12 sm:col-span-5">
                  <Input
                    value={it.nome}
                    onChange={(e) => updateItem(idx, { nome: e.target.value })}
                    className="h-8 text-xs bg-white font-medium"
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <Input
                    type="number"
                    min="0.1"
                    step="any"
                    value={it.quantidade}
                    onChange={(e) =>
                      updateItem(idx, { quantidade: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="Qtd"
                    className="h-8 text-xs bg-white text-center"
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={it.preco}
                    onChange={(e) => updateItem(idx, { preco: parseFloat(e.target.value) || 0 })}
                    placeholder="Preço R$"
                    className="h-8 text-xs bg-white text-right"
                  />
                </div>
                <div className="col-span-3 sm:col-span-2 text-right font-bold text-slate-900">
                  {formatCurrency(it.subtotal)}
                </div>
                <div className="col-span-1 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeItem(idx)}
                    className="h-7 w-7 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}

            {items.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed rounded-lg">
                Nenhum item ou serviço alocado nesta OS.
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <div className="text-right">
                <span className="text-xs text-slate-500 mr-2">Valor Total da OS:</span>
                <span className="text-base font-bold text-teal-800 font-mono">
                  {formatCurrency(totalOS)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Apontamentos / Notas Técnicas (Apenas em Edição) */}
        {isEditing && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-teal-700" />
                Apontamentos & Histórico Técnico
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex gap-2">
                <Textarea
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Escreva um apontamento técnico (ex: Realizado teste de carga com sucesso, pendente disjuntor reserva)..."
                  className="text-xs min-h-[60px]"
                />
                <Button
                  type="button"
                  onClick={handleAddNote}
                  disabled={addingNote || !newNoteText.trim()}
                  className="h-auto bg-teal-700 hover:bg-teal-800 text-white text-xs px-4"
                >
                  Registrar
                </Button>
              </div>

              <div className="space-y-2 pt-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 bg-slate-50 rounded-md border border-slate-100 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {n.expand?.criado_por?.name || n.expand?.criado_por?.email || 'Técnico'}
                      </span>
                      <span>{formatDateTime(n.created)}</span>
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap">{n.texto}</p>
                  </div>
                ))}
                {notes.length === 0 && (
                  <div className="text-center py-4 text-xs text-slate-400">
                    Nenhum apontamento adicionado até o momento.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to="/ordens-servico">
            <Button type="button" variant="outline" className="text-xs">
              Cancelar
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={loading}
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" /> Salvar Ordem de Serviço
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Dialog: Concluída -> Deseja gerar Fatura? */}
      <Dialog open={invoicePromptOpen} onOpenChange={setInvoicePromptOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              OS Concluída! Deseja gerar fatura financeira?
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            A ordem de serviço foi marcada como concluída. Deseja criar uma fatura rascunho no
            módulo Financeiro com os itens e valor total de{' '}
            <strong>{formatCurrency(totalOS)}</strong>?
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => navigate('/ordens-servico')}>
              Apenas Concluir OS
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              onClick={handleGenerateInvoiceFromOS}
            >
              <Receipt className="mr-1.5 h-3.5 w-3.5" /> Gerar Fatura Agora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
