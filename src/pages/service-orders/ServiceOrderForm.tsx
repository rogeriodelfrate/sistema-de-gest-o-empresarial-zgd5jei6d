import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProductModel,
  ServiceOrderNoteModel,
  VehicleModel,
  SerialNumberModel,
  getNextSequence,
} from '@/types/erp'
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
  Car,
  Camera,
  PauseCircle,
  PlayCircle,
  QrCode,
  Eye,
  Printer,
  Package,
} from 'lucide-react'
import ServiceOrderPreviewDialog from '@/components/documents/ServiceOrderPreviewDialog'
import { ProductCombobox } from '@/components/products/ProductCombobox'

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
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [serials, setSerials] = useState<SerialNumberModel[]>([])
  const [notes, setNotes] = useState<ServiceOrderNoteModel[]>([])
  const [loading, setLoading] = useState(false)
  const [newNoteText, setNewNoteText] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [invoicePromptOpen, setInvoicePromptOpen] = useState(false)
  const [docPreviewOpen, setDocPreviewOpen] = useState(false)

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

  // Itens 17 e 18: Início, Fim, Foto, Pausas, Veículo, Número de Série
  const [horaInicio, setHoraInicio] = useState('08:30')
  const [horaFim, setHoraFim] = useState('17:30')
  const [fotoUrl, setFotoUrl] = useState('')
  const [veiculoUtilizado, setVeiculoUtilizado] = useState('')
  const [numeroSerieInstalado, setNumeroSerieInstalado] = useState('')
  const [pausas, setPausas] = useState<{ inicio: string; fim?: string; motivo: string }[]>([])
  const [novaPausaMotivo, setNovaPausaMotivo] = useState('')
  const [pausaEmAndamento, setPausaEmAndamento] = useState(false)

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, usersRes, rolesRes, prodRes, vehRes, serRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('users').getFullList(),
          pb.collection('user_roles').getFullList(),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
          pb.collection('vehicles').getFullList<VehicleModel>({ sort: 'placa' }),
          pb.collection('serial_numbers').getFullList<SerialNumberModel>({ sort: 'numero_serie' }),
        ])
        setCustomers(custRes)

        // Filtrar ou destacar usuários com perfil de Técnico
        const tecnicosOuAdmin = usersRes.filter((u: any) => {
          const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
          const roles = Array.isArray(r?.roles) ? r.roles : []
          return (
            u.email === 'rogeriodelfrate@gmail.com' ||
            r?.role === 'Admin' ||
            r?.nivel_acesso === 'Técnico' ||
            r?.nivel_acesso === 'Administrador' ||
            roles.includes('Técnico') ||
            roles.includes('Administrador')
          )
        })

        setUsersList((tecnicosOuAdmin.length > 0 ? tecnicosOuAdmin : usersRes) as any)
        setProducts(prodRes)
        setVehicles(vehRes)
        setSerials(serRes)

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
          setHoraInicio(rec.hora_inicio || '08:30')
          setHoraFim(rec.hora_fim || '17:30')
          setFotoUrl(rec.foto_url || '')
          setVeiculoUtilizado(rec.veiculo_utilizado || '')
          setNumeroSerieInstalado(rec.numero_serie_instalado || '')
          if (Array.isArray(rec.pausas_json)) setPausas(rec.pausas_json)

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
        hora_inicio: horaInicio,
        hora_fim: horaFim,
        foto_url: fotoUrl,
        veiculo_utilizado: veiculoUtilizado,
        numero_serie_instalado: numeroSerieInstalado,
        pausas_json: pausas,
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
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">
                  Atribuir a um Técnico
                </Label>
                {responsavel && (
                  <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-1.5 py-0.2 rounded border border-teal-200">
                    Atribuída
                  </span>
                )}
              </div>
              <div className="flex gap-1.5">
                <Select
                  value={responsavel || 'none'}
                  onValueChange={(val) => setResponsavel(val === 'none' ? '' : val)}
                >
                  <SelectTrigger className="h-9 text-xs flex-1">
                    <SelectValue placeholder="Selecione o técnico responsável..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não atribuída (Pendente de atribuição)</SelectItem>
                    {usersList.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name || u.email}{' '}
                        {u.email === 'rogeriodelfrate@gmail.com' ? '(Admin/Técnico)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {user && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-[11px] border-slate-300 shrink-0"
                    onClick={() => setResponsavel(user.id)}
                    title="Atribuir esta OS a mim mesmo"
                  >
                    Atribuir a mim
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                Ordens não atribuídas ficam visíveis somente para supervisores, gestores e
                administradores.
              </p>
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

        {/* Item 18: Início, Fim, Foto, Pausas e Veículo Utilizado */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-900" />
              Controle de Execução em Campo (Item 18 & 17)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Hora Início da Atividade
                </Label>
                <Input
                  type="time"
                  value={horaInicio}
                  onChange={(e) => setHoraInicio(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Hora Fim da Atividade
                </Label>
                <Input
                  type="time"
                  value={horaFim}
                  onChange={(e) => setHoraFim(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Car className="h-3.5 w-3.5 text-blue-900" /> Veículo Utilizado
                </Label>
                <Select
                  value={veiculoUtilizado || 'none'}
                  onValueChange={(val) => setVeiculoUtilizado(val === 'none' ? '' : val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o veículo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum veículo alocado</SelectItem>
                    {vehicles.map((v) => (
                      <SelectItem key={v.id} value={`${v.placa} - ${v.marca_modelo}`}>
                        {v.placa} ({v.marca_modelo})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Item 17: Número de série instalado */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <QrCode className="h-3.5 w-3.5 text-blue-900" /> Nº de Série Instalado
                </Label>
                <Input
                  value={numeroSerieInstalado}
                  onChange={(e) => setNumeroSerieInstalado(e.target.value)}
                  placeholder="Ex: SN-CAM-01992"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            {/* Foto do Serviço / Evidência */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Camera className="h-3.5 w-3.5 text-blue-900" /> Foto da Instalação / Registro em
                Campo (URL)
              </Label>
              <div className="flex gap-3 items-center">
                <Input
                  value={fotoUrl}
                  onChange={(e) => setFotoUrl(e.target.value)}
                  placeholder="https://exemplo.com/foto-painel-cftv.jpg"
                  className="h-9 text-xs flex-1"
                />
                {fotoUrl && (
                  <div className="h-9 w-9 rounded border overflow-hidden shrink-0 bg-slate-100 flex items-center justify-center">
                    <img
                      src={fotoUrl}
                      alt="Foto OS"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        ;(e.target as HTMLElement).style.display = 'none'
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Controle de Pausas (Item 18) */}
            <div className="p-3 bg-slate-50 border rounded space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <PauseCircle className="h-4 w-4 text-amber-600" /> Registro de Pausas na Atividade
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    value={novaPausaMotivo}
                    onChange={(e) => setNovaPausaMotivo(e.target.value)}
                    placeholder="Motivo (Ex: Almoço / Chuva / Falta de energia)"
                    className="h-7 text-xs w-60 bg-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (!novaPausaMotivo.trim()) return
                      const nowTime = new Date().toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                      setPausas((prev) => [
                        ...prev,
                        { inicio: nowTime, fim: '', motivo: novaPausaMotivo },
                      ])
                      setNovaPausaMotivo('')
                    }}
                    className="h-7 text-[11px] bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    + Iniciar Pausa
                  </Button>
                </div>
              </div>

              {pausas.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {pausas.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs bg-white p-2 rounded border"
                    >
                      <span className="text-slate-700 font-medium">{p.motivo}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-slate-500">Início: {p.inicio}</span>
                        {p.fim ? (
                          <span className="font-mono text-slate-500">Fim: {p.fim}</span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const nowTime = new Date().toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                              setPausas((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, fim: nowTime } : item,
                                ),
                              )
                            }}
                            className="h-6 text-[10px] text-emerald-700 border-emerald-300"
                          >
                            Finalizar Pausa
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setPausas((prev) => prev.filter((_, i) => i !== idx))}
                          className="h-5 w-5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
                Adicione materiais, peças ou serviços com quantidade e valores. Materiais terão
                baixa automática no estoque.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ProductCombobox
                products={products}
                allProducts={products}
                onSelectProduct={(pId) => addItem(pId)}
                placeholder="+ Adicionar Material / Peça / Serviço..."
                className="w-80"
                extraAction={{
                  label: '+ Inserir Material / Peça Manual...',
                  onSelect: () => {
                    setItems((prev) => [
                      ...prev,
                      {
                        produtoId: '',
                        tipo: 'produto',
                        nome: 'Material / Peça Diversa',
                        quantidade: 1,
                        preco: 0,
                        subtotal: 0,
                      },
                    ])
                  },
                }}
              />
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center text-xs bg-slate-50 p-2 rounded"
              >
                <div className="col-span-12 sm:col-span-2">
                  <Select
                    value={it.tipo}
                    onValueChange={(val: 'produto' | 'servico') => updateItem(idx, { tipo: val })}
                  >
                    <SelectTrigger className="h-8 text-[11px] bg-white font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="produto">Material / Peça</SelectItem>
                      <SelectItem value="servico">Serviço Técnico</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-12 sm:col-span-4">
                  <Input
                    value={it.nome}
                    onChange={(e) => updateItem(idx, { nome: e.target.value })}
                    placeholder="Descrição do material ou serviço..."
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
            type="button"
            onClick={() => setDocPreviewOpen(true)}
            variant="outline"
            className="text-xs border-blue-900/40 text-blue-950 bg-blue-50/60 hover:bg-blue-100"
          >
            <Eye className="mr-1.5 h-3.5 w-3.5 text-blue-900" /> Ver Documento / PDF
          </Button>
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

      {/* Modal de Prévia e Impressão de PDF para o Cliente */}
      <ServiceOrderPreviewDialog
        open={docPreviewOpen}
        onOpenChange={setDocPreviewOpen}
        order={{
          numero,
          cliente,
          descricao,
          responsavel,
          prioridade,
          status,
          data_abertura: dataAbertura,
          data_conclusao: dataConclusao,
          total: totalOS,
          hora_inicio: horaInicio,
          hora_fim: horaFim,
          veiculo_utilizado: veiculoUtilizado,
          numero_serie_instalado: numeroSerieInstalado,
        }}
        client={customers.find((c) => c.id === cliente) || null}
        items={items.map((it) => {
          const p = products.find((prod) => prod.id === it.produtoId)
          return {
            id: it.id,
            produtoId: it.produtoId,
            tipo: it.tipo,
            nome: it.nome,
            quantidade: it.quantidade,
            unidade: p?.unidade_medida || (it.tipo === 'produto' ? 'UN' : 'SV'),
            preco: it.preco,
            subtotal: it.subtotal,
          }
        })}
        notes={notes}
        responsavelNome={usersList.find((u) => u.id === responsavel)?.name || undefined}
      />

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
