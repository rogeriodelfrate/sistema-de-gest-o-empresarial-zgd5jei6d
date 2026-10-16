import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { FinancialWalletModel } from '@/types/erp'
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
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2 } from 'lucide-react'

const CATEGORIAS = [
  'Compras',
  'Salários',
  'Marketing',
  'Aluguel',
  'Utilidades',
  'Impostos',
  'Transporte',
  'Software',
  'Outros',
]

const FORMAS_PAGTO = ['Pix', 'Cartao', 'Boleto', 'Transferencia', 'Dinheiro']

export default function ExpenseForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [wallets, setWallets] = useState<FinancialWalletModel[]>([])
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    descricao: '',
    categoria: 'Compras' as any,
    valor: 0,
    data: new Date().toISOString().slice(0, 10),
    status: 'Pendente' as 'Paga' | 'Pendente',
    forma_pagamento: 'Pix' as any,
    carteira: '',
    observacoes: '',
  })

  useEffect(() => {
    pb.collection('financial_wallets')
      .getFullList<FinancialWalletModel>({ filter: 'ativo = true', sort: 'nome' })
      .then((wList) => setWallets(wList))
      .catch((err) => console.warn('Erro ao carregar carteiras:', err))

    if (id) {
      const load = async () => {
        try {
          const rec = await pb.collection('expenses').getOne(id)
          setFormData({
            descricao: rec.descricao || '',
            categoria: rec.categoria || 'Compras',
            valor: rec.valor || 0,
            data: rec.data ? rec.data.slice(0, 10) : '',
            status: rec.status || 'Pendente',
            forma_pagamento: rec.forma_pagamento || 'Pix',
            carteira: (rec as any).carteira || '',
            observacoes: rec.observacoes || '',
          })
        } catch (err) {
          console.error(err)
        }
      }
      load()
    }
  }, [id])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.descricao || formData.valor <= 0) {
      toast({
        title: 'Atenção',
        description: 'Descrição e Valor são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      if (isEditing && id) {
        await pb.collection('expenses').update(id, formData)
        toast({ title: 'Despesa atualizada!' })
      } else {
        await pb.collection('expenses').create(formData)
        toast({ title: 'Despesa registrada com sucesso!' })
      }
      navigate('/financeiro/despesas')
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <Link to="/financeiro/despesas">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? 'Editar Despesa' : 'Nova Despesa / Gasto'}
          </h2>
          <p className="text-xs text-slate-500">
            Registre despesas operacionais para cálculo exato de fluxo de caixa e DRE.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">Dados da Despesa</CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Descrição do Gasto *</Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Ex: Aluguel galpão sede, Compra de cabos elétricos..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Categoria</Label>
                <Select
                  value={formData.categoria}
                  onValueChange={(val: any) => setFormData({ ...formData, categoria: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIAS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Valor (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.valor || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, valor: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  required
                  className="h-9 text-xs font-bold text-rose-700"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Vencimento / Pagamento
                </Label>
                <Input
                  type="date"
                  value={formData.data}
                  onChange={(e) => setFormData({ ...formData, data: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Forma de Pagamento</Label>
                <Select
                  value={formData.forma_pagamento}
                  onValueChange={(val: any) => setFormData({ ...formData, forma_pagamento: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMAS_PAGTO.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: any) => setFormData({ ...formData, status: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Paga">Paga (Liquidada)</SelectItem>
                    <SelectItem value="Pendente">Pendente (A Pagar)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Carteira Financeira / Conta
                </Label>
                <Select
                  value={formData.carteira || 'none'}
                  onValueChange={(val: string) =>
                    setFormData({ ...formData, carteira: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione a carteira de saída..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhuma carteira vinculada</SelectItem>
                    {wallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.nome} ({w.tipo})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Observações / Fornecedor
              </Label>
              <Textarea
                value={formData.observacoes}
                onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })}
                placeholder="Número do boleto, nome do credor ou comprovante de pagamento..."
                className="text-xs min-h-[70px]"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Link to="/financeiro/despesas">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Despesa
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
