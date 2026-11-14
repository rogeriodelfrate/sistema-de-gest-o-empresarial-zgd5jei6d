import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
  RotateCcw,
  CheckCircle2,
  Table as TableIcon,
  TrendingUp,
  Sliders,
  DollarSign,
  Edit2,
  Sparkles,
  Package,
  Wrench,
  Building2,
  AlertTriangle,
  Info,
  Loader2,
  ListOrdered,
  Receipt,
  Users,
  ShieldCheck,
  KeyRound,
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
  estimatePriceFromMarkup,
  recalculateAllProductsAndServices,
  RecalculateBaseResult,
  DEFAULT_PRODUTOS_COMPONENTS,
  DEFAULT_SERVICOS_COMPONENTS,
  DEFAULT_SIMPLES_FAIXAS_PRODUTOS,
  DEFAULT_SIMPLES_FAIXAS_SERVICOS,
  calculateSimplesEffectiveRate,
  calculateRBT12FromFinancial,
  updateSimplesTaxInPricingSettings,
  getLaborRateReferences,
  LaborRateReference,
} from '@/services/pricingService'
import { SimplesFaixa } from '@/types/erp'
import pb from '@/lib/pocketbase/client'
import { LocacaoPricingCard } from '@/components/settings/LocacaoPricingCard'
import { formatCurrency } from '@/lib/formatters'

