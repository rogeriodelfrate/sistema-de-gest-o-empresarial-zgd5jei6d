import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { SerialNumberModel, ProductModel, CustomerModel, ServiceOrderModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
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
  QrCode,
  Search,
  ShieldCheck,
  MapPin,
  Edit2,
  Trash2,
  Printer,
  Sparkles,
  Check,
} from 'lucide-react'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import {
  generateInternalSerialNumber,
  printEquipmentLabel,
  generateQrCodeDataUrl,
} from '@/services/labelPrintService'

export default function SerialNumbersModule() {
  const [serials, setSerials] = useState<SerialNumberModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [orders, setOrders] = useState<ServiceOrderModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSerial, setEditingSerial] = useState<SerialNumberModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()

  const [equipmentMode, setEquipmentMode] = useState<'catalog' | 'custom'>('catalog')
  const [formData, setFormData] = useState({
    numero_serie: '',
    produto: '',
    descricao_equipamento: '',
    cliente: '',
    ordem_servico: '',
    local_instalacao: '',
    data_instalacao: new Date().toISOString().split('T')[0],
    garantia_meses: 12,
    data_fim_garantia: '',
    status: 'Instalado' as any,
    observacoes: '',
    aplicar_inventario_cliente: true,
  })

  // Estado para preview/impressão de etiqueta
  const [labelModal, setLabelModal] = useState<{
    open: boolean
    serialNumber: string
    descricao: string
    clienteNome?: string
    localInstalacao?: string
    data?: string
    geradoInternamente?: boolean
    qrCodeDataUrl?: string
  } | null>(null)
  const [generatingSerial, setGeneratingSerial] = useState(false)

  const loadData = async () => {
    try {
      setLoading(true)
      const [sRes, pRes, cRes, oRes] = await Promise.all([
        pb.collection('serial_numbers').getFullList<SerialNumberModel>({
          sort: '-created',
          expand: 'produto,cliente',
        }),
        pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('service_orders').getFullList<ServiceOrderModel>({ sort: '-created' }),
      ])
      setSerials(sRes)
      setProducts(pRes)
      setCustomers(cRes)
      setOrders(oRes)
      if (pRes.length > 0 && !formData.produto && !formData.descricao_equipamento) {
        setFormData((prev) => ({ ...prev, produto: pRes[0].id }))
      }
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Falha ao carregar números de série.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenDialog = (s?: SerialNumberModel) => {
    if (s) {
      setEditingSerial(s)
      // Se não tem produto vinculado mas tem descricao_equipamento, abre em modo avulso/custom
      const isCustom = !s.produto && Boolean(s.descricao_equipamento)
      setEquipmentMode(isCustom ? 'custom' : 'catalog')
      setFormData({
        numero_serie: s.numero_serie,
        produto: s.produto || '',
        descricao_equipamento: s.descricao_equipamento || '',
        cliente: s.cliente || '',
        ordem_servico: s.ordem_servico || '',
        local_instalacao: s.local_instalacao || '',
        data_instalacao: s.data_instalacao ? s.data_instalacao.split('T')[0] : '',
        garantia_meses: s.garantia_meses || 12,
        data_fim_garantia: s.data_fim_garantia ? s.data_fim_garantia.split('T')[0] : '',
        status: s.status || 'Instalado',
        observacoes: s.observacoes || '',
        aplicar_inventario_cliente: false,
      })
    } else {
      setEditingSerial(null)
      setEquipmentMode('catalog')
      const now = new Date()
      const endG = new Date()
      endG.setMonth(now.getMonth() + 12)
      setFormData({
        numero_serie: '',
        produto: products[0]?.id || '',
        descricao_equipamento: '',
        cliente: '',
        ordem_servico: '',
        local_instalacao: '',
        data_instalacao: now.toISOString().split('T')[0],
        garantia_meses: 12,
        data_fim_garantia: endG.toISOString().split('T')[0],
        status: 'Instalado',
        observacoes: '',
        aplicar_inventario_cliente: true,
      })
    }
    setDialogOpen(true)
  }

  const handleGenerateSerial = async () => {
    try {
      setGeneratingSerial(true)
      const generated = await generateInternalSerialNumber()
      setFormData((prev) => ({ ...prev, numero_serie: generated }))
      toast({
        title: 'Número gerado com sucesso!',
        description: `Código sequencial patrimonial: ${generated}`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao gerar número de série',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setGeneratingSerial(false)
    }
  }

  const handleOpenLabelModal = async (s: SerialNumberModel) => {
    const prodNome = s.expand?.produto?.nome || s.descricao_equipamento?.trim() || 'Equipamento'
    const cliNome = s.expand?.cliente?.nome_fantasia || s.expand?.cliente?.nome_razao || ''
    const qrUrl = await generateQrCodeDataUrl(s.numero_serie)

    setLabelModal({
      open: true,
      serialNumber: s.numero_serie,
      descricao: prodNome,
      clienteNome: cliNome,
      localInstalacao: s.local_instalacao,
      data: s.data_instalacao
        ? formatDate(s.data_instalacao)
        : formatDate(new Date().toISOString()),
      geradoInternamente: s.numero_serie.startsWith('RDE-'),
      qrCodeDataUrl: qrUrl,
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const numSerie = formData.numero_serie.trim()
    const selectedProd = equipmentMode === 'catalog' ? formData.produto : ''
    const customDesc = formData.descricao_equipamento.trim()

    if (!numSerie) {
      toast({
        title: 'Atenção',
        description: 'Número de série é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    if (equipmentMode === 'catalog' && !selectedProd) {
      toast({
        title: 'Atenção',
        description: 'Selecione um produto da lista ou alterne para digitação livre.',
        variant: 'destructive',
      })
      return
    }

    if (equipmentMode === 'custom' && !customDesc) {
      toast({
        title: 'Atenção',
        description: 'Informe a descrição do equipamento digitado.',
        variant: 'destructive',
      })
      return
    }

    try {
      const { aplicar_inventario_cliente, ...serialFields } = formData
      const payload: Record<string, any> = {
        ...serialFields,
        numero_serie: numSerie,
        produto: equipmentMode === 'catalog' && selectedProd ? selectedProd : null,
        descricao_equipamento:
          equipmentMode === 'custom'
            ? customDesc
            : products.find((p) => p.id === selectedProd)?.nome || customDesc || null,
        cliente: formData.cliente || null,
        ordem_servico: formData.ordem_servico || null,
      }

      if (editingSerial) {
        await pb.collection('serial_numbers').update<SerialNumberModel>(editingSerial.id, payload)
        toast({ title: 'Número de série atualizado!' })
      } else {
        await pb.collection('serial_numbers').create<SerialNumberModel>(payload)
        toast({ title: 'Número de série registrado!' })
      }

      // Se a opção "Aplicar ao inventário do cliente" estiver marcada e houver cliente selecionado
      if (formData.aplicar_inventario_cliente && formData.cliente) {
        const prodObj = products.find((p) => p.id === selectedProd)
        const descResolved =
          (equipmentMode === 'catalog' ? prodObj?.nome : customDesc) ||
          customDesc ||
          prodObj?.nome ||
          formData.observacoes ||
          'Equipamento'
        const isGeradoInternamente = numSerie.startsWith('RDE-')

        try {
          // Verificar se já existe item de inventário com esse número para o cliente
          const existingInv = await pb.collection('client_inventory_items').getFullList({
            filter: `cliente = '${formData.cliente}' && numero_serie = '${numSerie}'`,
          })

          if (existingInv.length === 0) {
            await pb.collection('client_inventory_items').create({
              cliente: formData.cliente,
              descricao: descResolved,
              numero_serie: numSerie,
              data_instalacao: formData.data_instalacao || undefined,
              pre_existente: false,
              local_instalacao: formData.local_instalacao || '',
              observacoes: formData.observacoes || '',
              gerado_internamente: isGeradoInternamente,
            })
            toast({
              title: 'Item aplicado ao inventário do cliente!',
              description: `Registrado na aba Inventário de ${customers.find((c) => c.id === formData.cliente)?.nome_fantasia || 'Cliente'}.`,
            })
          }
        } catch (invErr) {
          console.warn('Aviso ao sincronizar inventário do cliente:', invErr)
        }
      }

      setDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('serial_numbers').delete(deleteId)
      toast({ title: 'Número de série excluído.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = serials.filter(
    (s) =>
      s.numero_serie?.toLowerCase().includes(search.toLowerCase()) ||
      s.local_instalacao?.toLowerCase().includes(search.toLowerCase()) ||
      s.descricao_equipamento?.toLowerCase().includes(search.toLowerCase()) ||
      s.expand?.produto?.nome?.toLowerCase().includes(search.toLowerCase()) ||
      s.expand?.cliente?.nome_razao?.toLowerCase().includes(search.toLowerCase()) ||
      s.expand?.cliente?.nome_fantasia?.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-blue-900" /> Números de Série, Instalação & Garantia
            (Item 17)
          </h2>
          <p className="text-xs text-slate-500">
            Rastreabilidade de equipamentos instalados em clientes, vinculação a Ordem de Serviço e
            validade de garantia.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Registrar Número de Série
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por serial, produto, cliente ou local..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs h-9"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nº de Série</th>
                  <th className="px-4 py-3">Produto / Equipamento</th>
                  <th className="px-4 py-3">Cliente Destino</th>
                  <th className="px-4 py-3">Local de Instalação (OS)</th>
                  <th className="px-4 py-3">Fim da Garantia</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const isExpired =
                    s.data_fim_garantia && new Date(s.data_fim_garantia) < new Date()
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-blue-900">
                        {s.numero_serie}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>
                          <span>
                            {s.expand?.produto?.nome ||
                              s.descricao_equipamento ||
                              'Equipamento não especificado'}
                          </span>
                          {s.descricao_equipamento && !s.expand?.produto && (
                            <span className="ml-1.5 inline-block text-[9px] px-1 py-0 rounded font-semibold text-amber-800 bg-amber-100">
                              Avulso
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {s.expand?.cliente?.nome_fantasia || s.expand?.cliente?.nome_razao || (
                          <span className="text-slate-400">Em estoque da empresa</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{s.local_instalacao || 'Local não informado'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {s.data_fim_garantia ? (
                          <span
                            className={isExpired ? 'text-rose-600 font-bold' : 'text-slate-800'}
                          >
                            {formatDate(s.data_fim_garantia)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          className={
                            isExpired
                              ? 'bg-rose-100 text-rose-800'
                              : s.status === 'Instalado'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-blue-100 text-blue-800'
                          }
                        >
                          {isExpired ? 'Garantia Expirada' : s.status || 'Instalado'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenLabelModal(s)}
                          className="h-8 px-2 text-xs text-blue-900 border-blue-200 hover:bg-blue-50"
                          title="Imprimir Etiqueta com QR Code"
                        >
                          <Printer className="h-3.5 w-3.5 mr-1" /> Etiqueta
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenDialog(s)}
                          className="h-8 w-8 text-slate-600 hover:text-blue-900"
                          title="Editar"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(s.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhum número de série cadastrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className="max-w-md"
          onInteractOutside={(e) => {
            const target = e.target as HTMLElement | null
            if (
              target?.closest?.('[data-customer-combobox-portal="true"]') ||
              target?.closest?.('[data-portal-combobox="true"]')
            ) {
              e.preventDefault()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingSerial ? 'Editar Número de Série' : 'Registrar Número de Série'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">
                  Número de Série / MAC / Tag *
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleGenerateSerial}
                  disabled={generatingSerial}
                  className="h-6 px-1.5 text-[11px] text-blue-900 font-semibold hover:bg-blue-50"
                  title="Gerar automaticamente serial sequencial para equipamentos sem código do fabricante"
                >
                  <Sparkles className="h-3 w-3 mr-1 text-blue-600" />
                  {generatingSerial ? 'Gerando...' : 'Gerar Novo Serial RDE'}
                </Button>
              </div>
              <Input
                value={formData.numero_serie}
                onChange={(e) =>
                  setFormData({ ...formData, numero_serie: e.target.value.toUpperCase() })
                }
                placeholder="Ex: SN-CAM-2024-998822 ou RDE-2025-000001"
                required
                className="h-9 text-xs font-mono font-bold"
              />
              <p className="text-[10px] text-slate-500">
                Para equipamentos sem número de série original de fábrica, clique em &ldquo;Gerar
                Novo Serial RDE&rdquo;.
              </p>
            </div>

            {/* Equipamento / Produto Híbrido: Catálogo vs Digitação Livre */}
            <div className="space-y-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-800">
                  Equipamento / Produto *
                </Label>
                <div className="inline-flex rounded-md shadow-2xs border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEquipmentMode('catalog')
                      if (!formData.produto && products.length > 0) {
                        setFormData((prev) => ({ ...prev, produto: products[0].id }))
                      }
                    }}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      equipmentMode === 'catalog'
                        ? 'bg-blue-900 text-white font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Escolher da Lista
                  </button>
                  <button
                    type="button"
                    onClick={() => setEquipmentMode('custom')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      equipmentMode === 'custom'
                        ? 'bg-blue-900 text-white font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Digitar Livremente
                  </button>
                </div>
              </div>

              {equipmentMode === 'catalog' ? (
                <div className="space-y-1">
                  <Select
                    value={formData.produto}
                    onValueChange={(val) => {
                      const p = products.find((prod) => prod.id === val)
                      setFormData({
                        ...formData,
                        produto: val,
                        descricao_equipamento: p ? p.nome : formData.descricao_equipamento,
                      })
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue placeholder="Selecione o produto do catálogo..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      {products.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.codigo} - {p.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-slate-500">
                    Selecione um item pré-cadastrado no catálogo de produtos.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <Input
                    value={formData.descricao_equipamento}
                    onChange={(e) =>
                      setFormData({ ...formData, descricao_equipamento: e.target.value })
                    }
                    placeholder="Ex.: Câmera IP Dome 4MP Hikvision DS-2CD2143G2 ou Central Choque JFL"
                    className="h-9 text-xs bg-white font-medium"
                    autoFocus
                  />
                  <p className="text-[10px] text-slate-500">
                    Permite registrar equipamentos avulsos, modelos especiais ou patrimônio sem
                    vínculo direto ao catálogo.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Cliente Instalado</Label>
              <CustomerCombobox
                customers={customers}
                value={formData.cliente}
                onChange={(val) => setFormData({ ...formData, cliente: val })}
                placeholder="Selecione o cliente (ou deixe vazio para Estoque)..."
                clearLabel="Em Estoque da Empresa (sem cliente)"
              />
              {formData.cliente && (
                <label className="flex items-center gap-2 pt-1 text-[11px] text-blue-900 cursor-pointer font-medium select-none">
                  <input
                    type="checkbox"
                    checked={formData.aplicar_inventario_cliente}
                    onChange={(e) =>
                      setFormData({ ...formData, aplicar_inventario_cliente: e.target.checked })
                    }
                    className="rounded border-slate-300 text-blue-900 focus:ring-blue-800"
                  />
                  <span>
                    Aplicar automaticamente este serial à aba <strong>Inventário</strong> deste
                    cliente
                  </span>
                </label>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Local da Instalação no Cliente
              </Label>
              <Input
                value={formData.local_instalacao}
                onChange={(e) => setFormData({ ...formData, local_instalacao: e.target.value })}
                placeholder="Ex: Guarita Principal / Rack 2º Subsolo / Portão Social"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data Instalação</Label>
                <Input
                  type="date"
                  value={formData.data_instalacao}
                  onChange={(e) => setFormData({ ...formData, data_instalacao: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Garantia (Meses)</Label>
                <Input
                  type="number"
                  value={formData.garantia_meses}
                  onChange={(e) => {
                    const m = parseInt(e.target.value) || 12
                    const end = new Date(formData.data_instalacao || new Date())
                    end.setMonth(end.getMonth() + m)
                    setFormData({
                      ...formData,
                      garantia_meses: m,
                      data_fim_garantia: end.toISOString().split('T')[0],
                    })
                  }}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Data Fim da Garantia</Label>
              <Input
                type="date"
                value={formData.data_fim_garantia}
                onChange={(e) => setFormData({ ...formData, data_fim_garantia: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Serial
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">Deseja excluir este registro de número de série?</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Pré-visualização e Impressão de Etiqueta com QR Code (Item 4) */}
      <Dialog open={!!labelModal?.open} onOpenChange={(open) => !open && setLabelModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Printer className="h-5 w-5 text-blue-900" /> Etiqueta com QR Code
            </DialogTitle>
          </DialogHeader>

          {labelModal && (
            <div className="space-y-4 py-2 text-xs">
              {/* Card visual da etiqueta fiel à impressão */}
              <div className="border-2 border-slate-900 rounded-lg p-3 bg-white shadow-xs space-y-2">
                <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1.5">
                  <span className="font-black text-slate-900 text-[11px] tracking-wide">
                    RD ENGENHARIA &amp; SEGURANÇA
                  </span>
                  <Badge className="bg-slate-900 text-white text-[9px] font-bold">
                    {labelModal.geradoInternamente ? 'PATRIMÔNIO INTERNO' : 'EQUIPAMENTO'}
                  </Badge>
                </div>

                <div className="flex items-center gap-3 py-1">
                  {labelModal.qrCodeDataUrl ? (
                    <div className="w-20 h-20 shrink-0 bg-white p-1 border border-slate-200 rounded flex items-center justify-center">
                      <img
                        src={labelModal.qrCodeDataUrl}
                        alt="QR Code"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : null}
                  <div className="flex-1 space-y-1">
                    <div className="bg-slate-100 p-1.5 rounded border border-dashed border-slate-400">
                      <span className="text-[9px] text-slate-500 uppercase font-bold block">
                        Nº de Série / Patrimônio
                      </span>
                      <strong className="text-sm font-mono font-black text-slate-900 block break-all">
                        {labelModal.serialNumber}
                      </strong>
                    </div>
                    <div className="font-bold text-slate-800 text-[11px] line-clamp-2">
                      {labelModal.descricao}
                    </div>
                    {labelModal.clienteNome && (
                      <div className="text-slate-600 text-[10px] truncate">
                        <strong>Cliente:</strong> {labelModal.clienteNome}
                      </div>
                    )}
                    {labelModal.localInstalacao && (
                      <div className="text-slate-600 text-[10px] truncate">
                        <strong>Local:</strong> {labelModal.localInstalacao}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-between text-[9px] text-slate-500 border-t border-slate-200 pt-1">
                  <span>Data: {labelModal.data}</span>
                  <span>Sistema RD Mini-ERP</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 text-center">
                Dimensionada para impressão em etiqueta adesiva comum ou impressora térmica (Argox,
                Zebra, Brother).
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLabelModal(null)}
              className="text-xs"
            >
              Fechar
            </Button>
            {labelModal && (
              <Button
                size="sm"
                onClick={() => {
                  printEquipmentLabel({
                    serialNumber: labelModal.serialNumber,
                    descricao: labelModal.descricao,
                    clienteNome: labelModal.clienteNome,
                    localInstalacao: labelModal.localInstalacao,
                    data: labelModal.data,
                    geradoInternamente: labelModal.geradoInternamente,
                  })
                }}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs"
              >
                <Printer className="h-4 w-4 mr-1.5" /> Imprimir Etiqueta
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
