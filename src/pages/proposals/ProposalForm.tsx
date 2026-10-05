import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel, QuoteModel, getNextSequence } from '@/types/erp'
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

export default function ProposalForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [quotes, setQuotes] = useState<QuoteModel[]>([])
  const [loading, setLoading] = useState(false)

  const [formData, setFormData] = useState({
    numero: '',
    cliente: '',
    descricao: '',
    valor: 0,
    data: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho' as 'Rascunho' | 'Enviada' | 'Aceita' | 'Rejeitada' | 'Contrato Gerado',
    orcamento_origem: '',
  })

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, quoteRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('quotes').getFullList<QuoteModel>({ sort: '-created' }),
        ])
        setCustomers(custRes)
        setQuotes(quoteRes)

        if (id) {
          const rec = await pb.collection('proposals').getOne(id)
          setFormData({
            numero: rec.numero,
            cliente: rec.cliente || '',
            descricao: rec.descricao || '',
            valor: rec.valor || 0,
            data: rec.data ? rec.data.slice(0, 10) : '',
            validade: rec.validade ? rec.validade.slice(0, 10) : '',
            status: rec.status || 'Rascunho',
            orcamento_origem: rec.orcamento_origem || '',
          })
        } else {
          const num = await getNextSequence('proposals', 'PRP')
          setFormData((prev) => ({ ...prev, numero: num }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  const handleSelectQuote = async (quoteId: string) => {
    if (!quoteId) return
    try {
      const q = await pb.collection('quotes').getOne(quoteId)
      // Buscar total dos itens do orçamento
      const items = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteId}"`,
      })
      const total = items.reduce((acc, it: any) => acc + (it.subtotal || 0), 0)

      setFormData((prev) => ({
        ...prev,
        orcamento_origem: quoteId,
        cliente: q.cliente || prev.cliente,
        descricao:
          prev.descricao || `Proposta baseada no orçamento ${q.numero} (${q.ambiente || 'Geral'})`,
        valor: total > 0 ? total : prev.valor,
      }))
    } catch (err) {
      console.error(err)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.cliente) {
      toast({ title: 'Atenção', description: 'Selecione um cliente.', variant: 'destructive' })
      return
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        orcamento_origem: formData.orcamento_origem || null,
      }

      if (isEditing && id) {
        await pb.collection('proposals').update(id, payload)
        toast({ title: 'Proposta atualizada!' })
      } else {
        await pb.collection('proposals').create(payload)
        toast({ title: 'Proposta cadastrada!' })
      }
      navigate('/propostas-contratos')
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <Link to="/propostas-contratos">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar Proposta ${formData.numero}` : 'Nova Proposta Comercial'}
          </h2>
          <p className="text-xs text-slate-500">
            Associe a um orçamento existente ou defina os termos contratuais diretamente.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados da Proposta
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da Proposta</Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Vincular a Orçamento (Opcional)
              </Label>
              <Select
                value={formData.orcamento_origem || 'none'}
                onValueChange={(val) => handleSelectQuote(val === 'none' ? '' : val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione um orçamento..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum (Entrada Manual)</SelectItem>
                  {quotes.map((q) => (
                    <SelectItem key={q.id} value={q.id}>
                      {q.numero} - {q.ambiente || 'Geral'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <Select
                value={formData.cliente}
                onValueChange={(val) => setFormData({ ...formData, cliente: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o cliente..." />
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

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Valor Total (R$) *</Label>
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
                className="h-9 text-xs font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Envio</Label>
              <Input
                type="date"
                value={formData.data}
                onChange={(e) => setFormData({ ...formData, data: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Validade da Proposta</Label>
              <Input
                type="date"
                value={formData.validade}
                onChange={(e) => setFormData({ ...formData, validade: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select
                value={formData.status}
                onValueChange={(val: any) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rascunho">Rascunho</SelectItem>
                  <SelectItem value="Enviada">Enviada</SelectItem>
                  <SelectItem value="Aceita">Aceita</SelectItem>
                  <SelectItem value="Rejeitada">Rejeitada</SelectItem>
                  <SelectItem value="Contrato Gerado">Contrato Gerado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Escopo de Fornecimento
              </Label>
              <Textarea
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Resumo do escopo, termos de pagamento, garantias, prazos de entrega..."
                className="text-xs min-h-[100px]"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Link to="/propostas-contratos">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Proposta
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