export function PricingSettingsTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState<PricingSettingsModel | null>(null)

  // Duas cadeias percentuais oficiais: PRODUTOS e SERVIÇOS
  const [activeChainTab, setActiveChainTab] = useState<
    'produtos' | 'servicos' | 'simples' | 'mao_de_obra' | 'locacao'
  >('produtos')
  const [componentesProdutos, setComponentesProdutos] = useState<PricingComponent[]>([])
  const [componentesServicos, setComponentesServicos] = useState<PricingComponent[]>([])

  // Bloco 1: Parâmetros de referência de mão de obra de serviços
  const [salarioRefTecnico, setSalarioRefTecnico] = useState<number>(3500)
  const [salarioRefAuxiliar, setSalarioRefAuxiliar] = useState<number>(2200)
  const [salarioRefEngenheiro, setSalarioRefEngenheiro] = useState<number>(6250)
  const [encargosMediosPercentual, setEncargosMediosPercentual] = useState<number>(70)
  const [laborReferences, setLaborReferences] = useState<LaborRateReference | null>(null)

  // Bloco 3: Simples Nacional faixas e cálculo
  const [faixasProdutos, setFaixasProdutos] = useState<SimplesFaixa[]>(
    DEFAULT_SIMPLES_FAIXAS_PRODUTOS,
  )
  const [faixasServicos, setFaixasServicos] = useState<SimplesFaixa[]>(
    DEFAULT_SIMPLES_FAIXAS_SERVICOS,
  )
  const [rbt12Calculado, setRbt12Calculado] = useState<number>(0)
  const [rbt12MesesDetalhe, setRbt12MesesDetalhe] = useState<
    Array<{ mes: string; total: number; qtdNotas: number }>
  >([])
  const [isCalculatingSimples, setIsCalculatingSimples] = useState<boolean>(false)
  const [recalculoAutomaticoAtivo, setRecalculoAutomaticoAtivo] = useState<boolean>(false)

  // Taxa administrativa oficial geral
  const [taxaOficial, setTaxaOficial] = useState<number>(15)

  // Quadro de estimativa sugerida de taxa administrativa
  const [custoPessoalProdutos, setCustoPessoalProdutos] = useState<number>(120000) // apenas administrativo
  const [custoPessoalServicos, setCustoPessoalServicos] = useState<number>(360000) // técnico + administrativo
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
  const [simMarkupEstimativa, setSimMarkupEstimativa] = useState<number>(2.1978)

  // Modal e estado do Recálculo Geral em Massa
  const [recalculatingModalOpen, setRecalculatingModalOpen] = useState(false)
  const [confirmRecalcOpen, setConfirmRecalcOpen] = useState(false)
  const [isRecalculating, setIsRecalculating] = useState(false)
  const [recalcResult, setRecalcResult] = useState<RecalculateBaseResult | null>(null)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      setLoading(true)
      const [pricingData, tablesData] = await Promise.all([getPricingSettings(), listPriceTables()])

      setSettings(pricingData)
      setComponentesProdutos(
        pricingData.componentes_produtos && pricingData.componentes_produtos.length > 0
          ? pricingData.componentes_produtos
          : DEFAULT_PRODUTOS_COMPONENTS,
      )
      setComponentesServicos(
        pricingData.componentes_servicos && pricingData.componentes_servicos.length > 0
          ? pricingData.componentes_servicos
          : DEFAULT_SERVICOS_COMPONENTS,
      )
      setTaxaOficial(Number(pricingData.taxa_administrativa_oficial) || 15)
      setCustoPessoalProdutos(Number(pricingData.custo_pessoal_produtos_anual) || 120000)
      setCustoPessoalServicos(
        Number(pricingData.custo_pessoal_servicos_anual) ||
          Number(pricingData.custo_pessoal_anual) ||
          360000,
      )
      setCustoOperacional(Number(pricingData.custo_operacional_anual) || 180000)
      setCustoMateriais(Number(pricingData.custo_materiais_anual) || 120000)
      setMetaFaturamento(Number(pricingData.meta_faturamento_anual) || 4400000)
      // Bloco 1: Salários de referência e encargos
      setSalarioRefTecnico(Number(pricingData.salario_ref_tecnico) || 3500)
      setSalarioRefAuxiliar(Number(pricingData.salario_ref_auxiliar) || 2200)
      setSalarioRefEngenheiro(Number(pricingData.salario_ref_engenheiro) || 6250)
      setEncargosMediosPercentual(Number(pricingData.encargos_medios_folha_percentual) || 70)
      setRecalculoAutomaticoAtivo(pricingData.simples_recalculo_automatico === true)

      // Bloco 3: Faixas do Simples
      if (pricingData.simples_faixas_produtos && pricingData.simples_faixas_produtos.length > 0) {
        setFaixasProdutos(pricingData.simples_faixas_produtos)
      } else {
        setFaixasProdutos(DEFAULT_SIMPLES_FAIXAS_PRODUTOS)
      }

      if (pricingData.simples_faixas_servicos && pricingData.simples_faixas_servicos.length > 0) {
        setFaixasServicos(pricingData.simples_faixas_servicos)
      } else {
        setFaixasServicos(DEFAULT_SIMPLES_FAIXAS_SERVICOS)
      }

      setTables(tablesData)

      // Derivar salários de referência reais
      const labor = await getLaborRateReferences(pricingData)
      setLaborReferences(labor)

      // Calcular RBT12 real a partir do financeiro (apenas para exibição e referência)
      const rbtRes = await calculateRBT12FromFinancial()
      setRbt12Calculado(rbtRes.rbt12)
      setRbt12MesesDetalhe(rbtRes.faturamentoMeses)

      // REGRA: Ao abrir a tela, o sistema NÃO regrava nem sobrescreve os componentes
      // manuais informados pelo usuário. Apenas se o usuário tiver expressamente ativado
      // a flag simples_recalculo_automatico (desligada por padrão) poder-se-ia cogitar atualização.
      // Por segurança e padrão estrito, a abertura de tela agora é 100% somente leitura.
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

  // Cadeia em foco de acordo com a aba ativa
  const currentChainComponents =
    activeChainTab === 'produtos' ? componentesProdutos : componentesServicos

  // Cálculos derivados em tempo real
  const totalPercentualProdutos = calculateTotalMarkupRate(componentesProdutos)
  const totalPercentualServicos = calculateTotalMarkupRate(componentesServicos)
  const totalPercentualAtivo = calculateTotalMarkupRate(currentChainComponents)

  // Estimativa sugerida de taxa administrativa para a cadeia ativa
  const adminCalculo = calculateSuggestedAdminRate({
    custoPessoalAnual: activeChainTab === 'produtos' ? custoPessoalProdutos : custoPessoalServicos,
    custoOperacionalAnual: custoOperacional,
    custoMateriaisAnual: custoMateriais,
    metaFaturamentoAnual: metaFaturamento,
  })

  // Simulador oficial aplicando a fórmula oficial PV = PC / ((100 - %)/100)
  const simResultado = calculateOfficialPrice(simCusto, currentChainComponents)

  // Estimativa rápida por markup (PV = PC * markup)
  const estimativaResultado = estimatePriceFromMarkup(simCusto, simMarkupEstimativa)

  // Gerenciamento de componentes da cadeia ativa
  const handleAddComponent = () => {
    const list = activeChainTab === 'produtos' ? componentesProdutos : componentesServicos
    const nextOrder = list.length + 1
    const newComp: PricingComponent = {
      id: `${activeChainTab}-comp-${Date.now()}`,
      nome: `Novo Componente de Custo (${activeChainTab === 'produtos' ? 'Produtos' : 'Serviços'})`,
      percentual: 5,
      habilitado: true,
      ordem: nextOrder,
      tipo: 'outro',
      incide_departamentos: false,
    }

    if (activeChainTab === 'produtos') {
      setComponentesProdutos([...componentesProdutos, newComp])
    } else {
      setComponentesServicos([...componentesServicos, newComp])
    }
  }

  const handleUpdateComponent = (id: string, fields: Partial<PricingComponent>) => {
    const updater = (prev: PricingComponent[]) =>
      prev.map((c) => (c.id === id ? { ...c, ...fields } : c))

    if (activeChainTab === 'produtos') {
      setComponentesProdutos(updater)
    } else {
      setComponentesServicos(updater)
    }
  }

  const handleRemoveComponent = (id: string) => {
    if (activeChainTab === 'produtos') {
      setComponentesProdutos((prev) => prev.filter((c) => c.id !== id))
    } else {
      setComponentesServicos((prev) => prev.filter((c) => c.id !== id))
    }
  }

  // Aplicar sugestão de taxa administrativa ao componente oficial da cadeia ativa
  const handleApplySuggestedAdmin = () => {
    const sugerida = adminCalculo.taxaSugerida
    const isProd = activeChainTab === 'produtos'

    const updater = (prev: PricingComponent[]): PricingComponent[] => {
      const idx = prev.findIndex(
        (c) => c.tipo === 'taxa_adm' || c.nome.toLowerCase().includes('administrativa'),
      )
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = {
          ...next[idx],
          percentual: sugerida,
          habilitado: true,
          incide_departamentos: true,
        }
        return next
      } else {
        const novoItem: PricingComponent = {
          id: `${isProd ? 'prod' : 'serv'}-taxa-adm`,
          nome: isProd
            ? 'Taxa Administrativa (Estrutura / Operação - Pessoal Adm)'
            : 'Taxa Administrativa e Operacional (Técnicos + Adm)',
          percentual: sugerida,
          habilitado: true,
          ordem: prev.length + 1,
          tipo: 'taxa_adm',
          incide_departamentos: true,
        }
        return [...prev, novoItem]
      }
    }

    if (isProd) {
      setComponentesProdutos(updater)
    } else {
      setComponentesServicos(updater)
    }

    toast({
      title: `Taxa Administrativa aplicada a ${isProd ? 'Produtos' : 'Serviços'}!`,
      description: `O percentual na cadeia foi atualizado para ${sugerida.toFixed(2)}%. Lembre-se de clicar em "Salvar Estrutura".`,
    })
  }

  // Salvar tudo no backend
  const handleSaveAll = async () => {
    try {
      setSaving(true)
      const updated = await savePricingSettings(
        {
          componentes: componentesProdutos, // fallback de compatibilidade
          componentes_produtos: componentesProdutos,
          componentes_servicos: componentesServicos,
          taxa_administrativa_oficial: taxaOficial,
          custo_pessoal_anual: custoPessoalServicos,
          custo_pessoal_produtos_anual: custoPessoalProdutos,
          custo_pessoal_servicos_anual: custoPessoalServicos,
          custo_operacional_anual: custoOperacional,
          custo_materiais_anual: custoMateriais,
          meta_faturamento_anual: metaFaturamento,
          taxa_adm_sugerida_calculada: adminCalculo.taxaSugerida,
          // Bloco 1: Parâmetros de mão de obra
          salario_ref_tecnico: salarioRefTecnico,
          salario_ref_auxiliar: salarioRefAuxiliar,
          salario_ref_engenheiro: salarioRefEngenheiro,
          encargos_medios_folha_percentual: encargosMediosPercentual,
          // Bloco 3: Faixas do Simples
          simples_faixas_produtos: faixasProdutos,
          simples_faixas_servicos: faixasServicos,
          simples_recalculo_automatico: recalculoAutomaticoAtivo,
          // v0.0.624 — Regra da locação: preserva os índices já gravados (editados na aba Locação)
          locacao_indices: settings?.locacao_indices,
        },
        settings?.id,
      )

      setSettings(updated)
      toast({
        title: 'Estrutura de precificação gravada!',
        description:
          'As cadeias de Produtos e Serviços, alíquotas e parâmetros foram atualizados no servidor.',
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

  // Execução do Recálculo Geral em Massa
  // Calcular alíquotas sugeridas pela tabela do Simples (somente informativo em tela)
  const handleCalcularSimplesInformativo = async () => {
    try {
      setIsCalculatingSimples(true)
      const rbtRes = await calculateRBT12FromFinancial()
      setRbt12Calculado(rbtRes.rbt12)
      setRbt12MesesDetalhe(rbtRes.faturamentoMeses)

      const prodEff = calculateSimplesEffectiveRate(rbtRes.rbt12, faixasProdutos)
      const servEff = calculateSimplesEffectiveRate(rbtRes.rbt12, faixasServicos)

      toast({
        title: 'Alíquota sugerida calculada (informativa)',
        description: `RBT12 apurado: ${formatCurrency(rbtRes.rbt12)} → Produtos: ${prodEff.aliquotaEfetiva.toFixed(2)}% (${prodEff.faixaNome}) | Serviços: ${servEff.aliquotaEfetiva.toFixed(2)}% (${servEff.faixaNome}). Nada foi gravado em seus componentes.`,
      })
    } catch (err: any) {
      console.error('Erro ao calcular sugestão do Simples Nacional:', err)
      toast({
        title: 'Erro ao calcular alíquota sugerida',
        description: err?.message || 'Falha ao processar simulação das alíquotas.',
        variant: 'destructive',
      })
    } finally {
      setIsCalculatingSimples(false)
    }
  }

  // Aplicar explicitamente as alíquotas calculadas aos componentes de imposto (ação intencional do usuário)
  const handleAplicarAliquotasCalculadas = async () => {
    try {
      setIsCalculatingSimples(true)
      const rbtRes = await calculateRBT12FromFinancial()
      setRbt12Calculado(rbtRes.rbt12)
      setRbt12MesesDetalhe(rbtRes.faturamentoMeses)

      const prodEff = calculateSimplesEffectiveRate(rbtRes.rbt12, faixasProdutos)
      const servEff = calculateSimplesEffectiveRate(rbtRes.rbt12, faixasServicos)

      const updateRes = await updateSimplesTaxInPricingSettings({
        aliquotaProdutos: prodEff.aliquotaEfetiva,
        aliquotaServicos: servEff.aliquotaEfetiva,
        rbt12: rbtRes.rbt12,
        faixaProdutosNome: prodEff.faixaNome,
        faixaServicosNome: servEff.faixaNome,
        origem: 'manual_painel',
        executadoPor: 'Gestor (Ação explícita no Painel)',
      })

      setSettings(updateRes.settings)
      if (updateRes.settings.componentes_produtos) {
        setComponentesProdutos(updateRes.settings.componentes_produtos)
      }
      if (updateRes.settings.componentes_servicos) {
        setComponentesServicos(updateRes.settings.componentes_servicos)
      }

      toast({
        title: 'Alíquotas aplicadas aos componentes!',
        description: `Alíquotas atualizadas: Produtos ${prodEff.aliquotaEfetiva.toFixed(2)}% | Serviços ${servEff.aliquotaEfetiva.toFixed(2)}%. ${updateRes.recalculateResult.recalculados} itens atualizados na base.`,
      })
    } catch (err: any) {
      console.error('Erro ao aplicar alíquotas do Simples:', err)
      toast({
        title: 'Erro ao aplicar alíquotas',
        description: err?.message || 'Falha ao gravar alíquotas na estrutura.',
        variant: 'destructive',
      })
    } finally {
      setIsCalculatingSimples(false)
    }
  }

  const handleExecuteRecalculateBase = async () => {
    setConfirmRecalcOpen(false)
    setIsRecalculating(true)
    setRecalculatingModalOpen(true)
    try {
      // Salva antes para garantir que a base receba os percentuais mais recentes
      const currentSettings: PricingSettingsModel = {
        ...(settings || ({} as any)),
        componentes: componentesProdutos,
        componentes_produtos: componentesProdutos,
        componentes_servicos: componentesServicos,
        salario_ref_tecnico: salarioRefTecnico,
        salario_ref_auxiliar: salarioRefAuxiliar,
        salario_ref_engenheiro: salarioRefEngenheiro,
        encargos_medios_folha_percentual: encargosMediosPercentual,
        simples_faixas_produtos: faixasProdutos,
        simples_faixas_servicos: faixasServicos,
      }

      await handleSaveAll()

      const result = await recalculateAllProductsAndServices(currentSettings)
      setRecalcResult(result)

      toast({
        title: 'Recálculo em massa concluído!',
        description: `${result.recalculados} itens atualizados com a nova fórmula oficial.`,
      })
    } catch (err: any) {
      console.error('Erro ao recalcular base de itens:', err)
      toast({
        title: 'Erro no recálculo em massa',
        description: err?.message || 'Falha durante o processamento da base.',
        variant: 'destructive',
      })
    } finally {
      setIsRecalculating(false)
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
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-700" />
          Carregando estrutura oficial de precificação...
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* CABEÇALHO COM BOTÕES PRINCIPAIS: SALVAR E RECALCULAR GERAL */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-gradient-to-r from-blue-950 via-indigo-900 to-slate-900 text-white shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-bold">Estrutura de Precificação Oficial</h2>
            <Badge className="bg-amber-400 text-blue-950 font-bold text-[10px]">
              Fórmula Oficial PV = PC / [(100 - %)/100]
            </Badge>
          </div>
          <p className="text-xs text-blue-100 max-w-2xl leading-relaxed">
            Composições percentuais separadas para <strong>Produtos</strong> e{' '}
            <strong>Serviços</strong>, com incidência independente de custos de departamentos e
            impostos com alíquotas próprias. O <strong>Markup</strong> é exibido como um resultado
            da operação (PV / PC) e não como entrada.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* BOTÃO DE RECÁLCULO GERAL EM MASSA (PEDIDO 3 DO USUÁRIO) */}
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmRecalcOpen(true)}
            className="bg-amber-400 hover:bg-amber-500 text-blue-950 border-amber-300 font-bold text-xs h-9 gap-1.5 shadow-sm"
            title="Recalcula o preço de venda de todos os produtos e serviços cadastrados aplicando a fórmula oficial"
          >
            <RotateCcw className="h-4 w-4 text-blue-950" />
            Recalcular Toda a Base de Itens
          </Button>

          <Button
            type="button"
            onClick={handleSaveAll}
            disabled={saving}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 gap-1.5 shadow-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Gravando...' : 'Salvar Estrutura'}
          </Button>
        </div>
      </div>

      {/* TABS DE SEPARAÇÃO PRODUTOS VS SERVIÇOS (PEDIDOS 4 E 5) */}
      <Tabs
        value={activeChainTab}
        onValueChange={(v) => setActiveChainTab(v as any)}
        className="w-full"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-2 gap-2">
          <TabsList className="bg-slate-100 p-1 flex-wrap h-auto">
            <TabsTrigger
              value="produtos"
              className="text-xs font-bold gap-2 data-[state=active]:bg-white data-[state=active]:text-teal-900"
            >
              <Package className="h-3.5 w-3.5 text-teal-700" />
              Cadeia de Produtos
              <Badge className="bg-teal-100 text-teal-800 text-[10px] ml-1">
                {totalPercentualProdutos.toFixed(2)}%
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="servicos"
              className="text-xs font-bold gap-2 data-[state=active]:bg-white data-[state=active]:text-purple-900"
            >
              <Wrench className="h-3.5 w-3.5 text-purple-700" />
              Cadeia de Serviços
              <Badge className="bg-purple-100 text-purple-800 text-[10px] ml-1">
                {totalPercentualServicos.toFixed(2)}%
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="simples"
              className="text-xs font-bold gap-2 data-[state=active]:bg-white data-[state=active]:text-blue-900"
            >
              <Receipt className="h-3.5 w-3.5 text-blue-700" />
              Simples Nacional (RBT12)
            </TabsTrigger>
            <TabsTrigger
              value="mao_de_obra"
              className="text-xs font-bold gap-2 data-[state=active]:bg-white data-[state=active]:text-amber-900"
            >
              <Users className="h-3.5 w-3.5 text-amber-700" />
              Parâmetros de Equipe / Mão de Obra
            </TabsTrigger>
            <TabsTrigger
              value="locacao"
              className="text-xs font-bold gap-2 data-[state=active]:bg-white data-[state=active]:text-cyan-900"
            >
              <KeyRound className="h-3.5 w-3.5 text-cyan-700" />
              Locação
            </TabsTrigger>
          </TabsList>

          <div className="text-xs text-slate-500 hidden md:block">
            {activeChainTab === 'produtos' &&
              'Custos de técnicos não incidem na cadeia de produtos (apenas administrativo)'}
            {activeChainTab === 'servicos' &&
              'Salários dos técnicos e operacionais interferem no cálculo dos serviços'}
            {activeChainTab === 'simples' &&
              'Alíquota calculada automaticamente via RBT12 com cron mensal e tabelas editáveis'}
            {activeChainTab === 'mao_de_obra' &&
              'Salários de referência e encargos sobre folha (fixo em 220h mensais CLT)'}
            {activeChainTab === 'locacao' &&
              'Fórmula PL=(PV×índice)/(Prazo/2) com índice editável por prazo'}
          </div>
        </div>

        {/* SUB-ABA: SIMPLES NACIONAL (BLOCO 3) */}
        {activeChainTab === 'simples' && (
          <div className="mt-4 space-y-6">
            {/* CONTROLE DE RECÁLCULO AUTOMÁTICO (DESLIGADO POR PADRÃO) */}
            <Card className="border-slate-200 bg-white shadow-sm">
              <CardContent className="pt-4 pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <span className="text-sm font-bold text-slate-900">
                        Recalcular impostos automaticamente pela tabela do Simples
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          recalculoAutomaticoAtivo
                            ? 'bg-amber-50 text-amber-800 border-amber-300 text-[10px]'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]'
                        }
                      >
                        {recalculoAutomaticoAtivo ? 'Ligado' : 'Desligado (Padrão — Seguro)'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      Quando <strong>desligado</strong>, nem o cron mensal nem a abertura de tela
                      alteram os percentuais de impostos digitados por você. Seus valores manuais
                      permanecem intocados.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Label
                      htmlFor="toggle-recalc-auto"
                      className="text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      {recalculoAutomaticoAtivo ? 'Automático Ativo' : 'Manual Protegido'}
                    </Label>
                    <Switch
                      id="toggle-recalc-auto"
                      checked={recalculoAutomaticoAtivo}
                      onCheckedChange={(checked) => {
                        setRecalculoAutomaticoAtivo(checked)
                        toast({
                          title: checked
                            ? 'Recálculo automático ativado'
                            : 'Recálculo automático desativado (Valores manuais protegidos)',
                          description: checked
                            ? 'Lembre-se de clicar em "Salvar Estrutura" para confirmar no servidor.'
                            : 'Seus componentes de imposto não serão alterados por crons ou aberturas de tela.',
                        })
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* QUADRO ALÍQUOTA EFETIVA VIGENTE (INFORMATIVO DE REFERÊNCIA) */}
            <Card className="border-blue-200 bg-gradient-to-br from-blue-50/60 to-white shadow-sm">
              <CardHeader className="pb-3 border-b border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-bold text-blue-950 flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-blue-700" />
                    Alíquota do Simples Nacional (Referência e Cálculo Informativo)
                  </CardTitle>
                  <CardDescription className="text-xs text-blue-800/80 mt-0.5">
                    Valores sugeridos pela tabela oficial baseados no faturamento apurado:
                    <code className="font-mono ml-1 px-1 py-0.5 bg-blue-100/60 rounded text-[11px]">
                      ((RBT12 × Alíquota Nominal) − Parcela a Deduzir) ÷ RBT12
                    </code>
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCalcularSimplesInformativo}
                    disabled={isCalculatingSimples}
                    className="h-8 text-xs border-blue-300 text-blue-900 hover:bg-blue-100 font-semibold gap-1.5"
                    title="Apenas simula o cálculo e exibe na tela, sem alterar os componentes salvos"
                  >
                    <RotateCcw
                      className={`h-3.5 w-3.5 ${isCalculatingSimples ? 'animate-spin' : ''}`}
                    />
                    {isCalculatingSimples ? 'Calculando...' : 'Consultar Alíquota Sugerida'}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAplicarAliquotasCalculadas}
                    disabled={isCalculatingSimples}
                    className="h-8 text-xs bg-blue-800 hover:bg-blue-900 text-white font-semibold gap-1.5"
                    title="Grava a alíquota calculada diretamente nos componentes de produtos e serviços"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Aplicar Alíquota Calculada
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="pt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="p-3 bg-white rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                      Receita Bruta 12 Meses (RBT12)
                    </span>
                    <strong className="text-base font-bold text-slate-900 font-mono">
                      {formatCurrency(rbt12Calculado)}
                    </strong>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {rbt12MesesDetalhe.reduce((acc, m) => acc + m.qtdNotas, 0)} notas faturadas no
                      período
                    </div>
                  </div>

                  <div className="p-3 bg-teal-50/70 rounded-lg border border-teal-200">
                    <span className="text-[10px] text-teal-800 uppercase font-semibold block">
                      Faixa Aplicada Produtos
                    </span>
                    <strong className="text-xs font-bold text-teal-950 block">
                      {settings?.simples_faixa_aplicada_produtos || '1ª Faixa (até R$ 180.000)'}
                    </strong>
                    <span className="text-[10px] text-teal-700">Anexo I - Comércio</span>
                  </div>

                  <div className="p-3 bg-teal-100/60 rounded-lg border border-teal-300">
                    <span className="text-[10px] text-teal-900 uppercase font-semibold block">
                      Alíquota Efetiva Produtos
                    </span>
                    <strong className="text-xl font-black text-teal-950 font-mono">
                      {(settings?.simples_aliquota_produtos || 4.0).toFixed(2)}%
                    </strong>
                    <div className="text-[10px] text-teal-700">Atualiza imposto de produtos</div>
                  </div>

                  <div className="p-3 bg-purple-50/70 rounded-lg border border-purple-200">
                    <span className="text-[10px] text-purple-800 uppercase font-semibold block">
                      Faixa Aplicada Serviços
                    </span>
                    <strong className="text-xs font-bold text-purple-950 block">
                      {settings?.simples_faixa_aplicada_servicos || '1ª Faixa (até R$ 180.000)'}
                    </strong>
                    <span className="text-[10px] text-purple-700">Anexo III - Serviços</span>
                  </div>

                  <div className="p-3 bg-purple-100/60 rounded-lg border border-purple-300">
                    <span className="text-[10px] text-purple-900 uppercase font-semibold block">
                      Alíquota Efetiva Serviços
                    </span>
                    <strong className="text-xl font-black text-purple-950 font-mono">
                      {(settings?.simples_aliquota_servicos || 6.0).toFixed(2)}%
                    </strong>
                    <div className="text-[10px] text-purple-700">Atualiza imposto de serviços</div>
                  </div>
                </div>

                <div className="mt-3 p-2.5 bg-slate-50 rounded border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Competência Vigente:</strong>{' '}
                    {settings?.simples_mes_vigente || new Date().toISOString().slice(0, 7)}
                    {settings?.simples_ultimo_calculo && (
                      <span className="text-slate-400 ml-2">
                        (Último recálculo:{' '}
                        {new Date(settings.simples_ultimo_calculo).toLocaleString('pt-BR')})
                      </span>
                    )}
                  </span>
                  <span className="text-slate-500 italic">
                    {recalculoAutomaticoAtivo
                      ? 'Cron mensal ativo todo dia 01 às 04:00 (gravará alíquotas porque recálculo automático está LIGADO)'
                      : 'Cron mensal e abertura de tela NÃO alteram componentes (recálculo automático está DESLIGADO)'}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* TABELAS DE FAIXAS EDITÁVEIS: PRODUTOS E SERVIÇOS */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* TABELA PRODUTOS (ANEXO I) */}
              <Card className="border-teal-200 shadow-sm bg-white">
                <CardHeader className="pb-3 border-b border-teal-100 bg-teal-50/40">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-bold text-teal-950 flex items-center gap-2">
                        <Package className="h-4 w-4 text-teal-700" />
                        Faixas do Simples — Produtos (Anexo I)
                      </CardTitle>
                      <CardDescription className="text-xs text-teal-800/80 mt-0.5">
                        Tabela oficial com limites, alíquotas nominais e deduções editáveis.
                      </CardDescription>
                    </div>
                    <Badge className="bg-teal-100 text-teal-800 text-[10px]">Anexo I</Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-3 p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
                        <tr>
                          <th className="px-3 py-2">Faixa</th>
                          <th className="px-3 py-2">Limite Superior (R$)</th>
                          <th className="px-3 py-2 text-right">Alíquota (%)</th>
                          <th className="px-3 py-2 text-right">Dedução (R$)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {faixasProdutos.map((f, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 font-mono">
                            <td className="px-3 py-2 font-sans font-bold text-slate-800">
                              {f.faixa}ª Faixa
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                step="1000"
                                value={f.limite_superior}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasProdutos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, limite_superior: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-28 bg-white"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={f.aliquota}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasProdutos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, aliquota: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-20 bg-white text-right ml-auto"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Input
                                type="number"
                                step="10"
                                value={f.deducao}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasProdutos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, deducao: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-24 bg-white text-right ml-auto"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* TABELA SERVIÇOS (ANEXO III) */}
              <Card className="border-purple-200 shadow-sm bg-white">
                <CardHeader className="pb-3 border-b border-purple-100 bg-purple-50/40">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-bold text-purple-950 flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-purple-700" />
                        Faixas do Simples — Serviços (Anexo III)
                      </CardTitle>
                      <CardDescription className="text-xs text-purple-800/80 mt-0.5">
                        Tabela oficial com limites, alíquotas nominais e deduções editáveis.
                      </CardDescription>
                    </div>
                    <Badge className="bg-purple-100 text-purple-800 text-[10px]">Anexo III</Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-3 p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
                        <tr>
                          <th className="px-3 py-2">Faixa</th>
                          <th className="px-3 py-2">Limite Superior (R$)</th>
                          <th className="px-3 py-2 text-right">Alíquota (%)</th>
                          <th className="px-3 py-2 text-right">Dedução (R$)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {faixasServicos.map((f, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 font-mono">
                            <td className="px-3 py-2 font-sans font-bold text-slate-800">
                              {f.faixa}ª Faixa
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                step="1000"
                                value={f.limite_superior}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasServicos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, limite_superior: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-28 bg-white"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={f.aliquota}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasServicos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, aliquota: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-20 bg-white text-right ml-auto"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Input
                                type="number"
                                step="10"
                                value={f.deducao}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setFaixasServicos((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, deducao: val } : item,
                                    ),
                                  )
                                }}
                                className="h-7 text-xs font-mono w-24 bg-white text-right ml-auto"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* SUB-ABA: PARÂMETROS DE MÃO DE OBRA (BLOCO 1) */}
        {activeChainTab === 'locacao' && (
          <div className="mt-4 space-y-6">
            <LocacaoPricingCard />
          </div>
        )}

        {activeChainTab === 'mao_de_obra' && (
          <div className="mt-4 space-y-6">
            <Card className="border-amber-200 bg-white shadow-sm">
              <CardHeader className="pb-3 border-b border-amber-100 bg-amber-50/40">
                <CardTitle className="text-sm font-bold text-amber-950 flex items-center gap-2">
                  <Users className="h-4 w-4 text-amber-700" />
                  Salários de Referência e Encargos da Mão de Obra
                </CardTitle>
                <CardDescription className="text-xs text-amber-800/80 mt-0.5">
                  Estes valores são utilizados pelo cadastro de <strong>SERVIÇOS</strong> para
                  derivar o custo/hora da equipe quando não for possível obtê-los diretamente dos
                  funcionários ativos.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Salário ref. engenheiro / coord. (R$/mês)
                    </Label>
                    <Input
                      type="number"
                      step="50"
                      value={salarioRefEngenheiro}
                      onChange={(e) => setSalarioRefEngenheiro(parseFloat(e.target.value) || 0)}
                      className="h-9 text-xs font-mono"
                    />
                    <span className="text-[10px] text-slate-500 block">
                      {laborReferences?.origemEngenheiro === 'funcionarios'
                        ? `Ativo na folha: média coordenadores = R$ ${laborReferences.salarioEngenheiro.toFixed(2)}`
                        : laborReferences?.origemEngenheiro === 'cargos_rh'
                          ? `Tabela de cargos: R$ ${laborReferences.salarioEngenheiro.toFixed(2)}`
                          : 'Fallback padrão'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Salário ref. técnico sênior (R$/mês)
                    </Label>
                    <Input
                      type="number"
                      step="50"
                      value={salarioRefTecnico}
                      onChange={(e) => setSalarioRefTecnico(parseFloat(e.target.value) || 0)}
                      className="h-9 text-xs font-mono"
                    />
                    <span className="text-[10px] text-slate-500 block">
                      {laborReferences?.origemTecnico === 'funcionarios'
                        ? `Ativo na folha: menor técnico = R$ ${laborReferences.salarioTecnico.toFixed(2)}`
                        : 'Placeholder usado como fallback'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Salário ref. auxiliar (R$/mês)
                    </Label>
                    <Input
                      type="number"
                      step="50"
                      value={salarioRefAuxiliar}
                      onChange={(e) => setSalarioRefAuxiliar(parseFloat(e.target.value) || 0)}
                      className="h-9 text-xs font-mono"
                    />
                    <span className="text-[10px] text-slate-500 block">
                      {laborReferences?.origemAuxiliar === 'funcionarios'
                        ? `Ativo na folha: maior auxiliar = R$ ${laborReferences.salarioAuxiliar.toFixed(2)}`
                        : 'Placeholder usado como fallback'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Encargos médios sobre folha (%)
                    </Label>
                    <Input
                      type="number"
                      step="1"
                      value={encargosMediosPercentual}
                      onChange={(e) => setEncargosMediosPercentual(parseFloat(e.target.value) || 0)}
                      className="h-9 text-xs font-mono"
                    />
                    <span className="text-[10px] text-slate-500 block">
                      Padrão 70% (encargos trabalhistas CLT típicos)
                    </span>
                  </div>
                </div>

                {/* Resumo do custo/hora calculado com base nas 220h mensais */}
                {laborReferences && (
                  <div className="p-3 bg-amber-50/60 rounded-lg border border-amber-200 text-xs space-y-2">
                    <div className="font-bold text-amber-950 text-[11px]">
                      Custo-Hora Derivado (Regra CLT: 220 horas mensais):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-slate-700">
                      <div className="p-2 bg-white rounded border border-amber-200/60">
                        <div className="text-[10px] text-slate-500">
                          Custo/Hora Engenheiro (Coord. Técnico)
                        </div>
                        <div className="text-sm font-bold text-amber-950 font-mono">
                          R$ {laborReferences.custoHoraEngenheiro.toFixed(2)}/h
                        </div>
                        <div className="text-[9px] text-slate-400">
                          (R$ {laborReferences.salarioEngenheiro.toFixed(2)} × (1 +{' '}
                          {laborReferences.encargosPercentual}%)) ÷ 220h
                        </div>
                      </div>

                      <div className="p-2 bg-white rounded border border-amber-200/60">
                        <div className="text-[10px] text-slate-500">Custo/Hora Técnico Sênior</div>
                        <div className="text-sm font-bold text-amber-950 font-mono">
                          R$ {laborReferences.custoHoraTecnico.toFixed(2)}/h
                        </div>
                        <div className="text-[9px] text-slate-400">
                          (R$ {laborReferences.salarioTecnico.toFixed(2)} × (1 +{' '}
                          {laborReferences.encargosPercentual}%)) ÷ 220h
                        </div>
                      </div>

                      <div className="p-2 bg-white rounded border border-amber-200/60">
                        <div className="text-[10px] text-slate-500">Custo/Hora Auxiliar</div>
                        <div className="text-sm font-bold text-amber-950 font-mono">
                          R$ {laborReferences.custoHoraAuxiliar.toFixed(2)}/h
                        </div>
                        <div className="text-[9px] text-slate-400">
                          (R$ {laborReferences.salarioAuxiliar.toFixed(2)} × (1 +{' '}
                          {laborReferences.encargosPercentual}%)) ÷ 220h
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* CORPO PRINCIPAL EM DUAS COLUNAS */}
        {(activeChainTab === 'produtos' || activeChainTab === 'servicos') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
            {/* BLOCO 1A: CADEIA PERCENTUAL DA ABA ATIVA (7 COLUNAS) */}
            <div className="lg:col-span-7 space-y-6">
              <Card className="border-slate-200 shadow-sm bg-white">
                <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Sliders
                        className={`h-4 w-4 ${activeChainTab === 'produtos' ? 'text-teal-700' : 'text-purple-700'}`}
                      />
                      Cadeia Percentual —{' '}
                      {activeChainTab === 'produtos'
                        ? 'Produtos (Equipamentos e Materiais)'
                        : 'Serviços Prestados'}
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Componentes independentes com alíquotas próprias e controle de incidência de
                      departamentos.
                    </CardDescription>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddComponent}
                    className="h-8 text-xs gap-1 border-slate-300 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Componente
                  </Button>
                </CardHeader>

                <CardContent className="pt-4 space-y-3">
                  <div className="space-y-2.5">
                    {currentChainComponents.map((comp, idx) => (
                      <div
                        key={comp.id}
                        className={`p-3 rounded-lg border transition-all ${
                          comp.habilitado
                            ? 'border-slate-200 bg-slate-50/70'
                            : 'border-slate-200 bg-slate-100/50 opacity-60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <div className="w-5 text-center text-xs font-mono font-bold text-slate-400 shrink-0">
                              #{idx + 1}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Input
                                  value={comp.nome}
                                  onChange={(e) =>
                                    handleUpdateComponent(comp.id, { nome: e.target.value })
                                  }
                                  placeholder="Nome do componente (ex: Impostos)"
                                  className="h-8 text-xs font-semibold bg-white flex-1 min-w-[160px]"
                                />
                                {(comp.tipo === 'imposto' ||
                                  comp.nome.toLowerCase().includes('imposto') ||
                                  comp.id.includes('imposto')) && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] bg-slate-50 text-slate-600 border-slate-300 font-normal shrink-0"
                                    title="Percentual definido manualmente por você. O recálculo automático pelo Simples está desligado por padrão e não alterará este valor."
                                  >
                                    {recalculoAutomaticoAtivo
                                      ? 'Alíquota Simples (Recálculo ligado)'
                                      : 'Valor manual — recálculo automático desligado'}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {/* TOGGLE INCIDÊNCIA DE DEPARTAMENTOS (PEDIDO 5) */}
                            <div
                              className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                                comp.incide_departamentos
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-900 font-semibold'
                                  : 'bg-slate-50 border-slate-200 text-slate-500'
                              }`}
                              title="Indica se os custos dos departamentos operacionais/administrativos devem incidir neste componente"
                            >
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="hidden sm:inline">Custo Departamentos:</span>
                              <Switch
                                checked={!!comp.incide_departamentos}
                                onCheckedChange={(checked) =>
                                  handleUpdateComponent(comp.id, { incide_departamentos: checked })
                                }
                              />
                            </div>

                            {/* CAMPO PERCENTUAL */}
                            <div className="w-24 relative">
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
                              title="Remover este componente"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* ALERTA DE SOMA >= 100% (PROTEÇÃO FÓRMULA) */}
                  {totalPercentualAtivo >= 100 && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      <div>
                        <strong>Atenção:</strong> A soma dos percentuais ativos (
                        {totalPercentualAtivo.toFixed(2)}%) é maior ou igual a 100%. A fórmula exige
                        que a soma seja menor que 100% para não gerar divisão por zero ou negativo.
                      </div>
                    </div>
                  )}

                  {/* BARRA DE TOTALIZADOR DA CADEIA */}
                  <div
                    className={`p-4 rounded-xl border mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      activeChainTab === 'produtos'
                        ? 'border-teal-200 bg-teal-50/60'
                        : 'border-purple-200 bg-purple-50/60'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <TrendingUp
                          className={`h-4 w-4 ${activeChainTab === 'produtos' ? 'text-teal-700' : 'text-purple-700'}`}
                        />
                        Soma dos Percentuais (
                        {activeChainTab === 'produtos' ? 'Produtos' : 'Serviços'}
                        ):
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Fórmula Oficial:{' '}
                        <code className="font-mono bg-white px-1.5 py-0.5 rounded border">
                          PV = PC / [({(100 - totalPercentualAtivo).toFixed(2)}) / 100] = PC /{' '}
                          {simResultado.fatorDivisor.toFixed(4)}
                        </code>
                      </p>
                    </div>

                    <div className="text-right">
                      <span
                        className={`text-2xl font-black font-mono ${
                          activeChainTab === 'produtos' ? 'text-teal-900' : 'text-purple-900'
                        }`}
                      >
                        {totalPercentualAtivo.toFixed(2)}%
                      </span>
                      <div className="text-[10px] text-slate-600 font-semibold">
                        Markup Resultante: {simResultado.markupResultante.toFixed(4)}x
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* SIMULADOR RÁPIDO DO CÁLCULO OFICIAL + CONTA RÁPIDA DE MARKUP (PEDIDOS 1 E 2) */}
              <Card className="border-slate-200 shadow-sm bg-gradient-to-br from-slate-50 to-white">
                <CardHeader className="pb-2 border-b border-slate-100">
                  <CardTitle className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    Simulador de Custo vs Preço (Fórmula Oficial & Conta Rápida)
                  </CardTitle>
                  <CardDescription className="text-[11px] text-slate-500">
                    Exemplo fiel do usuário: PC R$ 100 e % 54,5% → 100 - 54,5 = 45,5 → 45,5/100 =
                    0,455 → PV = 100 / 0,455 = R$ 219,78 → Markup = 2,1978.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3 space-y-4">
                  {/* 1. Cálculo Oficial */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-600">
                        Preço de Custo (PC)
                      </Label>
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
                        Soma (%) & Divisor
                      </div>
                      <div className="text-xs font-bold text-slate-700 font-mono">
                        {totalPercentualAtivo.toFixed(2)}% (÷{simResultado.fatorDivisor.toFixed(3)})
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-0.5">
                      <div className="text-[10px] uppercase font-bold text-emerald-700">
                        Preço de Venda (PV)
                      </div>
                      <div className="text-sm font-black text-emerald-900 font-mono">
                        {formatCurrency(simResultado.precoSugerido)}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 space-y-0.5">
                      <div className="text-[10px] uppercase font-bold text-blue-700">
                        Markup Resultante
                      </div>
                      <div className="text-sm font-black text-blue-900 font-mono">
                        {simResultado.markupResultante.toFixed(4)}x
                      </div>
                    </div>
                  </div>

                  {/* 2. Conta Rápida de Estimativa por Markup (Pedido 2 do Usuário) */}
                  <div className="p-3 bg-slate-100/70 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <Info className="h-3.5 w-3.5 text-blue-600" />
                        Conta Rápida de Consulta (Estimativa Inversa por Markup):
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">PV = PC × Markup</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div className="space-y-1">
                        <Label className="text-[10px] font-semibold text-slate-600">
                          Informar Markup Conhecido:
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={simMarkupEstimativa}
                          onChange={(e) => setSimMarkupEstimativa(parseFloat(e.target.value) || 0)}
                          placeholder="Ex: 2.1978"
                          className="h-7 text-xs font-mono bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2 p-2 bg-white rounded border border-slate-200 text-xs flex items-center justify-between">
                        <span className="text-slate-600">
                          Preço Estimado para Custo R$ {simCusto.toFixed(2)}:
                        </span>
                        <strong className="text-blue-900 font-mono font-bold text-sm">
                          {formatCurrency(estimativaResultado.precoEstimado)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* BLOCO 1B: TAXA ADMINISTRATIVA SUGERIDA POR CADEIA (5 COLUNAS) */}
            <div className="lg:col-span-5 space-y-6">
              <Card className="border-amber-200 shadow-sm bg-white">
                <CardHeader className="pb-3 border-b border-amber-100 bg-amber-50/50">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-bold text-amber-950 flex items-center gap-2">
                        <DollarSign className="h-4 w-4 text-amber-600" />
                        Taxa Administrativa Sugerida (
                        {activeChainTab === 'produtos' ? 'Produtos' : 'Serviços'})
                      </CardTitle>
                      <CardDescription className="text-xs text-amber-800/80 mt-0.5">
                        {activeChainTab === 'produtos'
                          ? 'Produtos: considera apenas a folha de pessoal administrativo (técnicos não entram).'
                          : 'Serviços: considera salários técnicos e administrativos na taxa.'}
                      </CardDescription>
                    </div>
                    <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]">
                      Quadro Analítico
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="pt-4 space-y-4">
                  <div className="space-y-3">
                    {activeChainTab === 'produtos' ? (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Folha Administrativa Anual (R$) — Sem Técnicos
                        </Label>
                        <Input
                          type="number"
                          step="1000"
                          value={custoPessoalProdutos}
                          onChange={(e) => setCustoPessoalProdutos(parseFloat(e.target.value) || 0)}
                          className="h-8 text-xs font-mono"
                        />
                        <span className="text-[10px] text-slate-400 block">
                          Salários dos técnicos não entram na cadeia de produtos.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Folha Total Anual (R$) — Técnicos + Administrativo
                        </Label>
                        <Input
                          type="number"
                          step="1000"
                          value={custoPessoalServicos}
                          onChange={(e) => setCustoPessoalServicos(parseFloat(e.target.value) || 0)}
                          className="h-8 text-xs font-mono"
                        />
                        <span className="text-[10px] text-slate-400 block">
                          Técnicos e operacionais interferem no custo dos serviços prestados.
                        </span>
                      </div>
                    )}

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
                      <span>Soma dos Custos Considerados:</span>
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
                    Aplicar à Cadeia de {activeChainTab === 'produtos'
                      ? 'Produtos'
                      : 'Serviços'} (
                    {adminCalculo.taxaSugerida.toFixed(2)}%)
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </Tabs>

      {/* BLOCO 2: TABELAS ESPECIAIS & CLASSIFICAÇÃO DE CLIENTES */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TableIcon className="h-4 w-4 text-teal-700" />
              Tabelas Especiais por Classificação do Cliente
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Tabelas com percentuais separados para <strong>Serviços</strong> e{' '}
              <strong>Produtos</strong> vinculadas à classificação dos clientes (Oficial, Comissão
              Básica, Comissão Especial, Comissão Executivo).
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

      {/* DIÁLOGO DE CONFIRMAÇÃO DO RECÁLCULO EM MASSA */}
      <Dialog open={confirmRecalcOpen} onOpenChange={setConfirmRecalcOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-slate-900">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              Recalcular Preços de Toda a Base?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 space-y-2 pt-2 leading-relaxed">
              <p>
                Esta operação aplicará a nova fórmula oficial{' '}
                <strong>PV = PC / [(100 - %)/100]</strong> a todos os produtos físicos e serviços
                cadastrados no catálogo que possuam custo informado (PC &gt; 0).
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-700 text-[11px]">
                <li>
                  <strong>Produtos:</strong> receberão o percentual oficial de produtos (
                  {totalPercentualProdutos.toFixed(2)}%).
                </li>
                <li>
                  <strong>Serviços:</strong> receberão o percentual oficial de serviços (
                  {totalPercentualServicos.toFixed(2)}%).
                </li>
                <li>
                  O <strong>Markup</strong> resultante (PV / PC) será atualizado automaticamente
                  como informação de saída.
                </li>
              </ul>
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmRecalcOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleExecuteRecalculateBase}
              className="bg-amber-500 hover:bg-amber-600 text-blue-950 font-bold text-xs"
            >
              Confirmar Recálculo Geral
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL COM O RESULTADO DO RECÁLCULO EM MASSA */}
      <Dialog open={recalculatingModalOpen} onOpenChange={setRecalculatingModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <ListOrdered className="h-5 w-5 text-blue-700" />
              Resultado do Recálculo Geral de Preços
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Resumo do processamento de produtos e serviços aplicando as fórmulas oficiais.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            {isRecalculating ? (
              <div className="py-12 text-center space-y-3">
                <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-700" />
                <p className="text-xs text-slate-600 font-semibold">
                  Processando catálogo de produtos e serviços...
                </p>
              </div>
            ) : recalcResult ? (
              <div className="space-y-4">
                {/* CARDS RESUMO */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Total</div>
                    <div className="text-base font-bold text-slate-900">
                      {recalcResult.totalItens}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 uppercase font-semibold">
                      Recalculados
                    </div>
                    <div className="text-base font-black text-emerald-900">
                      {recalcResult.recalculados}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                    <div className="text-[10px] text-blue-700 uppercase font-semibold">
                      Inalterados
                    </div>
                    <div className="text-base font-bold text-blue-900">
                      {recalcResult.inalterados}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                    <div className="text-[10px] text-rose-700 uppercase font-semibold">Erros</div>
                    <div className="text-base font-bold text-rose-900">{recalcResult.erros}</div>
                  </div>
                </div>

                {/* TABELA DE ITENS QUE MUDARAM */}
                {recalcResult.itensAlterados.length > 0 ? (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="p-2.5 bg-slate-100 border-b border-slate-200 font-bold text-xs text-slate-800">
                      Itens com Preço Atualizado ({recalcResult.itensAlterados.length})
                    </div>
                    <div className="max-h-64 overflow-y-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b font-semibold">
                          <tr>
                            <th className="px-3 py-2">Item</th>
                            <th className="px-3 py-2">Tipo</th>
                            <th className="px-3 py-2 text-right">Custo (PC)</th>
                            <th className="px-3 py-2 text-right">Preço Anterior</th>
                            <th className="px-3 py-2 text-right">Novo Preço (PV)</th>
                            <th className="px-3 py-2 text-right">Novo Markup</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono">
                          {recalcResult.itensAlterados.map((it) => (
                            <tr key={it.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-sans font-medium text-slate-900">
                                <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                  {it.codigo}
                                </span>
                                {it.nome}
                              </td>
                              <td className="px-3 py-2 font-sans">
                                <Badge
                                  className={
                                    it.tipo === 'Serviço'
                                      ? 'bg-purple-100 text-purple-800 border-purple-200 text-[10px]'
                                      : 'bg-teal-100 text-teal-800 border-teal-200 text-[10px]'
                                  }
                                >
                                  {it.tipo}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                {formatCurrency(it.custo)}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-400 line-through">
                                {formatCurrency(it.precoAnterior)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-700">
                                {formatCurrency(it.precoNovo)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-blue-900">
                                {it.markupNovo.toFixed(4)}x
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
                    Nenhum item precisou ser alterado. Todos os preços da base já estavam
                    sincronizados com as fórmulas oficiais.
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              type="button"
              size="sm"
              onClick={() => setRecalculatingModalOpen(false)}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs shadow-xs focus:ring-2 focus:ring-blue-600"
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
