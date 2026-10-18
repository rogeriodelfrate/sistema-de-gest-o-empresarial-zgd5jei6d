import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { ClientInventoryItemModel, SerialNumberModel } from '@/types/erp'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { formatDate } from '@/lib/formatters'
import {
  Boxes,
  Plus,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Edit2,
  Trash2,
  Sparkles,
  MapPin,
  Calendar,
  AlertTriangle,
  QrCode,
  Search,
} from 'lucide-react'
import {
  generateInternalSerialNumber,
  printEquipmentLabel,
  generateQrCodeDataUrl,
} from '@/services/labelPrintService'

export interface ClientInventoryTabProps {
  clienteId: string
  clienteNome?: string
  readOnly?: boolean
}

export const ClientInventoryTab: React.FC<ClientInventoryTabProps> = ({
  clienteId,
  clienteNome = 'Cliente',
  readOnly = false,
}) => {
  const { toast } = useToast()
  const [items, setItems] = useState<ClientInventoryItemModel[]>([])
  const [availableSerials, setAvailableSerials] = useState<SerialNumberModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  // Dialog State
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ClientInventoryItemModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [generatingSerial, setGeneratingSerial] = useState(false)

  // Label Print Modal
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

  // Form State
  const [formData, setFormData] = useState({
    descricao: '',
    numero_serie: '',
    data_instalacao: new Date().toISOString().split('T')[0],
    garantia_meses: 12,
    pre_existente: false,
    local_instalacao: '',
    observacoes: '',
    gerado_internamente: false,
  })

  const loadData = async () => {
    if (!clienteId) return
    try {
      setLoading(true)
      const [invRes, serialsRes] = await Promise.all([
        pb.collection('client_inventory_items').getFullList<ClientInventoryItemModel>({
          filter: `cliente = '${clienteId}'`,
          sort: '-created',
        }),
        pb.collection('serial_numbers').getFullList<SerialNumberModel>({
          filter: `cliente = '${clienteId}' || cliente = null || cliente = ''`,
          sort: '-created',
        }),
      ])
      setItems(invRes)
      setAvailableSerials(serialsRes)
    } catch (err: any) {
      console.warn('Erro ao carregar inventário do cliente:', err)
      toast({
        title: 'Erro ao carregar inventário',
        description: err?.message || 'Falha na comunicação com o banco.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [clienteId])

  const handleOpenDialog = (item?: ClientInventoryItemModel) => {
    if (item) {
      setEditingItem(item)
      setFormData({
        descricao: item.descricao,
        numero_serie: item.numero_serie || '',
        data_instalacao: item.data_instalacao ? item.data_instalacao.split('T')[0] : '',
        garantia_meses: 12,
        pre_existente: Boolean(item.pre_existente),
        local_instalacao: item.local_instalacao || '',
        observacoes: item.observacoes || '',
        gerado_internamente: Boolean(item.gerado_internamente),
      })
    } else {
      setEditingItem(null)
      setFormData({
        descricao: '',
        numero_serie: '',
        data_instalacao: new Date().toISOString().split('T')[0],
        garantia_meses: 12,
        pre_existente: false,
        local_instalacao: '',
        observacoes: '',
        gerado_internamente: false,
      })
    }
    setDialogOpen(true)
  }

  const handleGenerateSerial = async () => {
    try {
      setGeneratingSerial(true)
      const serial = await generateInternalSerialNumber()
      setFormData((prev) => ({
        ...prev,
        numero_serie: serial,
        gerado_internamente: true,
      }))
      toast({
        title: 'Número patrimonial gerado!',
        description: serial,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao gerar número',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setGeneratingSerial(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.descricao.trim()) {
      toast({
        title: 'Atenção',
        description: 'Descrição / Equipamento é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    // Se NÃO for pré-existente, data_instalacao é obrigatória
    if (!formData.pre_existente && !formData.data_instalacao) {
      toast({
        title: 'Data de instalação obrigatória',
        description:
          'Informe a data de instalação para equipamentos novos ou marque "Pré-existente".',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload: Partial<ClientInventoryItemModel> = {
        cliente: clienteId,
        descricao: formData.descricao.trim(),
        numero_serie: formData.numero_serie.trim() || undefined,
        data_instalacao: formData.pre_existente
          ? formData.data_instalacao || undefined
          : formData.data_instalacao,
        pre_existente: formData.pre_existente,
        local_instalacao: formData.local_instalacao.trim() || undefined,
        observacoes: formData.observacoes.trim() || undefined,
        gerado_internamente:
          formData.gerado_internamente || formData.numero_serie.startsWith('RDE-'),
      }

      if (editingItem) {
        await pb.collection('client_inventory_items').update(editingItem.id, payload)
        toast({ title: 'Item de inventário atualizado!' })
      } else {
        await pb.collection('client_inventory_items').create(payload)
        toast({ title: 'Item adicionado ao inventário!' })
      }

      setDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('client_inventory_items').delete(deleteId)
      toast({ title: 'Item removido do inventário.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao remover',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleOpenLabelModal = async (item: ClientInventoryItemModel) => {
    const serial = item.numero_serie || 'SEM SERIAL'
    const qrUrl = await generateQrCodeDataUrl(serial)

    setLabelModal({
      open: true,
      serialNumber: serial,
      descricao: item.descricao,
      clienteNome,
      localInstalacao: item.local_instalacao,
      data: item.data_instalacao
        ? formatDate(item.data_instalacao)
        : formatDate(new Date().toISOString()),
      geradoInternamente: Boolean(item.gerado_internamente || serial.startsWith('RDE-')),
      qrCodeDataUrl: qrUrl,
    })
  }

  // Cálculo da garantia para exibição (padrão 1 ano após instalação)
  const getGarantiaStatus = (item: ClientInventoryItemModel) => {
    if (item.pre_existente) {
      return {
        tipo: 'pre_existente',
        label: 'Sem garantia (pré-existente)',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
      }
    }

    if (!item.data_instalacao) {
      return {
        tipo: 'sem_data',
        label: 'Garantia não definida',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      }
    }

    const instalacao = new Date(item.data_instalacao)
    const fimGarantia = new Date(instalacao)
    fimGarantia.setFullYear(fimGarantia.getFullYear() + 1) // 1 ano padrão
    const hoje = new Date()

    if (hoje > fimGarantia) {
      return {
        tipo: 'expirada',
        label: `Garantia expirada em ${formatDate(fimGarantia.toISOString().slice(0, 10))}`,
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-medium',
      }
    }

    return {
      tipo: 'ativa',
      label: `Garantia até ${formatDate(fimGarantia.toISOString().slice(0, 10))}`,
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-medium',
    }
  }

  const filteredItems = items.filter((it) => {
    const term = search.toLowerCase().trim()
    if (!term) return true
    return (
      it.descricao.toLowerCase().includes(term) ||
      (it.numero_serie && it.numero_serie.toLowerCase().includes(term)) ||
      (it.local_instalacao && it.local_instalacao.toLowerCase().includes(term)) ||
      (it.observacoes && it.observacoes.toLowerCase().includes(term))
    )
  })

  // Ordenação alfabética pt-BR pela descrição
  const sortedItems = [...filteredItems].sort((a, b) =>
    a.descricao.localeCompare(b.descricao, 'pt-BR'),
  )

  return (
    <Card className="border-slate-200 shadow-sm overflow-hidden">
      <CardHeader className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-teal-700 text-white shadow-xs">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <CardTitle className="text-base font-bold text-slate-900">
                Inventário de Equipamentos do Cliente
              </CardTitle>
              <Badge
                variant="outline"
                className="text-xs bg-white text-teal-800 border-teal-300 font-mono"
              >
                {items.length} {items.length === 1 ? 'item' : 'itens'}
              </Badge>
            </div>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Rastreamento de dispositivos instalados, seriais patrimoniais, setores e garantias
            </CardDescription>
          </div>
        </div>

        {!readOnly && (
          <Button
            size="sm"
            onClick={() => handleOpenDialog()}
            className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs self-start sm:self-auto"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Equipamento
          </Button>
        )}
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Barra de Busca */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por descrição, serial ou local..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs h-9 bg-white"
            />
          </div>

          <div className="text-xs text-slate-500">
            Itens pré-existentes são identificados como{' '}
            <strong className="text-amber-800 font-semibold">Sem garantia</strong>.
          </div>
        </div>

        {/* Lista de Itens */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">Carregando inventário...</div>
        ) : sortedItems.length === 0 ? (
          <div className="py-10 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 p-6 space-y-2">
            <Boxes className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              Nenhum equipamento registrado no inventário deste cliente.
            </p>
            <p className="text-[11px] text-slate-500">
              Cadastre equipamentos instalados, números de série patrimoniais ou equipamentos
              pré-existentes.
            </p>
            {!readOnly && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleOpenDialog()}
                className="mt-2 text-xs border-teal-300 text-teal-800 hover:bg-teal-50"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar Primeiro Item
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sortedItems.map((item) => {
              const garantiaInfo = getGarantiaStatus(item)

              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-teal-300 transition-colors shadow-2xs space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-xs text-slate-900 leading-snug">
                          {item.descricao}
                        </h4>
                        {item.numero_serie && (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-slate-500 font-medium">
                              Serial / Tag:
                            </span>
                            <span className="font-mono font-bold text-xs text-blue-900 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                              {item.numero_serie}
                            </span>
                            {item.geradoInternamente || item.numero_serie.startsWith('RDE-') ? (
                              <Badge className="bg-slate-800 text-white text-[9px] px-1 py-0">
                                Patrimônio RDE
                              </Badge>
                            ) : null}
                          </div>
                        )}
                      </div>

                      <Badge
                        className={`text-[10px] px-2 py-0.5 shrink-0 ${garantiaInfo.badgeClass}`}
                      >
                        {garantiaInfo.label}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                      {item.local_instalacao && (
                        <div className="flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                          <span className="truncate">Local: {item.local_instalacao}</span>
                        </div>
                      )}

                      {item.data_instalacao && (
                        <div className="flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>Instalado em: {formatDate(item.data_instalacao)}</span>
                        </div>
                      )}
                    </div>

                    {item.observacoes && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 p-1.5 rounded border border-slate-100">
                        {item.observacoes}
                      </p>
                    )}
                  </div>

                  {/* Ações */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    {item.numero_serie ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenLabelModal(item)}
                        className="h-7 px-2 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                        title="Imprimir Etiqueta com QR Code"
                      >
                        <Printer className="h-3.5 w-3.5 mr-1" /> Imprimir Etiqueta
                      </Button>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">
                        Sem serial cadastrado
                      </span>
                    )}

                    {!readOnly && (
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleOpenDialog(item)}
                          className="h-7 w-7 text-slate-600 hover:text-teal-800"
                          title="Editar"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setDeleteId(item.id)}
                          className="h-7 w-7 text-slate-400 hover:text-rose-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {/* Modal Adicionar / Editar Item de Inventário */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Boxes className="h-5 w-5 text-teal-700" />
              {editingItem ? 'Editar Equipamento do Inventário' : 'Novo Equipamento no Inventário'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 pt-1 text-xs">
            {/* Descrição do Equipamento */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Equipamento / Dispositivo *
              </Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Ex: Câmera Dome IP 4MP / Central de Choque / DVR 16 Canais"
                required
                className="h-9 text-xs"
              />
            </div>

            {/* Número de Série com Gerador ou Seleção */}
            <div className="space-y-1.5 p-2.5 rounded-lg border border-blue-200 bg-blue-50/40">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-blue-950">
                  Número de Série / Tag Patrimonial
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleGenerateSerial}
                  disabled={generatingSerial}
                  className="h-6 px-1.5 text-[11px] text-blue-900 font-semibold hover:bg-blue-100"
                  title="Gerar código patrimonial RDE para equipamentos sem serial"
                >
                  <Sparkles className="h-3 w-3 mr-1 text-blue-700" />
                  {generatingSerial ? 'Gerando...' : 'Gerar Novo RDE'}
                </Button>
              </div>

              <Input
                value={formData.numero_serie}
                onChange={(e) =>
                  setFormData({ ...formData, numero_serie: e.target.value.toUpperCase() })
                }
                placeholder="Ex: SN-CAM-992211 ou RDE-2025-000001"
                className="h-9 text-xs font-mono font-bold bg-white"
              />

              {/* Sugestão de números já cadastrados da empresa */}
              {availableSerials.length > 0 && (
                <div className="pt-1">
                  <span className="text-[10px] text-slate-500 block mb-1">
                    Ou selecione um número cadastrado no módulo de Séries:
                  </span>
                  <Select
                    value=""
                    onValueChange={(val) => {
                      if (!val) return
                      const sel = availableSerials.find((s) => s.id === val)
                      if (sel) {
                        setFormData((prev) => ({
                          ...prev,
                          numero_serie: sel.numero_serie,
                          local_instalacao: prev.local_instalacao || sel.local_instalacao || '',
                          data_instalacao: sel.data_instalacao
                            ? sel.data_instalacao.split('T')[0]
                            : prev.data_instalacao,
                        }))
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white">
                      <SelectValue placeholder="Escolher serial existente..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSerials.slice(0, 30).map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.numero_serie} {s.local_instalacao ? `(${s.local_instalacao})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Checkbox Pré-existente (sem garantia) */}
            <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/60 space-y-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <Checkbox
                  checked={formData.pre_existente}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, pre_existente: Boolean(checked) })
                  }
                />
                <span className="font-bold text-xs text-amber-950">
                  Equipamento Pré-existente (Sem garantia)
                </span>
              </label>
              <p className="text-[10px] text-amber-800 pl-6 leading-tight">
                Dispositivo que já existia no cliente antes da contratação da RD. Não possui data de
                instalação obrigatória e será identificado com badge &ldquo;Sem garantia
                (pré-existente)&rdquo;.
              </p>
            </div>

            {/* Setor / Local de Instalação */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Local / Setor no Cliente
              </Label>
              <Input
                value={formData.local_instalacao}
                onChange={(e) => setFormData({ ...formData, local_instalacao: e.target.value })}
                placeholder="Ex: Guarita Principal, Rack 2º Subsolo, Hall Social..."
                className="h-9 text-xs"
              />
            </div>

            {/* Data de Instalação (se não for pré-existente) */}
            {!formData.pre_existente && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data da Instalação *</Label>
                <Input
                  type="date"
                  value={formData.data_instalacao}
                  onChange={(e) => setFormData({ ...formData, data_instalacao: e.target.value })}
                  required={!formData.pre_existente}
                  className="h-9 text-xs"
                />
                <p className="text-[10px] text-slate-500">
                  A garantia padrão de 1 ano é calculada automaticamente a partir desta data.
                </p>
              </div>
            )}

            {/* Observações */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações Adicionais</Label>
              <Textarea
                value={formData.observacoes}
                onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })}
                placeholder="IP de rede, porta, senha de fábrica, detalhes de fixação..."
                className="text-xs min-h-[55px]"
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
              <Button type="submit" className="bg-teal-700 hover:bg-teal-800 text-white text-xs">
                Salvar no Inventário
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Confirmar Exclusão */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Excluir Equipamento
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            Deseja realmente remover este equipamento do inventário do cliente?
          </p>
          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteId(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDelete} className="text-xs">
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Pré-visualização e Impressão de Etiqueta com QR Code */}
      <Dialog open={!!labelModal?.open} onOpenChange={(open) => !open && setLabelModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Printer className="h-5 w-5 text-teal-700" /> Etiqueta do Equipamento
            </DialogTitle>
          </DialogHeader>

          {labelModal && (
            <div className="space-y-3 py-1 text-xs">
              <div className="border-2 border-slate-900 rounded-lg p-3 bg-white space-y-2">
                <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1">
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
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
              >
                <Printer className="h-4 w-4 mr-1.5" /> Imprimir Etiqueta
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
export default ClientInventoryTab
