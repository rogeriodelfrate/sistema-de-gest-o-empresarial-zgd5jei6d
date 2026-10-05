import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProductGroupModel,
  ProductSubgroupModel,
  SupplierModel,
  PriceTableModel,
  getNextSequence,
} from '@/types/erp'
import { formatPercent, formatNCM } from '@/lib/formatters'
import { COMMON_NCMS, COMMON_CFOPS } from '@/lib/fiscalData'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2, Info, Calculator, Image as ImageIcon } from 'lucide-react'

const UNIDADES = ['UN', 'Pç', 'CX', 'M', 'BR', 'KG', 'M²', 'H', 'DIA', 'MÊS', 'SERVIÇO']

export default function ProductForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [priceTables, setPriceTables] = useState<PriceTableModel[]>([])
  const [loading, setLoading] = useState(false)

  // Modo de formação de preço: 'manual', 'markup', 'margem'
  const [pricingMode, setPricingMode] = useState<'markup' | 'margem' | 'manual'>('markup')
  const [targetMargin, setTargetMargin] = useState<number>(40) // 40%

  const [formData, setFormData] = useState({
    codigo: '',
    nome: '',
    tipo: 'Produto' as 'Produto' | 'Serviço',
    grupo: '',
    subgrupo: '',
    grupos_secundarios: [] as string[],
    descricao: '',
    unidade_medida: 'UN',
    unidade_comercial: 'Pç',
    preco_venda: 0,
    custo_unitario: 0,
    markup: 1.5,
    desconto_maximo: 10,
    fabricante: '',
    fornecedor_padrao: '',
    ultimo_preco_pago: 0,
    foto_url: '',
    estoque_minimo: 0,
    status: 'Ativo' as 'Ativo' | 'Inativo',
    ncm: '',
    cfop: '5.102',
    codigo_emissao: '',
    aliquota_icms: 0,
    aliquota_ipi: 0,
  })

  // Carregar grupos, subgrupos, fornecedores e dados se for edição
  useEffect(() => {
    const init = async () => {
      try {
        const [groupsRes, subRes, suppRes, ptRes] = await Promise.all([
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
          pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({ sort: 'nome' }),
          pb.collection('suppliers').getFullList<SupplierModel>({ sort: 'nome_razao' }),
          pb.collection('price_tables').getFullList<PriceTableModel>({ sort: 'nome' }),
        ])
        setGroups(groupsRes)
        setSubgroups(subRes)
        setSuppliers(suppRes)
        setPriceTables(ptRes)

        if (id) {
          const rec = await pb.collection('products').getOne(id)
          setFormData({
            codigo: rec.codigo || '',
            nome: rec.nome || '',
            tipo: rec.tipo || 'Produto',
            grupo: rec.grupo || '',
            subgrupo: rec.subgrupo || '',
            grupos_secundarios: rec.grupos_secundarios || [],
            descricao: rec.descricao || '',
            unidade_medida: rec.unidade_medida || 'UN',
            unidade_comercial: rec.unidade_comercial || 'Pç',
            preco_venda: rec.preco_venda || 0,
            custo_unitario: rec.custo_unitario || 0,
            markup: rec.markup || 1.5,
            desconto_maximo: rec.desconto_maximo || 10,
            fabricante: rec.fabricante || '',
            fornecedor_padrao: rec.fornecedor_padrao || '',
            ultimo_preco_pago: rec.ultimo_preco_pago || 0,
            foto_url: rec.foto_url || '',
            estoque_minimo: rec.estoque_minimo || 0,
            status: rec.status || 'Ativo',
            ncm: rec.ncm || '',
            cfop: rec.cfop || '5.102',
            codigo_emissao: rec.codigo_emissao || '',
            aliquota_icms: rec.aliquota_icms || 0,
            aliquota_ipi: rec.aliquota_ipi || 0,
          })
        } else {
          // Gerar código sequencial automático
          const code = await getNextSequence('products', 'PRO')
          setFormData((prev) => ({ ...prev, codigo: code }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  // Recalcular preço via Markup: Preço = Custo * Markup
  const handleApplyMarkup = (mk: number, cost: number) => {
    if (cost > 0 && mk > 0) {
      const calc = Number((cost * mk).toFixed(2))
      setFormData((prev) => ({ ...prev, markup: mk, preco_venda: calc }))
    } else {
      setFormData((prev) => ({ ...prev, markup: mk }))
    }
  }

  // Recalcular preço via Margem: Preço = Custo / (1 - Margem)
  const handleApplyMargin = (marginPct: number, cost: number) => {
    setTargetMargin(marginPct)
    if (cost > 0 && marginPct < 100) {
      const calc = Number((cost / (1 - marginPct / 100)).toFixed(2))
      const mk = Number((calc / cost).toFixed(2))
      setFormData((prev) => ({ ...prev, markup: mk, preco_venda: calc }))
    }
  }

  // Atualizar código padrão ao mudar de tipo
  const handleTypeChange = async (tipo: 'Produto' | 'Serviço') => {
    let nextCode = formData.codigo
    if (!isEditing) {
      nextCode = await getNextSequence('products', tipo === 'Produto' ? 'PRO' : 'SVC')
    }
    setFormData((prev) => ({
      ...prev,
      tipo,
      codigo: nextCode,
      unidade_medida: tipo === 'Serviço' ? 'H' : 'UN',
      cfop: tipo === 'Serviço' ? '5.933' : '5.102',
    }))
  }

  // Margem de lucro computada: (Venda - Custo) / Venda
  const margemPercent =
    formData.preco_venda > 0
      ? ((formData.preco_venda - formData.custo_unitario) / formData.preco_venda) * 100
      : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome.trim() || !formData.codigo.trim() || formData.preco_venda <= 0) {
      toast({
        title: 'Atenção',
        description: 'Código, Nome e Preço de Venda são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        grupo: formData.grupo || null,
      }

      if (isEditing && id) {
        await pb.collection('products').update(id, payload)
        toast({ title: 'Item atualizado com sucesso!' })
      } else {
        await pb.collection('products').create(payload)
        toast({ title: 'Item cadastrado com sucesso!' })
      }
      navigate('/produtos-servicos')
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao gravar item.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <Link to="/produtos-servicos">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? 'Editar Item' : 'Novo Produto ou Serviço'}
          </h2>
          <p className="text-xs text-slate-500">
            Configure dados gerais, formação de preço, estoque e campos fiscais.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Seção 1: Identificação */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              1. Identificação Geral
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex items-center gap-6">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Item:</Label>
              <RadioGroup
                value={formData.tipo}
                onValueChange={(val: 'Produto' | 'Serviço') => handleTypeChange(val)}
                className="flex items-center gap-6"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="Produto" id="prod" />
                  <Label htmlFor="prod" className="text-xs font-normal cursor-pointer">
                    Produto Físico
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="Serviço" id="serv" />
                  <Label htmlFor="serv" className="text-xs font-normal cursor-pointer">
                    Serviço Prestado
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Código do Item *</Label>
                <Input
                  value={formData.codigo}
                  onChange={(e) => setFormData({ ...formData, codigo: e.target.value })}
                  placeholder="Ex: PRO-0001"
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome / Descrição Principal *
                </Label>
                <Input
                  value={formData.nome}
                  onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                  placeholder="Ex: Quadro de Distribuição Trifásico 380V"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Grupo Principal</Label>
                <Select
                  value={formData.grupo || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, grupo: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione um grupo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum Grupo</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Item 13: Subgrupo de Produto */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Subgrupo (Item 13)</Label>
                <Select
                  value={formData.subgrupo || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, subgrupo: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione um subgrupo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem Subgrupo</SelectItem>
                    {subgroups.map((sg) => (
                      <SelectItem key={sg.id} value={sg.nome}>
                        {sg.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Unidade de Medida</Label>
                <Select
                  value={formData.unidade_medida}
                  onValueChange={(val) => setFormData({ ...formData, unidade_medida: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIDADES.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: 'Ativo' | 'Inativo') =>
                    setFormData({ ...formData, status: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Descrição Técnica Detalhada
                </Label>
                <Textarea
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  placeholder="Especificações, material, marca, normas técnicas aplicáveis..."
                  className="text-xs min-h-[70px]"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Seção 2: Preços e Composição Margem / Markup (Item 6 & 23) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-900" />
              <CardTitle className="text-sm font-semibold text-slate-900">
                2. Formação e Composição de Preço (Custo &gt; Markup &gt; Preço de Venda)
              </CardTitle>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded text-[11px]">
              <button
                type="button"
                onClick={() => setPricingMode('markup')}
                className={`px-2 py-0.5 rounded font-medium ${pricingMode === 'markup' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-500'}`}
              >
                Por Markup
              </button>
              <button
                type="button"
                onClick={() => setPricingMode('margem')}
                className={`px-2 py-0.5 rounded font-medium ${pricingMode === 'margem' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-500'}`}
              >
                Por Margem (%)
              </button>
              <button
                type="button"
                onClick={() => setPricingMode('manual')}
                className={`px-2 py-0.5 rounded font-medium ${pricingMode === 'manual' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-500'}`}
              >
                Preço Livre
              </button>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Custo Base / Unitário (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.custo_unitario || ''}
                  onChange={(e) => {
                    const c = parseFloat(e.target.value) || 0
                    setFormData((prev) => ({ ...prev, custo_unitario: c }))
                    if (pricingMode === 'markup') handleApplyMarkup(formData.markup, c)
                    if (pricingMode === 'margem') handleApplyMargin(targetMargin, c)
                  }}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>

              {pricingMode === 'markup' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-blue-900">
                    Multiplicador Markup (Ex: 1.5 = +50%)
                  </Label>
                  <Input
                    type="number"
                    step="0.05"
                    min="1"
                    value={formData.markup || ''}
                    onChange={(e) =>
                      handleApplyMarkup(parseFloat(e.target.value) || 1, formData.custo_unitario)
                    }
                    placeholder="1.50"
                    className="h-9 text-xs font-mono font-bold text-blue-900 border-blue-300"
                  />
                </div>
              ) : pricingMode === 'margem' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-emerald-900">
                    Margem Desejada (%)
                  </Label>
                  <Input
                    type="number"
                    step="1"
                    min="1"
                    max="99"
                    value={targetMargin || ''}
                    onChange={(e) =>
                      handleApplyMargin(parseFloat(e.target.value) || 0, formData.custo_unitario)
                    }
                    placeholder="40"
                    className="h-9 text-xs font-mono font-bold text-emerald-900 border-emerald-300"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-500">Markup Calculado</Label>
                  <div className="h-9 flex items-center px-3 bg-slate-50 rounded-md border text-xs font-mono">
                    {formData.custo_unitario > 0
                      ? (formData.preco_venda / formData.custo_unitario).toFixed(2)
                      : '1.00'}
                    x
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-900">
                  Preço de Venda Final (R$) *
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.preco_venda || ''}
                  onChange={(e) => {
                    const p = parseFloat(e.target.value) || 0
                    const mk =
                      formData.custo_unitario > 0
                        ? Number((p / formData.custo_unitario).toFixed(2))
                        : 1
                    setFormData({ ...formData, preco_venda: p, markup: mk })
                  }}
                  placeholder="0,00"
                  required
                  className="h-9 text-xs font-bold text-slate-900 bg-blue-50/40"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Desconto Máximo Permitido (%)
                </Label>
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={formData.desconto_maximo || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, desconto_maximo: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="10"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Quadro resumo da composição */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-slate-500">Margem Bruta Efetiva:</span>{' '}
                <strong
                  className={
                    margemPercent >= 30
                      ? 'text-emerald-700'
                      : margemPercent > 0
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }
                >
                  {formatPercent(margemPercent)}
                </strong>
                <span className="text-slate-400 ml-1.5">
                  (Lucro Bruto: R$ {(formData.preco_venda - formData.custo_unitario).toFixed(2)})
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Fórmula: Custo (R$ {formData.custo_unitario.toFixed(2)}) × Markup (
                {formData.markup || 1.5}x) = Venda (R$ {formData.preco_venda.toFixed(2)})
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Seção 2.5: Fornecedor, Fabricante e Histórico de Compra (Item 8 & 23) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Fornecedor, Fabricante & Foto
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Fabricante / Marca</Label>
              <Input
                value={formData.fabricante}
                onChange={(e) => setFormData({ ...formData, fabricante: e.target.value })}
                placeholder="Ex: Intelbras, Hikvision, Condutti..."
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Fornecedor Padrão</Label>
              <Select
                value={formData.fornecedor_padrao || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, fornecedor_padrao: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o fornecedor..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum / Não informado</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.nome_razao}>
                      {s.nome_fantasia || s.nome_razao}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Último Preço Pago (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.ultimo_preco_pago || ''}
                onChange={(e) =>
                  setFormData({ ...formData, ultimo_preco_pago: parseFloat(e.target.value) || 0 })
                }
                placeholder="0,00"
                className="h-9 text-xs"
              />
            </div>

            {/* Foto por URL (Item 23) */}
            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5" /> Foto do Produto (Cole o Link da Internet)
              </Label>
              <div className="flex gap-3 items-center">
                <Input
                  value={formData.foto_url}
                  onChange={(e) => setFormData({ ...formData, foto_url: e.target.value })}
                  placeholder="https://exemplo.com/imagem-produto.jpg"
                  className="h-9 text-xs flex-1"
                />
                {formData.foto_url && (
                  <div className="h-9 w-9 rounded border overflow-hidden shrink-0 bg-slate-100 flex items-center justify-center">
                    <img
                      src={formData.foto_url}
                      alt="Prévia"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        ;(e.target as HTMLElement).style.display = 'none'
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Seção 3: Estoque (apenas se for Produto) */}
        {formData.tipo === 'Produto' && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                3. Parâmetros de Estoque
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Estoque Mínimo de Segurança
                </Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.estoque_minimo || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, estoque_minimo: parseInt(e.target.value) || 0 })
                  }
                  placeholder="0"
                  className="h-9 text-xs"
                />
                <span className="text-[11px] text-slate-400">
                  O painel emitirá alertas quando o saldo for inferior a este valor.
                </span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Seção 4: Fiscal */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              {formData.tipo === 'Produto'
                ? '4. Critérios Fiscais (NFe)'
                : '3. Critérios Fiscais (NFSe)'}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <Alert className="bg-teal-50/70 border-teal-200 text-teal-800 text-xs py-2">
              <Info className="h-4 w-4 text-teal-700" />
              <AlertDescription>
                Campos fiscais obrigatórios para emissão automática de notas fiscais reais pelo
                provedor.
              </AlertDescription>
            </Alert>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {formData.tipo === 'Produto' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">
                      NCM (8 dígitos) *
                    </Label>
                  </div>
                  <div className="space-y-1">
                    <Input
                      value={formData.ncm}
                      onChange={(e) => setFormData({ ...formData, ncm: formatNCM(e.target.value) })}
                      placeholder="0000.00.00"
                      maxLength={10}
                      className="h-9 text-xs font-mono"
                    />
                    {/* Item 7: Caixa de seleção para NCM comuns */}
                    <Select
                      value={formData.ncm || 'none'}
                      onValueChange={(val) => {
                        if (val !== 'none') setFormData({ ...formData, ncm: val })
                      }}
                    >
                      <SelectTrigger className="h-7 text-[11px] bg-slate-50 text-slate-600">
                        <SelectValue placeholder="Ou selecione da lista de NCMs..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Selecione NCM frequente...</SelectItem>
                        {COMMON_NCMS.map((n) => (
                          <SelectItem key={n.code} value={n.code} className="text-xs">
                            <span className="font-mono font-bold mr-1.5">{n.code}</span> -{' '}
                            {n.description}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Código de Tributação Municipal / LC116
                  </Label>
                  <Input
                    value={formData.codigo_emissao}
                    onChange={(e) => setFormData({ ...formData, codigo_emissao: e.target.value })}
                    placeholder="Ex: 14.01"
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}

              {/* Item 7: Caixa de seleção para CFOP */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">CFOP Padrão (Item 7)</Label>
                <Select
                  value={formData.cfop}
                  onValueChange={(val) => setFormData({ ...formData, cfop: val })}
                >
                  <SelectTrigger className="h-9 text-xs font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMMON_CFOPS.map((c) => (
                      <SelectItem key={c.code} value={c.code} className="text-xs">
                        <span className="font-mono font-bold mr-1.5">{c.code}</span> -{' '}
                        {c.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {formData.tipo === 'Produto' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Código de Emissão / EAN
                  </Label>
                  <Input
                    value={formData.codigo_emissao}
                    onChange={(e) => setFormData({ ...formData, codigo_emissao: e.target.value })}
                    placeholder="Ex: 7890000000000"
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Alíquota ICMS (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={formData.aliquota_icms || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, aliquota_icms: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="Ex: 18"
                  className="h-9 text-xs"
                />
              </div>

              {formData.tipo === 'Produto' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Alíquota IPI (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formData.aliquota_ipi || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, aliquota_ipi: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="Ex: 5"
                    className="h-9 text-xs"
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to="/produtos-servicos">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Item
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
