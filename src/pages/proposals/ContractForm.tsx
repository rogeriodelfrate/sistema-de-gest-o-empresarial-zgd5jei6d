import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProposalModel,
  CostCenterModel,
  getNextSequence,
  calculateLocacaoPricing,
} from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2, Zap, Calculator, PieChart } from 'lucide-react'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'

export default function ContractForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [costCenters, setCostCenters] = useState<CostCenterModel[]>([])
  const [loading, setLoading] = useState(false)

  // Itens 24 e 25: Reajuste, Período, Modalidade Venda vs Locação
  const [custoMateriaisCalc, setCustoMateriaisCalc] = useState<number>(10000)
  const [markupCalc, setMarkupCalc] = useState<number>(1.5)
  const [servicosTaxaCalc, setServicosTaxaCalc] = useState<number>(3500)

  const [usersList, setUsersList] = useState<any[]>([])

  const [formData, setFormData] = useState({
    numero: '',
    nome: '',
    cliente: '',
    endereco_execucao: '',
    valor_mensal: 0,
    modalidade: 'Venda' as 'Venda' | 'Locação',
    meses_locacao: 36 as number,
    taxa_implantacao: 0 as number,
    indice_reajuste: 'IPCA' as 'IPCA' | 'IGP-M' | 'INPC' | 'Fixo' | 'Outro',
    periodo_reajuste: 'Anual' as 'Anual' | 'Semestral' | 'Bienal' | 'Nenhum',
    centro_custo: '',
    data_inicio: new Date().toISOString().slice(0, 10),
    data_fim: '',
    recorrente: true,
    automatico: false,
    intervalo: 'Mensal' as 'Mensal' | 'Quinzenal' | 'Semanal',
    dia_referencia: 5,
    status: 'Ativo' as 'Ativo' | 'Pausado' | 'Encerrado' | 'Cancelado',
    proposta_id: '',
    descricao: '',
    vendedor: '',
  })

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, propRes, ccRes, usersRes, rolesRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('proposals').getFullList<ProposalModel>({ sort: '-created' }),
          pb.collection('cost_centers').getFullList<CostCenterModel>({ sort: 'codigo' }),
          pb.collection('users').getFullList(),
          pb.collection('user_roles').getFullList(),
        ])
        setCustomers(custRes)
        setProposals(propRes)
        setCostCenters(ccRes)

        const consultores = usersRes.filter((u: any) => {
          const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
          const roles = Array.isArray(r?.roles) ? r.roles : []
          return (
            u.email === 'rogeriodelfrate@gmail.com' ||
            r?.role === 'Admin' ||
            r?.nivel_acesso === 'Consultor Comercial' ||
            r?.nivel_acesso === 'Administrador' ||
            roles.includes('Consultor Comercial') ||
            roles.includes('Administrador')
          )
        })
        setUsersList(consultores.length > 0 ? consultores : usersRes)

        if (id) {
          const rec = await pb.collection('contracts').getOne(id)
          setFormData({
            numero: rec.numero,
            nome: rec.nome || '',
            cliente: rec.cliente || '',
            endereco_execucao: (rec as any).endereco_execucao || '',
            valor_mensal: rec.valor_mensal || 0,
            data_inicio: rec.data_inicio ? rec.data_inicio.slice(0, 10) : '',
            data_fim: rec.data_fim ? rec.data_fim.slice(0, 10) : '',
            recorrente: Boolean(rec.recorrente),
            automatico: Boolean(rec.automatico),
            intervalo: rec.intervalo || 'Mensal',
            dia_referencia: rec.dia_referencia || 5,
            status: rec.status || 'Ativo',
            proposta_id: rec.proposta_id || '',
            modalidade: rec.modalidade || 'Venda',
            meses_locacao: rec.meses_locacao || 36,
            taxa_implantacao: rec.taxa_implantacao || 0,
            indice_reajuste: rec.indice_reajuste || 'IPCA',
            periodo_reajuste: rec.periodo_reajuste || 'Anual',
            centro_custo: rec.centro_custo || '',
            descricao: rec.descricao || '',
            vendedor: rec.vendedor || '',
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

  // Recalcular locação com a regra exata do Item 25:
  // Custo materiais x markup = valor de venda
  // Pago até a metade do tempo do contrato (12, 24, 36, 48, 60 meses) para mensalidade
  // Taxa de implantação no valor do serviço
  const handleRecalculateLocacao = (custo: number, mk: number, serv: number, meses: number) => {
    const res = calculateLocacaoPricing({
      custoMateriais: custo,
      markup: mk,
      valorServicos: serv,
      mesesContrato: meses,
    })
    setFormData((prev) => ({
      ...prev,
      valor_mensal: Number(res.mensalidadeLocacao.toFixed(2)),
      taxa_implantacao: Number(res.taxaImplantacao.toFixed(2)),
      meses_locacao: meses,
    }))
  }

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
        endereco_execucao: formData.endereco_execucao || null,
        data_fim: formData.data_fim || null,
        proposta_id: formData.proposta_id || null,
        vendedor: formData.vendedor || null,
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
              <CustomerCombobox
                customers={customers}
                value={formData.cliente}
                onChange={(val) =>
                  setFormData({ ...formData, cliente: val, endereco_execucao: '' })
                }
                placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                required
              />
            </div>

            {/* SELETOR DE UNIDADE/ENDEREÇO DO CLIENTE */}
            <div className="md:col-span-3">
              <ClientAddressSelector
                clienteId={formData.cliente}
                value={formData.endereco_execucao}
                onChange={(addressId) =>
                  setFormData((prev) => ({ ...prev, endereco_execucao: addressId }))
                }
                helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
              />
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

            {/* Item 24: Índice de Reajuste e Período */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Índice de Reajuste (Item 24)
              </Label>
              <Select
                value={formData.indice_reajuste}
                onValueChange={(val: any) => setFormData({ ...formData, indice_reajuste: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="IPCA">IPCA (IBGE)</SelectItem>
                  <SelectItem value="IGP-M">IGP-M (FGV)</SelectItem>
                  <SelectItem value="INPC">INPC</SelectItem>
                  <SelectItem value="Fixo">Fixo / Sem Reajuste</SelectItem>
                  <SelectItem value="Outro">Outro Acordo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Período de Reajuste (Item 24)
              </Label>
              <Select
                value={formData.periodo_reajuste}
                onValueChange={(val: any) => setFormData({ ...formData, periodo_reajuste: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Anual">Anual (A cada 12 meses)</SelectItem>
                  <SelectItem value="Semestral">Semestral (A cada 6 meses)</SelectItem>
                  <SelectItem value="Bienal">Bienal (A cada 24 meses)</SelectItem>
                  <SelectItem value="Nenhum">Nenhum</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Centro de Custo Vinculado (Item 11) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <PieChart className="h-3.5 w-3.5 text-blue-900" /> Centro de Custo
              </Label>
              <Select
                value={formData.centro_custo || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, centro_custo: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o centro de custo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum Centro de Custo</SelectItem>
                  {costCenters.map((cc) => (
                    <SelectItem key={cc.id} value={cc.nome}>
                      {cc.codigo} - {cc.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Consultor / Vendedor Responsável */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Consultor / Vendedor Responsável
              </Label>
              <Select
                value={formData.vendedor || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, vendedor: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o vendedor responsável..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum vendedor direto</SelectItem>
                  {usersList.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email}{' '}
                      {u.email === 'rogeriodelfrate@gmail.com' ? '(Admin/Consultor)' : ''}
                    </SelectItem>
                  ))}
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

        {/* Item 25: Opção de Venda ou Locação com Regra Específica */}
        <Card className="border-blue-200 shadow-sm bg-blue-50/20">
          <CardHeader className="pb-3 border-b border-blue-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-900" />
              <CardTitle className="text-sm font-semibold text-blue-950">
                Modalidade Contratual: Venda vs Locação (Item 25)
              </CardTitle>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={formData.modalidade === 'Venda' ? 'default' : 'outline'}
                onClick={() => setFormData({ ...formData, modalidade: 'Venda' })}
                className="h-7 text-xs"
              >
                Venda
              </Button>
              <Button
                type="button"
                size="sm"
                variant={formData.modalidade === 'Locação' ? 'default' : 'outline'}
                onClick={() => setFormData({ ...formData, modalidade: 'Locação' })}
                className="h-7 text-xs bg-blue-900 text-white"
              >
                Locação de Equipamentos
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {formData.modalidade === 'Locação' ? (
              <div className="space-y-4 bg-white p-4 rounded border border-blue-200 text-xs">
                <div className="p-3 bg-blue-50 rounded border border-blue-200 text-blue-900 text-xs leading-relaxed">
                  <strong>Regra de Locação (Item 25):</strong> O custo dos materiais é multiplicado
                  pelo markup para gerar o valor de venda. Esse valor é amortizado até a metade do
                  prazo do contrato (12, 24, 36, 48 ou 60 meses) para calcular a mensalidade,
                  somando-se a taxa de implantação no valor do serviço.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Prazo do Contrato
                    </Label>
                    <Select
                      value={String(formData.meses_locacao)}
                      onValueChange={(val) => {
                        const m = parseInt(val)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          markupCalc,
                          servicosTaxaCalc,
                          m,
                        )
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="12">12 Meses (Amortiza em 6x)</SelectItem>
                        <SelectItem value="24">24 Meses (Amortiza em 12x)</SelectItem>
                        <SelectItem value="36">36 Meses (Amortiza em 18x)</SelectItem>
                        <SelectItem value="48">48 Meses (Amortiza em 24x)</SelectItem>
                        <SelectItem value="60">60 Meses (Amortiza em 30x)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Custo dos Materiais (R$)
                    </Label>
                    <Input
                      type="number"
                      step="100"
                      value={custoMateriaisCalc}
                      onChange={(e) => {
                        const c = parseFloat(e.target.value) || 0
                        setCustoMateriaisCalc(c)
                        handleRecalculateLocacao(
                          c,
                          markupCalc,
                          servicosTaxaCalc,
                          formData.meses_locacao,
                        )
                      }}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Markup Aplicado</Label>
                    <Input
                      type="number"
                      step="0.05"
                      value={markupCalc}
                      onChange={(e) => {
                        const mk = parseFloat(e.target.value) || 1
                        setMarkupCalc(mk)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          mk,
                          servicosTaxaCalc,
                          formData.meses_locacao,
                        )
                      }}
                      className="h-9 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Taxa Implantação / Serviços (R$)
                    </Label>
                    <Input
                      type="number"
                      step="100"
                      value={servicosTaxaCalc}
                      onChange={(e) => {
                        const s = parseFloat(e.target.value) || 0
                        setServicosTaxaCalc(s)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          markupCalc,
                          s,
                          formData.meses_locacao,
                        )
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border rounded flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div>
                    <span className="text-slate-500">Valor de Venda Base dos Materiais:</span>{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(custoMateriaisCalc * markupCalc)}
                    </strong>
                    <div className="text-[11px] text-slate-400">
                      Amortização em {Math.floor(formData.meses_locacao / 2)} parcelas mensais
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] font-bold text-slate-400 block uppercase">
                      Mensalidade de Locação Calculada
                    </span>
                    <span className="text-xl font-black text-blue-950 font-mono">
                      {formatCurrency(formData.valor_mensal)} /mês
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Contrato em modalidade tradicional de venda/prestação de serviços mensais fixos.
              </p>
            )}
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
