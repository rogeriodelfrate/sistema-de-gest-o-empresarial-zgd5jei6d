import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProductGroupModel,
  ProductSubgroupModel,
  SupplierModel,
  PriceTableModel,
  UnitModel,
  getNextSequence,
} from '@/types/erp'
import { formatPercent } from '@/lib/formatters'
import { COMMON_CFOPS } from '@/lib/fiscalData'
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
import {
  ArrowLeft,
  Save,
  Loader2,
  Info,
  Calculator,
  Image as ImageIcon,
  AlertCircle,
} from 'lucide-react'
import { extractFieldErrors, getErrorMessage } from '@/lib/pocketbase/errors'
import { sortByNome } from '@/lib/sortUtils'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { NcmCombobox } from '@/components/products/NcmCombobox'
import { Lc116Combobox } from '@/components/products/Lc116Combobox'

const UNIDADES = ['UN', 'Pç', 'CX', 'M', 'BR', 'KG', 'M²', 'H', 'DIA', 'MÊS', 'SERVIÇO']

export default function ProductForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [units, setUnits] = useState<UnitModel[]>([])
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [priceTables, setPriceTables] = useState<PriceTableModel[]>([])
  const [manufacturers, setManufacturers] = useState<string[]>([])
  const [companyCnaes, setCompanyCnaes] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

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
    lc116: '',
    cnae: '',
    codigo_municipal: '',
    nao_faturavel: false,
    nao_movimentar_estoque: false,
    aliquota_icms: 0,
    aliquota_ipi: 0,
  })

  // Carregar grupos, subgrupos, unidades, fornecedores e dados se for edição
  useEffect(() => {
    const init = async () => {
      try {
        const [groupsRes, subRes, unitsRes, suppRes, ptRes, prodsRes, fiscalRes, compRes] =
          await Promise.all([
            pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
            pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({ sort: 'nome' }),
            pb
              .collection('units')
              .getFullList<UnitModel>({ sort: 'ordem,nome' })
              .catch(() => []),
            pb.collection('suppliers').getFullList<SupplierModel>({ sort: 'nome_razao' }),
            pb.collection('price_tables').getFullList<PriceTableModel>({ sort: 'nome' }),
            pb.collection('products').getFullList({ fields: 'fabricante' }),
            pb
              .collection('fiscal_settings')
              .getFullList({ filter: 'singleton_key = "only"' })
              .catch(() => []),
            pb
              .collection('company_settings')
              .getFullList({ filter: 'singleton_key = "only"' })
              .catch(() => []),
          ])
        setGroups(sortByNome(groupsRes, (g) => g.nome))
        setSubgroups(sortByNome(subRes, (sg) => sg.nome))
        setUnits(unitsRes)
        setSuppliers(sortByNome(suppRes, (s) => s.nome_fantasia || s.nome_razao))
        setPriceTables(ptRes)

        // Carregar CNAEs configurados na empresa
        const foundCnaes: string[] = []
        if (fiscalRes.length > 0) {
          const fs = fiscalRes[0] as any
          if (fs.cnae_principal) foundCnaes.push(fs.cnae_principal)
          if (Array.isArray(fs.cnaes_secundarios)) {
            fs.cnaes_secundarios.forEach((c: string) => {
              if (c && !foundCnaes.includes(c)) foundCnaes.push(c)
            })
          }
        }
        if (compRes.length > 0) {
          const cs = compRes[0] as any
          if (Array.isArray(cs.cnaes)) {
            cs.cnaes.forEach((c: string) => {
              if (c && !foundCnaes.includes(c)) foundCnaes.push(c)
            })
          }
        }
        setCompanyCnaes(foundCnaes)

        // Extrair fabricantes existentes do banco + defaults do setor
        const existingMfs = new Set<string>([
          'Intelbras',
          'Hikvision',
          'Condutti',
          'Dahua',
          'Linear-HCS',
          'Control iD',
          'PPA',
          'Garen',
          'Nice',
          'Furukawa',
          'Schneider Electric',
          'Siemens',
          'Legrand',
          'Tigre',
        ])
        prodsRes.forEach((p: any) => {
          if (p.fabricante && p.fabricante.trim()) {
            existingMfs.add(p.fabricante.trim())
          }
        })
        setManufacturers(Array.from(existingMfs).sort())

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
            lc116: rec.lc116 || '',
            cnae: rec.cnae || '',
            codigo_municipal: rec.codigo_municipal || '',
            nao_faturavel: Boolean(rec.nao_faturavel),
            nao_movimentar_estoque: Boolean(rec.nao_movimentar_estoque),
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
    setFormError(null)
    setFieldErrors({})

    if (!formData.nome.trim() || !formData.codigo.trim()) {
      const msg = 'Código e Nome do item são obrigatórios.'
      setFormError(msg)
      toast({
        title: 'Campos Obrigatórios',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    if (formData.preco_venda <= 0) {
      const msg = 'O Preço de Venda deve ser maior que zero (R$ 0,00).'
      setFormError(msg)
      toast({
        title: 'Preço Inválido',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      // Monta payload limpo e devidamente sanitizado
      const payload = {
        codigo: formData.codigo.trim(),
        nome: formData.nome.trim(),
        tipo: formData.tipo,
        grupo: formData.grupo?.trim() ? formData.grupo : null,
        subgrupo: formData.subgrupo?.trim() || '',
        grupos_secundarios: Array.isArray(formData.grupos_secundarios)
          ? formData.grupos_secundarios.filter((g) => g && g !== formData.grupo)
          : [],
        descricao: formData.descricao?.trim() || '',
        unidade_medida:
          formData.unidade_medida?.trim() || (formData.tipo === 'Serviço' ? 'SERVIÇO' : 'UN'),
        unidade_comercial: formData.unidade_comercial?.trim() || 'Pç',
        preco_venda: Number(formData.preco_venda) || 0,
        custo_unitario: Number(formData.custo_unitario) || 0,
        markup: Number(formData.markup) || 1,
        desconto_maximo: Number(formData.desconto_maximo) || 0,
        fabricante: formData.fabricante?.trim() || '',
        fornecedor_padrao: formData.fornecedor_padrao?.trim() || '',
        ultimo_preco_pago: Number(formData.ultimo_preco_pago) || 0,
        foto_url: formData.foto_url?.trim() || '',
        estoque_minimo: Number(formData.estoque_minimo) || 0,
        status: formData.status || 'Ativo',
        ncm: formData.ncm?.trim() || '',
        cfop: formData.cfop?.trim() || (formData.tipo === 'Serviço' ? '5.933' : '5.102'),
        codigo_emissao: formData.codigo_emissao?.trim() || '',
        lc116: formData.lc116?.trim() || '',
        cnae: formData.cnae?.trim() || '',
        codigo_municipal: formData.codigo_municipal?.trim() || '',
        nao_faturavel: Boolean(formData.nao_faturavel),
        nao_movimentar_estoque: Boolean(formData.nao_movimentar_estoque),
        aliquota_icms: Number(formData.aliquota_icms) || 0,
        aliquota_ipi: Number(formData.aliquota_ipi) || 0,
      }

      if (isEditing && id) {
        await pb.collection('products').update(id, payload)
        toast({ title: 'Item atualizado com sucesso!' })
      } else {
        // Se já existir produto com o mesmo código, detecta e gera sufixo ou avisa
        try {
          await pb.collection('products').create(payload)
        } catch (createErr: any) {
          // Se for conflito de código único (idx_products_codigo)
          const fErrors = extractFieldErrors(createErr)
          if (
            fErrors.codigo ||
            createErr?.message?.includes('codigo') ||
            createErr?.message?.includes('UNIQUE')
          ) {
            const nextCode = await getNextSequence(
              'products',
              formData.tipo === 'Produto' ? 'PRO' : 'SVC',
            )
            payload.codigo = nextCode
            setFormData((prev) => ({ ...prev, codigo: nextCode }))
            await pb.collection('products').create(payload)
          } else {
            throw createErr
          }
        }
        toast({ title: 'Item cadastrado com sucesso!' })
      }
      navigate('/produtos-servicos')
    } catch (err: any) {
      console.error('Erro ao salvar produto:', err)
      const extracted = extractFieldErrors(err)
      setFieldErrors(extracted)
      const errorMsg = getErrorMessage(err)
      setFormError(errorMsg)
      toast({
        title: 'Não foi possível salvar',
        description: errorMsg || 'Verifique os dados preenchidos no formulário.',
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

      {formError && (
        <Alert variant="destructive" className="bg-rose-50 border-rose-300 text-rose-900">
          <AlertCircle className="h-4 w-4 text-rose-600" />
          <AlertDescription className="text-xs">
            <span className="font-bold mr-1">Erro ao salvar:</span>
            {formError}
          </AlertDescription>
        </Alert>
      )}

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
                      <SelectItem key={g.id} value={g.id || 'none'}>
                        {g.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.grupo && (
                  <p className="text-[10px] text-rose-600 font-medium">{fieldErrors.grupo}</p>
                )}
              </div>

              {/* Grupos Secundários (Múltiplos Grupos) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Grupos Secundários (Opcional)
                  </Label>
                  <span className="text-[10px] text-slate-400">Pertence a outros grupos</span>
                </div>
                <div className="flex flex-wrap gap-1 p-1.5 bg-slate-50 border border-slate-200 rounded-md min-h-[36px] max-h-24 overflow-y-auto">
                  {groups
                    .filter((g) => g.id !== formData.grupo)
                    .map((g) => {
                      const isSelected = formData.grupos_secundarios.includes(g.id)
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setFormData((prev) => ({
                              ...prev,
                              grupos_secundarios: isSelected
                                ? prev.grupos_secundarios.filter((id) => id !== g.id)
                                : [...prev.grupos_secundarios, g.id],
                            }))
                          }}
                          className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors flex items-center gap-1 ${
                            isSelected
                              ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: g.cor || '#0F766E' }}
                          />
                          {g.nome}
                        </button>
                      )
                    })}
                  {groups.filter((g) => g.id !== formData.grupo).length === 0 && (
                    <span className="text-[11px] text-slate-400 p-1">
                      Nenhum outro grupo cadastrado
                    </span>
                  )}
                </div>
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
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Unidade de Medida</Label>
                  <Link
                    to="/produtos-servicos/grupos?tab=units"
                    target="_blank"
                    className="text-[10px] text-teal-700 hover:underline"
                  >
                    Gerenciar unidades
                  </Link>
                </div>
                <Select
                  value={formData.unidade_medida || (formData.tipo === 'Serviço' ? 'H' : 'UN')}
                  onValueChange={(val) => setFormData({ ...formData, unidade_medida: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Exibe unidades cadastradas na collection units */}
                    {units.map((u) => {
                      const display = u.sigla ? `${u.nome} (${u.sigla})` : u.nome
                      const val = u.sigla || u.nome
                      return (
                        <SelectItem key={u.id} value={val}>
                          {display}
                        </SelectItem>
                      )
                    })}
                    {/* Opções padrões de segurança caso a coleção units ainda esteja vazia ou incompleta */}
                    {UNIDADES.map((u) => (
                      <SelectItem key={`fallback-${u}`} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                    {/* Mantém compatibilidade com unidades já salvas que não estejam na lista */}
                    {formData.unidade_medida &&
                      !units.some(
                        (u) =>
                          u.sigla?.toLowerCase() === formData.unidade_medida?.toLowerCase() ||
                          u.nome.toLowerCase() === formData.unidade_medida?.toLowerCase(),
                      ) &&
                      !UNIDADES.includes(formData.unidade_medida) && (
                        <SelectItem value={formData.unidade_medida}>
                          {formData.unidade_medida} (Atual)
                        </SelectItem>
                      )}
                  </SelectContent>
                </Select>
                {fieldErrors.unidade_medida && (
                  <p className="text-[10px] text-rose-600 font-medium">
                    {fieldErrors.unidade_medida}
                  </p>
                )}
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
                  step="any"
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
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-blue-900">
                      Markup (Ex: 1,47 ou 1.5)
                    </Label>
                    <span className="text-[10px] text-blue-700 font-mono">
                      Qualquer decimal livre
                    </span>
                  </div>
                  <Input
                    type="number"
                    step="any"
                    min="0.01"
                    value={formData.markup ?? ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value)
                      handleApplyMarkup(isNaN(val) ? 0 : val, formData.custo_unitario)
                    }}
                    placeholder="1.47"
                    className="h-9 text-xs font-mono font-bold text-blue-900 border-blue-300"
                  />
                </div>
              ) : pricingMode === 'margem' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-emerald-900">
                      Margem Desejada (%)
                    </Label>
                    <span className="text-[10px] text-emerald-700 font-mono">
                      Qualquer decimal livre
                    </span>
                  </div>
                  <Input
                    type="number"
                    step="any"
                    min="0.01"
                    max="99.99"
                    value={targetMargin ?? ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value)
                      handleApplyMargin(isNaN(val) ? 0 : val, formData.custo_unitario)
                    }}
                    placeholder="32.50"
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
                  step="any"
                  min="0"
                  value={formData.preco_venda || ''}
                  onChange={(e) => {
                    const p = parseFloat(e.target.value) || 0
                    const mk =
                      formData.custo_unitario > 0
                        ? Number((p / formData.custo_unitario).toFixed(4))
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
            {/* Fabricante / Marca com Combobox Criativo (Item 4) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">Fabricante / Marca</Label>
                <span className="text-[10px] text-slate-400">Selecione ou digite novo</span>
              </div>
              <div className="space-y-1">
                <Input
                  value={formData.fabricante}
                  onChange={(e) => setFormData({ ...formData, fabricante: e.target.value })}
                  placeholder="Ex: Intelbras, Hikvision, Condutti..."
                  className="h-9 text-xs"
                />
                <Select
                  value={manufacturers.includes(formData.fabricante) ? formData.fabricante : 'none'}
                  onValueChange={(val) => {
                    if (val !== 'none') setFormData({ ...formData, fabricante: val })
                  }}
                >
                  <SelectTrigger className="h-7 text-[11px] bg-slate-50 text-slate-600">
                    <SelectValue placeholder="Ou selecione fabricante cadastrado..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Selecione da lista de marcas...</SelectItem>
                    {manufacturers.map((m) => (
                      <SelectItem key={m} value={m} className="text-xs">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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

            {/* Foto por URL (Item 2 & 23) */}
            <div className="md:col-span-3 space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4 text-teal-700" /> Foto do Produto (Link de Imagem na
                  Internet)
                </Label>
                <span className="text-[10px] text-slate-500">
                  Aceita http:// ou https:// (JPG, PNG, WebP)
                </span>
              </div>
              <div className="flex gap-3 items-center">
                <Input
                  value={formData.foto_url}
                  onChange={(e) => setFormData({ ...formData, foto_url: e.target.value })}
                  placeholder="https://exemplo.com/fotos/camera-ip.jpg"
                  className="h-9 text-xs flex-1 bg-white"
                />
                {formData.foto_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setFormData({ ...formData, foto_url: '' })}
                    className="text-xs text-slate-500 hover:text-rose-600"
                  >
                    Remover
                  </Button>
                )}
                <div className="shrink-0">
                  <SafeProductImage
                    src={formData.foto_url}
                    alt={formData.nome || 'Prévia da foto'}
                    className="h-14 w-14 rounded-md border-2 border-teal-600/40 object-cover shadow-xs"
                    fallbackClassName="h-14 w-14 rounded-md bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px]"
                    iconSize="md"
                  />
                </div>
              </div>
              {formData.foto_url && (
                <p className="text-[11px] text-teal-700 font-medium">
                  ✓ Foto configurada — aparecerá nos orçamentos, listas e propostas técnicas
                  comerciais.
                </p>
              )}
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
            <CardContent className="pt-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
              </div>

              {/* Memória de itens: Não dar entrada / não movimentar estoque */}
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-center justify-between gap-3">
                <div>
                  <Label
                    htmlFor="nao_movimentar_estoque_toggle"
                    className="text-xs font-bold text-amber-900 cursor-pointer"
                  >
                    Não movimentar estoque / Não dar entrada no estoque
                  </Label>
                  <p className="text-[11px] text-amber-700">
                    Itens com esta marcação são ignorados na contabilidade física de estoque nas
                    entradas automáticas de NF-e (mantendo o financeiro) e virão pré-desmarcados na
                    conferência manual. Útil para materiais de consumo imediato, taxas de frete ou
                    insumos não estocáveis.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="nao_movimentar_estoque_toggle"
                    checked={formData.nao_movimentar_estoque}
                    onChange={(e) =>
                      setFormData({ ...formData, nao_movimentar_estoque: e.target.checked })
                    }
                    className="h-4 w-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <Label
                    htmlFor="nao_movimentar_estoque_toggle"
                    className="text-xs font-semibold text-amber-900 cursor-pointer whitespace-nowrap"
                  >
                    {formData.nao_movimentar_estoque
                      ? 'Sem entrada em estoque'
                      : 'Movimenta normalmente'}
                  </Label>
                </div>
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
                : '3. Tributação do Serviço / NFS-e'}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <Alert className="bg-teal-50/70 border-teal-200 text-teal-800 text-xs py-2">
              <Info className="h-4 w-4 text-teal-700" />
              <AlertDescription>
                {formData.tipo === 'Produto'
                  ? 'Campos fiscais para circulação de mercadorias e emissão de NF-e via SEFAZ.'
                  : 'Configuração tributária do serviço para emissão de NFS-e municipal (Prefeitura e Portal GOV / LC 116).'}
              </AlertDescription>
            </Alert>

            {formData.tipo === 'Serviço' && (
              <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-lg flex items-center justify-between gap-3">
                <div>
                  <Label
                    htmlFor="nao_faturavel_toggle"
                    className="text-xs font-bold text-purple-900 cursor-pointer"
                  >
                    Marcar como Não Faturável (Uso Interno)
                  </Label>
                  <p className="text-[11px] text-purple-700">
                    Itens como Salário do Funcionário, Provisão de Férias, Vale Transporte e
                    Reembolsos são de custo interno da empresa e não devem ser faturados nem exigem
                    códigos fiscais de NFS-e.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="nao_faturavel_toggle"
                    checked={formData.nao_faturavel}
                    onChange={(e) => setFormData({ ...formData, nao_faturavel: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                  />
                  <Label
                    htmlFor="nao_faturavel_toggle"
                    className="text-xs font-semibold text-purple-900 cursor-pointer"
                  >
                    {formData.nao_faturavel ? 'Uso interno ativo' : 'Faturável normal'}
                  </Label>
                </div>
              </div>
            )}

            {formData.tipo === 'Produto' ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">NCM (8 dígitos)</Label>
                    <span className="text-[10px] text-slate-400">
                      Digite livremente ou selecione
                    </span>
                  </div>
                  <NcmCombobox
                    value={formData.ncm}
                    onChange={(val) => setFormData({ ...formData, ncm: val })}
                    placeholder="0000.00.00"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">CFOP Padrão</Label>
                  <Select
                    value={formData.cfop}
                    onValueChange={(val) => setFormData({ ...formData, cfop: val })}
                  >
                    <SelectTrigger className="h-9 text-xs font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COMMON_CFOPS.filter((c) => c.type === 'saida').map((c) => (
                        <SelectItem key={c.code} value={c.code} className="text-xs">
                          <span className="font-mono font-bold mr-1.5">{c.code}</span> -{' '}
                          {c.description}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Código de Barras / EAN
                  </Label>
                  <Input
                    value={formData.codigo_emissao}
                    onChange={(e) => setFormData({ ...formData, codigo_emissao: e.target.value })}
                    placeholder="Ex: 7890000000000"
                    className="h-9 text-xs font-mono"
                  />
                </div>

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
              </div>
            ) : (
              /* SEÇÃO TRIBUTAÇÃO DO SERVIÇO / NFS-E */
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* 1. Código de Serviço LC 116 / Portal GOV (caixa de seleção híbrida) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Código de Serviço LC 116 (Portal GOV) *
                      </Label>
                      <span className="text-[10px] text-teal-700 font-medium">
                        LC 116/2003 • Seleção ou digitação
                      </span>
                    </div>
                    <Lc116Combobox
                      value={formData.codigo_emissao}
                      onChange={(val, opt) => {
                        const newFields: any = { codigo_emissao: val }
                        if (opt && opt.itemLc && !formData.lc116) {
                          newFields.lc116 = opt.itemLc
                        }
                        setFormData((prev) => ({ ...prev, ...newFields }))
                      }}
                      onSelectOption={(opt) => {
                        setFormData((prev) => ({
                          ...prev,
                          codigo_emissao: opt.code,
                          lc116: opt.itemLc || prev.lc116,
                        }))
                      }}
                      placeholder="Ex: 07498, 07285, 14.06 ou busque por descrição..."
                    />
                    <p className="text-[10px] text-slate-500">
                      Código de serviço utilizado para transmissão nacional / portal GOV (ex: 07498,
                      07285 ou subitem LC).
                    </p>
                  </div>

                  {/* 2. Item LC 116 (campo mantido) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Item LC 116 (Subitem Complementar)
                      </Label>
                      <span className="text-[10px] text-slate-400 font-mono">
                        Ex: 14.06 ou 07.02
                      </span>
                    </div>
                    <Input
                      value={formData.lc116}
                      onChange={(e) => setFormData({ ...formData, lc116: e.target.value })}
                      placeholder="Ex: 14.06"
                      className="h-9 text-xs font-mono"
                    />
                    <p className="text-[10px] text-slate-500">
                      Alíquota ou enquadramento na Lei Complementar 116/2003 para retenção e
                      apuração de ISS.
                    </p>
                  </div>

                  {/* 3. NOVO: Código de Serviço Municipal (Prefeitura) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Código de Serviço Municipal (Prefeitura)
                      </Label>
                      <span className="text-[10px] text-amber-700 font-medium">
                        Tabela do Município
                      </span>
                    </div>
                    <Input
                      value={formData.codigo_municipal}
                      onChange={(e) => {
                        // Máscara alfanumérica limpa (letras, dígitos, pontos, hífens e barras)
                        const cleaned = e.target.value.replace(/[^a-zA-Z0-9.\-_/]/g, '')
                        setFormData({ ...formData, codigo_municipal: cleaned })
                      }}
                      placeholder="Ex: 01406, 1406, 04321 ou código municipal específico"
                      className="h-9 text-xs font-mono font-semibold text-slate-900 bg-amber-50/30 border-amber-200 focus:border-amber-400"
                    />
                    <p className="text-[10px] text-slate-500">
                      Código exigido pela prefeitura do município emissor (cada município possui
                      tabela própria de tributação).
                    </p>
                  </div>

                  {/* 4. CNAE Fiscal do Serviço */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">CNAE Fiscal</Label>
                      {companyCnaes.length > 0 && (
                        <span className="text-[10px] text-teal-700">
                          {companyCnaes.length} CNAE(s) da empresa
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Input
                        value={formData.cnae}
                        onChange={(e) => setFormData({ ...formData, cnae: e.target.value })}
                        placeholder="Ex: 43.21-5-00"
                        className="h-9 text-xs font-mono"
                      />

                      {companyCnaes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] text-slate-400 mr-1">CNAEs da empresa:</span>
                          {companyCnaes.map((c) => {
                            // Extrai a parte inicial do código (ex: "43.21-5-00")
                            const cnaeCode = c.split(' - ')[0].trim()
                            const isSelected = formData.cnae === cnaeCode
                            return (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setFormData({ ...formData, cnae: cnaeCode })}
                                className={`text-[10px] px-2 py-0.5 rounded border font-mono transition-colors ${
                                  isSelected
                                    ? 'bg-teal-700 text-white border-teal-700 font-bold'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                                title={c}
                              >
                                {cnaeCode}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Classificação Nacional de Atividades Econômicas vinculada ao serviço prestado.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  {/* CFOP para serviços */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      CFOP Padrão (Serviço)
                    </Label>
                    <Select
                      value={formData.cfop}
                      onValueChange={(val) => setFormData({ ...formData, cfop: val })}
                    >
                      <SelectTrigger className="h-9 text-xs font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COMMON_CFOPS.filter(
                          (c) => c.code.endsWith('.933') || c.type === 'saida',
                        ).map((c) => (
                          <SelectItem key={c.code} value={c.code} className="text-xs">
                            <span className="font-mono font-bold mr-1.5">{c.code}</span> -{' '}
                            {c.description}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Alíquota ISSQN Municipal (%)
                    </Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="10"
                      value={formData.aliquota_icms || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, aliquota_icms: parseFloat(e.target.value) || 0 })
                      }
                      placeholder="Ex: 2.00% a 5.00% (ou 0 se Simples Nacional)"
                      className="h-9 text-xs"
                    />
                    <p className="text-[10px] text-slate-400">
                      Para optantes pelo Simples Nacional, o ISS é recolhido pelo DAS unificado.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        {/* Alerta de erro na base inferior também, facilitando a visibilidade */}
        {formError && (
          <Alert variant="destructive" className="bg-rose-50 border-rose-300 text-rose-900">
            <AlertCircle className="h-4 w-4 text-rose-600" />
            <AlertDescription className="text-xs">
              <span className="font-bold mr-1">Erro ao salvar:</span>
              {formError}
            </AlertDescription>
          </Alert>
        )}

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
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium px-5"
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
