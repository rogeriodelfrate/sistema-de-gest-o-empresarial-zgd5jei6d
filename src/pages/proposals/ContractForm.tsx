import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel, ProposalModel, getNextSequence } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2, Zap } from 'lucide-react'

export default function ContractForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [loading, setLoading] = useState(false)

  const [formData, setFormData] = useState({
    numero: '',
    nome: '',
    cliente: '',
    valor_mensal: 0,
    data_inicio: new Date().toISOString().slice(0, 10),
    data_fim: '',
    recorrente: true,
    automatico: false,
    intervalo: 'Mensal' as 'Mensal' | 'Quinzenal' | 'Semanal',
    dia_referencia: 5,
    status: 'Ativo' as 'Ativo' | 'Pausado' | 'Encerrado' | 'Cancelado',
    proposta_id: '',
    descricao: '',
  })

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, propRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('proposals').getFullList<ProposalModel>({ sort: '-created' }),
        ])
        setCustomers(custRes)
        setProposals(propRes)

        if (id) {
          const rec = await pb.collection('contracts').getOne(id)
          setFormData({
            numero: rec.numero,
            nome: rec.nome || '',
            cliente: rec.cliente || '',
            valor_mensal: rec.valor_mensal || 0,
            data_inicio: rec.data_inicio ? rec.data_inicio.slice(0, 10) : '',
            data_fim: rec.data_fim ? rec.data_fim.slice(0, 10) : '',
            recorrente: Boolean(rec.recorrente),
            automatico: Boolean(rec.automatico),
            intervalo: rec.intervalo || 'Mensal',
            dia_referencia: rec.dia_referencia || 5,
            status: rec.status || 'Ativo',
            proposta_id: rec.proposta_id || '',
            descricao: rec.descricao || '',
          })
        } else {
          const num = await getNextSequence('contracts', 'CON')
          setFormData((prev) => ({ ...prev, numero: num }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.cliente || formData.valor_mensal <= 0) {
      toast({
        title: 'Atenção',
        description: 'Cliente e Valor Mensal são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        data_fim: formData.data_fim || null,
        proposta_id: formData.proposta_id || null,
      }

      if (isEditing && id) {
        await pb.collection('contracts').update(id, payload)
        toast({ title: 'Contrato atualizado com sucesso!' })
      } else {
        await pb.collection('contracts').create(payload)
        toast({ title: 'Contrato cadastrado com sucesso!' })
      }
      navigate('/propostas-contratos/contratos')
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <Link to="/propostas-contratos/contratos">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar Contrato ${formData.numero}` : 'Novo Contrato Recorrente'}
          </h2>
          <p className="text-xs text-slate-500">
            Defina o valor mensal, cliente e automação para geração periódica de notas fiscais.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados do Contrato
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número do Contrato</Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Contrato / Objeto
              </Label>
              <Input
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Contrato de Manutenção Preventiva Mensal"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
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
              <Label className="text-xs font-semibold text-slate-700">Valor Mensal (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.valor_mensal || ''}
                onChange={(e) =>
                  setFormData({ ...formData, valor_mensal: parseFloat(e.target.value) || 0 })
                }
                placeholder="0,00"
                required
                className="h-9 text-xs font-bold text-teal-800"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Início</Label>
              <Input
                type="date"
                value={formData.data_inicio}
                onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Fim (Opcional)</Label>
              <Input
                type="date"
                value={formData.data_fim}
                onChange={(e) => setFormData({ ...formData, data_fim: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status do Contrato</Label>
              <Select
                value={formData.status}
                onValueChange={(val: any) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ativo">Ativo</SelectItem>
                  <SelectItem value="Pausado">Pausado</SelectItem>
                  <SelectItem value="Encerrado">Encerrado</SelectItem>
                  <SelectItem value="Cancelado">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Serviços Inclusos
              </Label>
              <Textarea
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Detalhes dos atendimentos mensais, cláusulas de reajuste, SLA..."
                className="text-xs min-h-[80px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* Automação de Notas Fiscais */}
        <Card className="border-teal-200 shadow-sm bg-teal-50/20">
          <CardHeader className="pb-3 border-b border-teal-100 flex flex-row items-center gap-2">
            <Zap className="h-4 w-4 text-amber-500" />
            <CardTitle className="text-sm font-semibold text-teal-950">
              Automação de Recorrência & Faturamento
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex flex-col sm:flex-row gap-6">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="recorrente"
                  checked={formData.recorrente}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, recorrente: Boolean(checked) })
                  }
                />
                <Label htmlFor="recorrente" className="text-xs font-medium cursor-pointer">
                  Contrato Recorrente
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="automatico"
                  checked={formData.automatico}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, automatico: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor="automatico"
                  className="text-xs font-medium text-teal-900 cursor-pointer"
                >
                  Criar nota fiscal e fatura automaticamente
                </Label>
              </div>
            </div>

            {formData.automatico && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-teal-100">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Intervalo de Cobrança
                  </Label>
                  <Select
                    value={formData.intervalo}
                    onValueChange={(val: any) => setFormData({ ...formData, intervalo: val })}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Mensal">Mensal</SelectItem>
                      <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                      <SelectItem value="Semanal">Semanal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Dia de Referência para Emissão
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={formData.dia_referencia || 1}
                    onChange={(e) =>
                      setFormData({ ...formData, dia_referencia: parseInt(e.target.value) || 1 })
                    }
                    className="h-9 text-xs bg-white"
                  />
                  <span className="text-[11px] text-slate-500">
                    O robô do sistema (cron horário) gerará a fatura/nota automaticamente neste dia.
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Link to="/propostas-contratos/contratos">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Contrato
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
