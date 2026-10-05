import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { VehicleModel, VehicleExpenseModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { Plus, Car, Fuel, Wrench, AlertTriangle, Gauge, DollarSign } from 'lucide-react'

export default function FleetModule() {
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [expenses, setExpenses] = useState<VehicleExpenseModel[]>([])
  const [loading, setLoading] = useState(true)

  // Dialogs
  const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false)
  const [editingVehicle, setEditingVehicle] = useState<VehicleModel | null>(null)

  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false)
  const { toast } = useToast()

  const [vehicleForm, setVehicleForm] = useState({
    placa: '',
    marca_modelo: '',
    tipo: 'Utilitário' as 'Moto' | 'Carro' | 'Utilitário' | 'Van' | 'Caminhão' | 'Outro',
    ano: new Date().getFullYear(),
    combustivel_padrao: 'Flex' as any,
    km_atual: 0,
    status: 'Disponível' as any,
    observacoes: '',
  })

  const [expenseForm, setExpenseForm] = useState({
    veiculo: '',
    tipo: 'Combustível' as any,
    data: new Date().toISOString().split('T')[0],
    valor: 0,
    km_registro: 0,
    litros: 0,
    descricao: '',
    fornecedor: '',
    motorista_responsavel: '',
    observacoes: '',
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [vRes, eRes] = await Promise.all([
        pb.collection('vehicles').getFullList<VehicleModel>({ sort: 'placa' }),
        pb.collection('vehicle_expenses').getFullList<VehicleExpenseModel>({
          sort: '-data',
          expand: 'veiculo',
        }),
      ])
      setVehicles(vRes)
      setExpenses(eRes)
      if (vRes.length > 0 && !expenseForm.veiculo) {
        setExpenseForm((prev) => ({ ...prev, veiculo: vRes[0].id }))
      }
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro', description: 'Falha ao carregar frota.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenVehicleDialog = (v?: VehicleModel) => {
    if (v) {
      setEditingVehicle(v)
      setVehicleForm({
        placa: v.placa,
        marca_modelo: v.marca_modelo,
        tipo: v.tipo || 'Utilitário',
        ano: v.ano || 2022,
        combustivel_padrao: v.combustivel_padrao || 'Flex',
        km_atual: v.km_atual || 0,
        status: v.status || 'Disponível',
        observacoes: v.observacoes || '',
      })
    } else {
      setEditingVehicle(null)
      setVehicleForm({
        placa: '',
        marca_modelo: '',
        tipo: 'Utilitário',
        ano: 2023,
        combustivel_padrao: 'Flex',
        km_atual: 0,
        status: 'Disponível',
        observacoes: '',
      })
    }
    setVehicleDialogOpen(true)
  }

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vehicleForm.placa.trim() || !vehicleForm.marca_modelo.trim()) {
      toast({
        title: 'Atenção',
        description: 'Placa e Modelo são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      if (editingVehicle) {
        await pb.collection('vehicles').update(editingVehicle.id, vehicleForm)
        toast({ title: 'Veículo atualizado!' })
      } else {
        await pb.collection('vehicles').create(vehicleForm)
        toast({ title: 'Veículo cadastrado na frota!' })
      }
      setVehicleDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!expenseForm.veiculo || expenseForm.valor <= 0 || !expenseForm.descricao.trim()) {
      toast({
        title: 'Atenção',
        description: 'Veículo, descrição e valor são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      await pb.collection('vehicle_expenses').create(expenseForm)
      // Atualizar km do veículo se for maior
      if (expenseForm.km_registro > 0) {
        const currentV = vehicles.find((v) => v.id === expenseForm.veiculo)
        if (currentV && expenseForm.km_registro > (currentV.km_atual || 0)) {
          await pb.collection('vehicles').update(currentV.id, {
            km_atual: expenseForm.km_registro,
          })
        }
      }
      toast({ title: 'Gasto registrado com sucesso!' })
      setExpenseDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar gasto', description: err?.message, variant: 'destructive' })
    }
  }

  const totalGastos = expenses.reduce((acc, it) => acc + (it.valor || 0), 0)
  const gastosCombustivel = expenses
    .filter((e) => e.tipo === 'Combustível')
    .reduce((acc, it) => acc + it.valor, 0)
  const gastosManutencao = expenses
    .filter((e) => e.tipo?.includes('Manutenção'))
    .reduce((acc, it) => acc + it.valor, 0)
  const gastosSinistros = expenses
    .filter((e) => e.tipo?.includes('Sinistro'))
    .reduce((acc, it) => acc + it.valor, 0)

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Car className="h-5 w-5 text-blue-900" /> Controle de Frota & Veículos (Item 19)
          </h2>
          <p className="text-xs text-slate-500">
            Cadastro de veículos da empresa, abastecimentos, manutenções preventivas/corretivas e
            sinistros.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setExpenseDialogOpen(true)}
            className="text-xs font-medium border-blue-900 text-blue-900 hover:bg-blue-50"
          >
            <Fuel className="mr-1.5 h-3.5 w-3.5 text-blue-900" /> Registrar Despesa / Sinistro
          </Button>
          <Button
            size="sm"
            onClick={() => handleOpenVehicleDialog()}
            className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Veículo
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-slate-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Veículos na Frota</div>
              <div className="text-2xl font-black text-slate-900">{vehicles.length}</div>
            </div>
            <Car className="h-8 w-8 text-blue-900/30" />
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Gasto Combustível</div>
              <div className="text-xl font-bold text-slate-900">
                {formatCurrency(gastosCombustivel)}
              </div>
            </div>
            <Fuel className="h-8 w-8 text-amber-600/30" />
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Manutenções</div>
              <div className="text-xl font-bold text-slate-900">
                {formatCurrency(gastosManutencao)}
              </div>
            </div>
            <Wrench className="h-8 w-8 text-blue-600/30" />
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Sinistros / Total Frota</div>
              <div className="text-xl font-bold text-slate-900">{formatCurrency(totalGastos)}</div>
            </div>
            <DollarSign className="h-8 w-8 text-emerald-600/30" />
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="veiculos" className="w-full">
        <TabsList className="bg-slate-100 p-1">
          <TabsTrigger value="veiculos" className="text-xs">
            Veículos ({vehicles.length})
          </TabsTrigger>
          <TabsTrigger value="despesas" className="text-xs">
            Despesas & Sinistros ({expenses.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB VEÍCULOS */}
        <TabsContent value="veiculos" className="pt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Placa</th>
                      <th className="px-4 py-3">Marca / Modelo</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3 text-right">Km Atual</th>
                      <th className="px-4 py-3 text-center">Combustível</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vehicles.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-mono font-bold text-blue-900">{v.placa}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {v.marca_modelo} ({v.ano})
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="border-slate-300">
                            {v.tipo}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                          {v.km_atual ? `${v.km_atual.toLocaleString('pt-BR')} km` : '0 km'}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">
                          {v.combustivel_padrao}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge
                            className={
                              v.status === 'Disponível'
                                ? 'bg-emerald-100 text-emerald-800'
                                : v.status === 'Em Uso'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                            }
                          >
                            {v.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenVehicleDialog(v)}
                            className="text-xs text-blue-900 hover:text-blue-950 font-medium"
                          >
                            Editar
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB DESPESAS */}
        <TabsContent value="despesas" className="pt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Data</th>
                      <th className="px-4 py-3">Veículo</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Descrição / Fornecedor</th>
                      <th className="px-4 py-3 text-right">Km / Litros</th>
                      <th className="px-4 py-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 text-slate-600">{formatDate(e.data)}</td>
                        <td className="px-4 py-3 font-mono font-bold text-blue-900">
                          {e.expand?.veiculo?.placa || '-'}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant="outline"
                            className={
                              e.tipo === 'Combustível'
                                ? 'border-amber-300 text-amber-800 bg-amber-50'
                                : e.tipo?.includes('Sinistro')
                                  ? 'border-rose-300 text-rose-800 bg-rose-50'
                                  : 'border-blue-300 text-blue-800 bg-blue-50'
                            }
                          >
                            {e.tipo}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-800">
                          <div className="font-medium">{e.descricao}</div>
                          {e.fornecedor && (
                            <div className="text-[11px] text-slate-400">{e.fornecedor}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600">
                          {e.km_registro ? `${e.km_registro} km` : ''}
                          {e.litros ? ` (${e.litros} L)` : ''}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(e.valor)}
                        </td>
                      </tr>
                    ))}
                    {expenses.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Nenhum registro de abastecimento ou manutenção ainda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog Cadastro de Veículo */}
      <Dialog open={vehicleDialogOpen} onOpenChange={setVehicleDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingVehicle ? 'Editar Veículo' : 'Cadastrar Veículo na Frota'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveVehicle} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Placa *</Label>
                <Input
                  value={vehicleForm.placa}
                  onChange={(e) =>
                    setVehicleForm({ ...vehicleForm, placa: e.target.value.toUpperCase() })
                  }
                  placeholder="ABC-1234"
                  required
                  className="h-9 text-xs font-mono font-bold uppercase"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Veículo</Label>
                <Select
                  value={vehicleForm.tipo}
                  onValueChange={(val: any) => setVehicleForm({ ...vehicleForm, tipo: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Moto">Moto</SelectItem>
                    <SelectItem value="Carro">Carro de Passeio</SelectItem>
                    <SelectItem value="Utilitário">Utilitário / Pick-up</SelectItem>
                    <SelectItem value="Van">Van / Furgão</SelectItem>
                    <SelectItem value="Caminhão">Caminhão</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Marca / Modelo *</Label>
              <Input
                value={vehicleForm.marca_modelo}
                onChange={(e) => setVehicleForm({ ...vehicleForm, marca_modelo: e.target.value })}
                placeholder="Ex: Fiat Strada Endurance 1.4"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ano</Label>
                <Input
                  type="number"
                  value={vehicleForm.ano}
                  onChange={(e) =>
                    setVehicleForm({ ...vehicleForm, ano: parseInt(e.target.value) || 2023 })
                  }
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Km Atual</Label>
                <Input
                  type="number"
                  value={vehicleForm.km_atual}
                  onChange={(e) =>
                    setVehicleForm({ ...vehicleForm, km_atual: parseInt(e.target.value) || 0 })
                  }
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Combustível</Label>
                <Select
                  value={vehicleForm.combustivel_padrao}
                  onValueChange={(val: any) =>
                    setVehicleForm({ ...vehicleForm, combustivel_padrao: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Flex">Flex</SelectItem>
                    <SelectItem value="Gasolina">Gasolina</SelectItem>
                    <SelectItem value="Etanol">Etanol</SelectItem>
                    <SelectItem value="Diesel">Diesel</SelectItem>
                    <SelectItem value="Elétrico">Elétrico</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVehicleDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Veículo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Registrar Despesa / Manutenção / Sinistro */}
      <Dialog open={expenseDialogOpen} onOpenChange={setExpenseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Registrar Gasto de Frota / Sinistro
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveExpense} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Veículo *</Label>
              <Select
                value={expenseForm.veiculo}
                onValueChange={(val) => setExpenseForm({ ...expenseForm, veiculo: val })}
              >
                <SelectTrigger className="h-9 text-xs font-mono">
                  <SelectValue placeholder="Selecione o veículo..." />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.placa} — {v.marca_modelo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Gasto</Label>
                <Select
                  value={expenseForm.tipo}
                  onValueChange={(val: any) => setExpenseForm({ ...expenseForm, tipo: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Combustível">Combustível</SelectItem>
                    <SelectItem value="Manutenção Preventiva">Manutenção Preventiva</SelectItem>
                    <SelectItem value="Manutenção Corretiva">Manutenção Corretiva</SelectItem>
                    <SelectItem value="Sinistro / Acidente">Sinistro / Acidente</SelectItem>
                    <SelectItem value="Pedágio">Pedágio</SelectItem>
                    <SelectItem value="IPVA / Seguro / Taxas">IPVA / Seguro / Taxas</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data *</Label>
                <Input
                  type="date"
                  value={expenseForm.data}
                  onChange={(e) => setExpenseForm({ ...expenseForm, data: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição do Gasto / Ocorrência *
              </Label>
              <Input
                value={expenseForm.descricao}
                onChange={(e) => setExpenseForm({ ...expenseForm, descricao: e.target.value })}
                placeholder="Ex: Troca de pastilhas de freio e óleo 5W30"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Valor (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={expenseForm.valor || ''}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, valor: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  required
                  className="h-9 text-xs font-bold font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Km no Momento</Label>
                <Input
                  type="number"
                  value={expenseForm.km_registro || ''}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, km_registro: parseInt(e.target.value) || 0 })
                  }
                  placeholder="Ex: 48500"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Litros (se fuel)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={expenseForm.litros || ''}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, litros: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="Litros"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Oficina / Posto / Fornecedor
              </Label>
              <Input
                value={expenseForm.fornecedor}
                onChange={(e) => setExpenseForm({ ...expenseForm, fornecedor: e.target.value })}
                placeholder="Ex: Posto Ipiranga Radial Leste"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setExpenseDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Registrar Gasto
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
