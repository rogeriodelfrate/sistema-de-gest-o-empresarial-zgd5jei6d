import { useEffect, useState } from 'react'
import {
  Wallet,
  Plus,
  Pencil,
  Power,
  PowerOff,
  Building2,
  DollarSign,
  Info,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { FinancialWalletModel } from '@/types/erp'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency } from '@/lib/formatters'

export default function FinancialWallets() {
  const { isAdmin, isGestor, hasPermission } = useAuth()
  const { toast } = useToast()

  const canManage =
    isAdmin ||
    isGestor ||
    hasPermission('financeiro', 'editar') ||
    hasPermission('financeiro', 'incluir') ||
    hasPermission('financeiro', 'update') ||
    hasPermission('financeiro', 'create')

  const [wallets, setWallets] = useState<FinancialWalletModel[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingWallet, setEditingWallet] = useState<FinancialWalletModel | null>(null)

  const [formData, setFormData] = useState({
    nome: '',
    tipo: 'Conta Bancária' as 'Conta Bancária' | 'Caixa Físico' | 'PIX' | 'Outro',
    banco: '',
    agencia: '',
    conta: '',
    saldo_inicial: 0,
    ativo: true,
    observacoes: '',
  })

  const loadWallets = async () => {
    try {
      setLoading(true)
      const records = await pb.collection('financial_wallets').getFullList<FinancialWalletModel>({
        sort: '-ativo,nome',
      })
      setWallets(records)
    } catch (err: any) {
      console.error('Erro ao carregar carteiras:', err)
      toast({
        title: 'Erro ao carregar carteiras',
        description: err.message || 'Falha na comunicação com o banco.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadWallets()
  }, [])

  const handleOpenCreate = () => {
    setEditingWallet(null)
    setFormData({
      nome: '',
      tipo: 'Conta Bancária',
      banco: '',
      agencia: '',
      conta: '',
      saldo_inicial: 0,
      ativo: true,
      observacoes: '',
    })
    setDialogOpen(true)
  }

  const handleOpenEdit = (w: FinancialWalletModel) => {
    setEditingWallet(w)
    setFormData({
      nome: w.nome,
      tipo: w.tipo,
      banco: w.banco || '',
      agencia: w.agencia || '',
      conta: w.conta || '',
      saldo_inicial: Number(w.saldo_inicial) || 0,
      ativo: w.ativo ?? true,
      observacoes: w.observacoes || '',
    })
    setDialogOpen(true)
  }

  const handleToggleStatus = async (w: FinancialWalletModel) => {
    try {
      const nextStatus = !w.ativo
      await pb.collection('financial_wallets').update(w.id, { ativo: nextStatus })
      toast({
        title: nextStatus ? 'Carteira ativada' : 'Carteira desativada',
        description: `A carteira "${w.nome}" agora está ${nextStatus ? 'ativa' : 'inativa'}.`,
      })
      loadWallets()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe um nome descritivo para a carteira.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const payload = {
        nome: formData.nome.trim(),
        tipo: formData.tipo,
        banco: formData.tipo === 'Conta Bancária' ? formData.banco.trim() : '',
        agencia: formData.tipo === 'Conta Bancária' ? formData.agencia.trim() : '',
        conta: formData.tipo === 'Conta Bancária' ? formData.conta.trim() : '',
        saldo_inicial: Number(formData.saldo_inicial) || 0,
        ativo: formData.ativo,
        observacoes: formData.observacoes.trim(),
      }

      if (editingWallet) {
        await pb.collection('financial_wallets').update(editingWallet.id, payload)
        toast({
          title: 'Carteira atualizada',
          description: `Carteira "${payload.nome}" salva com sucesso.`,
        })
      } else {
        await pb.collection('financial_wallets').create(payload)
        toast({
          title: 'Carteira cadastrada',
          description: `Carteira "${payload.nome}" criada com sucesso.`,
        })
      }
      setDialogOpen(false)
      loadWallets()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Falha ao salvar a carteira.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Wallet className="h-6 w-6 text-teal-700" />
            Carteiras Financeiras / Contas
          </h2>
          <p className="text-xs text-slate-500">
            Cadastre e controle contas bancárias, caixas operacionais e chaves PIX para conciliação
            de faturas e despesas.
          </p>
        </div>

        {canManage && (
          <Button
            onClick={handleOpenCreate}
            size="sm"
            className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Carteira
          </Button>
        )}
      </div>

      {/* Listagem */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Carregando carteiras...</div>
      ) : wallets.length === 0 ? (
        <Card className="border-dashed border-slate-300">
          <CardContent className="py-12 text-center space-y-3">
            <Wallet className="h-10 w-10 text-slate-400 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-800">Nenhuma carteira cadastrada</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Crie contas bancárias ou caixas físicos para vincular aos recebimentos de faturas e
              pagamentos de despesas.
            </p>
            {canManage && (
              <Button
                onClick={handleOpenCreate}
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs mt-2"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Primeira Carteira
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {wallets.map((w) => (
            <Card
              key={w.id}
              className={`border transition-all ${
                w.ativo
                  ? 'border-slate-200 bg-white hover:border-teal-400 shadow-xs'
                  : 'border-slate-200 bg-slate-50/60 opacity-75'
              }`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      {w.nome}
                      {!w.ativo && (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-slate-100 text-slate-500"
                        >
                          Inativa
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      <span className="font-medium text-teal-800 bg-teal-50 px-2 py-0.5 rounded text-[11px]">
                        {w.tipo}
                      </span>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1">
                    {canManage && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-slate-600 hover:text-slate-900"
                          onClick={() => handleOpenEdit(w)}
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`h-7 w-7 ${
                            w.ativo
                              ? 'text-slate-400 hover:text-rose-600'
                              : 'text-slate-400 hover:text-emerald-600'
                          }`}
                          onClick={() => handleToggleStatus(w)}
                          title={w.ativo ? 'Desativar' : 'Ativar'}
                        >
                          {w.ativo ? (
                            <PowerOff className="h-3.5 w-3.5" />
                          ) : (
                            <Power className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="text-xs space-y-2.5">
                {w.tipo === 'Conta Bancária' && (
                  <div className="bg-slate-50 p-2 rounded border border-slate-100 space-y-1 font-mono text-[11px] text-slate-700">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Banco:</span>
                      <span className="font-semibold">{w.banco || '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Agência:</span>
                      <span>{w.agencia || '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Conta:</span>
                      <span>{w.conta || '-'}</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <span className="text-slate-500">Saldo Inicial:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(w.saldo_inicial || 0)}
                  </span>
                </div>

                {w.observacoes && (
                  <p className="text-[11px] text-slate-500 italic pt-1 border-t border-slate-100 truncate">
                    {w.observacoes}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal de Criação / Edição */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingWallet ? 'Editar Carteira' : 'Nova Carteira Financeira'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure a conta ou caixa para vinculação de baixas e conciliação.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3.5 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Carteira *</Label>
              <Input
                placeholder="Ex: Itaú Principal, Caixa Físico Operacional..."
                value={formData.nome}
                onChange={(e) => setFormData((prev) => ({ ...prev, nome: e.target.value }))}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo *</Label>
                <Select
                  value={formData.tipo}
                  onValueChange={(val: any) => setFormData((prev) => ({ ...prev, tipo: val }))}
                >
                  <SelectTrigger className="text-xs h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Conta Bancária">Conta Bancária</SelectItem>
                    <SelectItem value="Caixa Físico">Caixa Físico</SelectItem>
                    <SelectItem value="PIX">PIX</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Saldo Inicial (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={formData.saldo_inicial}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      saldo_inicial: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="text-xs h-8 font-mono"
                />
              </div>
            </div>

            {formData.tipo === 'Conta Bancária' && (
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                <span className="text-[11px] font-bold text-slate-700 block uppercase tracking-wider">
                  Dados Bancários
                </span>
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-600">Instituição / Banco</Label>
                  <Input
                    placeholder="Ex: Itaú (341), Bradesco, Santander..."
                    value={formData.banco}
                    onChange={(e) => setFormData((prev) => ({ ...prev, banco: e.target.value }))}
                    className="text-xs h-8 bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-600">Agência</Label>
                    <Input
                      placeholder="Ex: 0765"
                      value={formData.agencia}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, agencia: e.target.value }))
                      }
                      className="text-xs h-8 bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-600">Conta Corrente</Label>
                    <Input
                      placeholder="Ex: 38017-5"
                      value={formData.conta}
                      onChange={(e) => setFormData((prev) => ({ ...prev, conta: e.target.value }))}
                      className="text-xs h-8 bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Textarea
                placeholder="Observações internas sobre a conta ou uso..."
                value={formData.observacoes}
                onChange={(e) => setFormData((prev) => ({ ...prev, observacoes: e.target.value }))}
                className="text-xs resize-none"
                rows={2}
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <Label htmlFor="carteira-ativo" className="text-xs text-slate-700 cursor-pointer">
                Carteira ativa para novos lançamentos
              </Label>
              <Switch
                id="carteira-ativo"
                checked={formData.ativo}
                onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, ativo: checked }))}
              />
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {saving ? 'Salvando...' : 'Salvar Carteira'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
