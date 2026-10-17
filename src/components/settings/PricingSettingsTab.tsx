import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import {
  Calculator,
  Plus,
  Trash2,
  Save,
  ArrowUpDown,
  Percent,
  CheckCircle2,
  Table as TableIcon,
  HelpCircle,
  TrendingUp,
  Sliders,
  DollarSign,
  Edit2,
  Sparkles,
} from 'lucide-react'
import {
  PricingSettingsModel,
  PricingComponent,
  PriceTableModel,
  CUSTOMER_CLASSIFICATION_OPTIONS,
} from '@/types/erp'
import {
  getPricingSettings,
  savePricingSettings,
  calculateTotalMarkupRate,
  calculateSuggestedAdminRate,
  listPriceTables,
  calculateOfficialPrice,
} from '@/services/pricingService'
import pb from '@/lib/pocketbase/client'
import { formatCurrency } from '@/lib/formatters'

export function PricingSettingsTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState<PricingSettingsModel | null>(null)

  // Componentes da cadeia oficial de formação de preço
  const [componentes, setComponentes] = useState<PricingComponent[]>([])

  // Taxa administrativa oficial (digitada/escolhida)
  const [taxaOficial, setTaxaOficial] = useState<number>(15)

  // Quadro de estimativa sugerida de taxa administrativa
  const [custoPessoal, setCustoPessoal] = useState<number>(360000)
  const [custoOperacional, setCustoOperacional] = useState<number>(180000)
  const [custoMateriais, setCustoMateriais] = useState<number>(120000)
  const [metaFaturamento, setMetaFaturamento] = useState<number>(4400000)

  // Tabelas especiais de preço (Bloco 2)
  const [tables, setTables] = useState<PriceTableModel[]>([])
  const [editingTable, setEditingTable] = useState<PriceTableModel | null>(null)
  const [tableModalOpen, setTableModalOpen] = useState(false)
  const [tableFormData, setTableFormData] = useState({
    nome: '',
    descricao: '',
    classificacao_cliente: '',
    percentual_servicos: 0,
    percentual_produtos: 0,
    status: 'Ativa' as 'Ativa' | 'Inativa',
    padrao: false,
  })

  // Simulador rápido na tela
  const [simCusto, setSimCusto] = useState<number>(100)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      setLoading(true)
      const [pricingData, tablesData] = await Promise.all([getPricingSettings(), listPriceTables()])

      setSettings(pricingData)
      setComponentes(pricingData.componentes || [])
      setTaxaOficial(Number(pricingData.taxa_administrativa_oficial) || 15)
      setCustoPessoal(Number(pricingData.custo_pessoal_anual) || 360000)
      setCustoOperacional(Number(pricingData.custo_operacional_anual) || 180000)
      setCustoMateriais(Number(pricingData.custo_materiais_anual) || 120000)
      setMetaFaturamento(Number(pricingData.meta_faturamento_anual) || 4400000)
      setTables(tablesData)
    } catch (err: any) {
      console.error('Erro ao carregar dados de precificação:', err)
      toast({
        title: 'Erro ao carregar precificação',
        description: err?.message || 'Falha ao buscar parâmetros do servidor.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  // Cálculos derivados em tempo real
  const totalPercentualCadeia = calculateTotalMarkupRate(componentes)

  const adminCalculo = calculateSuggestedAdminRate({
    custoPessoalAnual: custoPessoal,
    custoOperacionalAnual: custoOperacional,
    custoMateriaisAnual: custoMateriais,
    metaFaturamentoAnual: metaFaturamento,
  })

  const simResultado = calculateOfficialPrice(simCusto, componentes)

  // Gerenciamento de componentes da cadeia
  const handleAddComponent = () => {
    const nextOrder = componentes.length + 1
    const newComp: PricingComponent = {
      id: `comp-${Date.now()}`,
      nome: 'Novo Componente de Custo/Margem',
      percentual: 5,
      habilitado: true,
      ordem: nextOrder,
      tipo: 'outro',
    }
    setComponentes([...componentes, newComp])
  }

  const handleUpdateComponent = (id: string, fields: Partial<PricingComponent>) => {
    setComponentes((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c
        const updated = { ...c, ...fields }
        // Se for o componente de taxa administrativa, sincroniza com taxaOficial se aplicável
        if (updated.tipo === 'taxa_adm' && fields.percentual !== undefined) {
          setTaxaOficial(Number(fields.percentual) || 0)
        }
        return updated
      }),
    )
  }

  const handleRemoveComponent = (id: string) => {
    setComponentes((prev) => prev.filter((c) => c.id !== id))
  }

  // Aplicar sugestão de taxa administrativa ao componente oficial
  const handleApplySuggestedAdmin = () => {
    const sugerida = adminCalculo.taxaSugerida
    setTaxaOficial(sugerida)

    // Atualiza ou adiciona o componente de taxa administrativa
    setComponentes((prev) => {
      const idx = prev.findIndex(
        (c) => c.tipo === 'taxa_adm' || c.nome.toLowerCase().includes('administrativa'),
      )
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = { ...next[idx], percentual: sugerida, habilitado: true }
        return next
      } else {
        return [
          ...prev,
          {
            id: `comp-${Date.now()}`,
            nome: 'Taxa Administrativa (Estrutura / Operação)',
            percentual: sugerida,
            habilitado: true,
            ordem: prev.length + 1,
            tipo: 'taxa_adm',
          },
        ]
      }
    })

    toast({
      title: 'Taxa Administrativa aplicada!',
      description: `O valor oficial na cadeia foi atualizado para ${sugerida.toFixed(2)}%. Lembre-se de clicar em "Salvar Estrutura".`,
    })
  }

  // Salvar tudo no backend
  const handleSaveAll = async () => {
    try {
      setSaving(true)
      await savePricingSettings(
        {
          componentes,
          taxa_administrativa_oficial: taxaOficial,
          custo_pessoal_anual: custoPessoal,
          custo_operacional_anual: custoOperacional,
          custo_materiais_anual: custoMateriais,
          meta_faturamento_anual: metaFaturamento,
          taxa_adm_sugerida_calculada: adminCalculo.taxaSugerida,
        },
        settings?.id,
      )

      toast({
        title: 'Precificação atualizada!',
        description: 'Os índices da cadeia oficial e parâmetros foram gravados com sucesso.',
      })
      await loadData()
    } catch (err: any) {
      console.error('Erro ao salvar precificação:', err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao gravar parâmetros de precificação.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  // Gestão de tabelas especiais
  const handleOpenTableModal = (table?: PriceTableModel) => {
    if (table) {
      setEditingTable(table)
      setTableFormData({
        nome: table.nome,
        descricao: table.descricao || '',
        classificacao_cliente: table.classificacao_cliente || '',
        percentual_servicos: Number(table.percentual_servicos) || 0,
        percentual_produtos: Number(table.percentual_produtos) || 0,
        status: table.status || 'Ativa',
        padrao: !!table.padrao,
      })
    } else {
      setEditingTable(null)
      setTableFormData({
        nome: '',
        descricao: '',
        classificacao_cliente: 'Comissão Especial',
        percentual_servicos: 0,
        percentual_produtos: 0,
        status: 'Ativa',
        padrao: false,
      })
    }
    setTableModalOpen(true)
  }

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const payload = {
        nome: tableFormData.nome.trim(),
        descricao: tableFormData.descricao.trim(),
        classificacao_cliente: tableFormData.classificacao_cliente.trim(),
        percentual_servicos: Number(tableFormData.percentual_servicos) || 0,
        percentual_produtos: Number(tableFormData.percentual_produtos) || 0,
        status: tableFormData.status,
        padrao: tableFormData.padrao,
        tipo_ajuste:
          tableFormData.percentual_servicos < 0 || tableFormData.percentual_produtos < 0
            ? 'Desconto'
            : tableFormData.percentual_servicos > 0 || tableFormData.percentual_produtos > 0
              ? 'Acrescimo'
              : 'Fixo',
        percentual_ajuste: Math.abs(Number(tableFormData.percentual_servicos) || 0),
      }

      if (editingTable) {
        await pb.collection('price_tables').update(editingTable.id, payload)
        toast({ title: 'Tabela atualizada com sucesso!' })
      } else {
        await pb.collection('price_tables').create(payload)
        toast({ title: 'Nova tabela criada com sucesso!' })
      }

      setTableModalOpen(false)
      const freshTables = await listPriceTables()
      setTables(freshTables)
    } catch (err: any) {
      console.error('Erro ao salvar tabela:', err)
      toast({
        title: 'Erro ao salvar tabela',
        description: err?.message || 'Falha ao comunicar com o servidor.',
        variant: 'destructive',
      })
    }
  }

  const handleDeleteTable = async (id: string, nome: string) => {
    if (confirm(`Tem certeza que deseja excluir a tabela "${nome}"?`)) {
      try {
        await pb.collection('price_tables').delete(id)
        toast({ title: 'Tabela excluída' })
        const freshTables = await listPriceTables()
        setTables(freshTables)
      } catch (err: any) {
        toast({
          title: 'Erro ao excluir',
          description: err?.message,
          variant: 'destructive',
        })
      }
    }
  }

  if (loading) {
    return (
      <Card className="border-slate-200">
        <CardContent className="py-12 text-center text-xs text-slate-500">
          Carregando estrutura oficial de precificação...
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* CABEÇALHO & BOTÃO SALVAR GERAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-bold">Estrutura de Precificação Oficial</h2>
            <Badge className="bg-amber-400 text-blue-950 font-bold text-[10px]">
              Cálculo Global
            </Badge>
          </div>
          <p className="text-xs text-blue-100 max-w-2xl">
            Defina os componentes percentuais da cadeia (impostos, taxa administrativa, comissões e
            margem). O preço de venda de todos os produtos e serviços deriva desta composição
            oficial, tornando o markup um resultado da operação.
          </p>
        </div>

        <Button
          type="button"
          onClick={handleSaveAll}
          disabled={saving}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 gap-1.5 shadow-sm shrink-0"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Gravando...' : 'Salvar Estrutura'}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* BLOCO 1A: CADEIA OFICIAL DE FORMAÇÃO DE PREÇO (7 COLUNAS) */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="border-slate-200 shadow-sm bg-white">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-blue-700" />
                  Cadeia Percentual Oficial
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  Todos os índices são editáveis e compõem o percentual oficial aplicado sobre o
                  custo.
                </CardDescription>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddComponent}
                className="h-8 text-xs gap-1 border-blue-200 text-blue-800 hover:bg-blue-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Índice
              </Button>
            </CardHeader>

            <CardContent className="pt-4 space-y-3">
              <div className="space-y-2.5">
                {componentes.map((comp, idx) => (
                  <div
                    key={comp.id}
                    className={`p-3 rounded-lg border transition-all ${
                      comp.habilitado
                        ? 'border-slate-200 bg-slate-50/70'
                        : 'border-slate-200 bg-slate-100/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-6 text-center text-xs font-mono font-bold text-slate-400">
                        #{idx + 1}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <Input
                          value={comp.nome}
                          onChange={(e) => handleUpdateComponent(comp.id, { nome: e.target.value })}
                          placeholder="Nome do componente (ex: Impostos)"
                          className="h-8 text-xs font-semibold bg-white"
                        />
                      </div>

                      <div className="w-28 space-y-1">
                        <div className="relative">
                          <Input
                            type="number"
                            step="0.01"
                            value={comp.percentual}
                            onChange={(e) =>
                              handleUpdateComponent(comp.id, {
                                percentual: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="h-8 text-xs font-bold font-mono pr-6 bg-white text-right"
                          />
                          <span className="absolute right-2 top-2 text-xs font-bold text-slate-400 pointer-events-none">
                            %
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pl-1 shrink-0">
                        <Switch
                          checked={comp.habilitado}
                          onCheckedChange={(checked) =>
                            handleUpdateComponent(comp.id, { habilitado: checked })
                          }
                          title={comp.habilitado ? 'Desativar componente' : 'Ativar componente'}
                        />

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveComponent(comp.id)}
                          className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Remover este índice"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* BARRA DE TOTALIZADOR DA CADEIA */}
              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/60 mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-blue-700" />
                    Soma dos Percentuais Ativos da Cadeia:
                  </div>
                  <p className="text-[11px] text-blue-700">
                    Fórmula Oficial: Preço de Venda = Custo × (1 +{' '}
                    {totalPercentualCadeia.toFixed(2)}%)
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-2xl font-black text-blue-900 font-mono">
                    +{totalPercentualCadeia.toFixed(2)}%
                  </span>
                  <div className="text-[10px] text-blue-600 font-medium">
                    Markup base resultante: {(1 + totalPercentualCadeia / 100).toFixed(3)}x
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* SIMULADOR RÁPIDO DO CÁLCULO OFICIAL */}
          <Card className="border-slate-200 shadow-sm bg-gradient-to-br from-slate-50 to-white">
            <CardHeader className="pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Simulador do Cálculo Oficial
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600">Custo do Item</Label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-semibold text-slate-400">
                      R$
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      value={simCusto}
                      onChange={(e) => setSimCusto(parseFloat(e.target.value) || 0)}
                      className="h-8 text-xs font-mono pl-8 bg-white"
                    />
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-0.5">
                  <div className="text-[10px] uppercase font-semibold text-slate-400">
                    Composição
                  </div>
                  <div className="text-xs font-bold text-slate-700 font-mono">
                    +{totalPercentualCadeia.toFixed(2)}%
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-0.5">
                  <div className="text-[10px] uppercase font-bold text-emerald-700">
                    Preço Sugerido
                  </div>
                  <div className="text-sm font-black text-emerald-900 font-mono">
                    {formatCurrency(simResultado.precoSugerido)}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 space-y-0.5">
                  <div className="text-[10px] uppercase font-bold text-blue-700">
                    Markup Comercial
                  </div>
                  <div className="text-sm font-black text-blue-900 font-mono">
                    {simResultado.markupResultante.toFixed(2)}x
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* BLOCO 1B: TAXA ADMINISTRATIVA SUGERIDA (5 COLUNAS) */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="border-amber-200 shadow-sm bg-white">
            <CardHeader className="pb-3 border-b border-amber-100 bg-amber-50/50">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-bold text-amber-950 flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-amber-600" />
                    Taxa Administrativa Sugerida
                  </CardTitle>
                  <CardDescription className="text-xs text-amber-800/80 mt-0.5">
                    Quadro analítico à parte: estima a taxa pelo tamanho da organização em relação à
                    meta anual de faturamento.
                  </CardDescription>
                </div>
                <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]">
                  Sugestão
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                <strong>Importante:</strong> estes valores servem apenas para estimativa e não
                sobrescrevem o índice oficial automaticamente. O valor na cadeia é decidido por
                você.
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Folha de Pessoal Anual (R$)
                  </Label>
                  <Input
                    type="number"
                    step="1000"
                    value={custoPessoal}
                    onChange={(e) => setCustoPessoal(parseFloat(e.target.value) || 0)}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Custos Operacionais Anuais (R$)
                  </Label>
                  <Input
                    type="number"
                    step="1000"
                    value={custoOperacional}
                    onChange={(e) => setCustoOperacional(parseFloat(e.target.value) || 0)}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Gastos com Materiais / Insumos Anuais (R$)
                  </Label>
                  <Input
                    type="number"
                    step="1000"
                    value={custoMateriais}
                    onChange={(e) => setCustoMateriais(parseFloat(e.target.value) || 0)}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Meta Anual de Faturamento (R$)
                  </Label>
                  <Input
                    type="number"
                    step="10000"
                    value={metaFaturamento}
                    onChange={(e) => setMetaFaturamento(parseFloat(e.target.value) || 0)}
                    className="h-8 text-xs font-mono font-bold text-blue-900"
                  />
                </div>
              </div>

              {/* RESULTADO DA ESTIMATIVA */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Soma dos Custos Anuais:</span>
                  <strong className="font-mono">
                    {formatCurrency(adminCalculo.totalCustosAnuais)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Meta de Faturamento:</span>
                  <strong className="font-mono">
                    {formatCurrency(adminCalculo.metaFaturamento)}
                  </strong>
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Taxa Sugerida Calculada:
                    </span>
                    <span className="text-[10px] text-slate-500">
                      (Custos Totais ÷ Meta Anual) × 100
                    </span>
                  </div>
                  <span className="text-xl font-black text-amber-700 font-mono">
                    {adminCalculo.taxaSugerida.toFixed(2)}%
                  </span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplySuggestedAdmin}
                className="w-full text-xs font-semibold border-amber-300 text-amber-900 hover:bg-amber-100 gap-1.5"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-600" />
                Aplicar Sugestão à Cadeia Oficial ({adminCalculo.taxaSugerida.toFixed(2)}%)
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* BLOCO 2: TABELAS ESPECIAIS & CLASSIFICAÇÃO DE CLIENTES */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TableIcon className="h-4 w-4 text-teal-700" />
              Tabelas Especiais por Classificação do Cliente
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Prévia das regras (+/− X% em serviços e produtos, separadamente) vinculadas às
              classificações dos clientes. O usuário informará as condições comerciais reais depois.
            </CardDescription>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => handleOpenTableModal()}
            className="h-8 text-xs gap-1.5 bg-teal-700 hover:bg-teal-800 text-white shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova Tabela Especial
          </Button>
        </CardHeader>

        <CardContent className="pt-4 p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Tabela</th>
                  <th className="px-4 py-3">Classificação Vinculada</th>
                  <th className="px-4 py-3 text-center">Ajuste em Serviços</th>
                  <th className="px-4 py-3 text-center">Ajuste em Produtos</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tables.map((table) => {
                  const sPerc = Number(table.percentual_servicos) || 0
                  const pPerc = Number(table.percentual_produtos) || 0

                  return (
                    <tr key={table.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{table.nome}</span>
                          {table.padrao && (
                            <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px]">
                              Oficial Padrão
                            </Badge>
                          )}
                        </div>
                        {table.descricao && (
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-md line-clamp-1">
                            {table.descricao}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className="font-normal text-xs bg-slate-50 text-slate-700"
                        >
                          {table.classificacao_cliente || 'Todas / Geral'}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-center font-mono font-bold">
                        <span
                          className={
                            sPerc > 0
                              ? 'text-emerald-700'
                              : sPerc < 0
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }
                        >
                          {sPerc > 0 ? `+${sPerc}%` : `${sPerc}%`}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center font-mono font-bold">
                        <span
                          className={
                            pPerc > 0
                              ? 'text-emerald-700'
                              : pPerc < 0
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }
                        >
                          {pPerc > 0 ? `+${pPerc}%` : `${pPerc}%`}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <Badge
                          className={
                            table.status === 'Ativa'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }
                        >
                          {table.status || 'Ativa'}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenTableModal(table)}
                            className="h-7 w-7 p-0 text-slate-500 hover:text-blue-700 hover:bg-blue-50"
                            title="Editar tabela"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          {!table.padrao && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteTable(table.id, table.nome)}
                              className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              title="Excluir tabela"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL CRIAR / EDITAR TABELA ESPECIAL */}
      <Dialog open={tableModalOpen} onOpenChange={setTableModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingTable ? 'Editar Tabela de Preço' : 'Nova Tabela de Preço'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure os percentuais de acréscimo (+) ou desconto (−) em relação à tabela oficial.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTable} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome da Tabela *</Label>
              <Input
                required
                value={tableFormData.nome}
                onChange={(e) => setTableFormData({ ...tableFormData, nome: e.target.value })}
                placeholder="Ex: Comissão Especial"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Classificação de Cliente Vinculada
              </Label>
              <select
                value={tableFormData.classificacao_cliente}
                onChange={(e) =>
                  setTableFormData({ ...tableFormData, classificacao_cliente: e.target.value })
                }
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs shadow-xs focus:outline-hidden focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Geral / Todas</option>
                {CUSTOMER_CLASSIFICATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Ajuste em Serviços (%)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  value={tableFormData.percentual_servicos}
                  onChange={(e) =>
                    setTableFormData({
                      ...tableFormData,
                      percentual_servicos: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="Ex: -5 ou 10"
                  className="h-9 text-xs font-mono"
                />
                <span className="text-[10px] text-slate-400 block">Negativo = Desconto</span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Ajuste em Produtos (%)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  value={tableFormData.percentual_produtos}
                  onChange={(e) =>
                    setTableFormData({
                      ...tableFormData,
                      percentual_produtos: parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="Ex: 5 ou -10"
                  className="h-9 text-xs font-mono"
                />
                <span className="text-[10px] text-slate-400 block">Positivo = Acréscimo</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Descrição / Política</Label>
              <Input
                value={tableFormData.descricao}
                onChange={(e) => setTableFormData({ ...tableFormData, descricao: e.target.value })}
                placeholder="Ex: Tabela negociada para parceiros"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTableModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" className="bg-teal-700 hover:bg-teal-800 text-xs">
                Salvar Tabela
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default PricingSettingsTab
