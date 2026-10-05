import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductGroupModel, getNextSequence } from '@/types/erp'
import { formatPercent, formatNCM } from '@/lib/formatters'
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
import { ArrowLeft, Save, Loader2, Info } from 'lucide-react'

const UNIDADES = ['UN', 'CX', 'KG', 'M', 'M²', 'H', 'DIA', 'MÊS', 'SERVIÇO']
const CFOPS = ['5.101', '5.102', '5.405', '5.901', '5.933', '6.101', '6.102', '6.933']

export default function ProductForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [loading, setLoading] = useState(false)

  const [formData, setFormData] = useState({
    codigo: '',
    nome: '',
    tipo: 'Produto' as 'Produto' | 'Serviço',
    grupo: '',
    descricao: '',
    unidade_medida: 'UN',
    preco_venda: 0,
    custo_unitario: 0,
    estoque_minimo: 0,
    status: 'Ativo' as 'Ativo' | 'Inativo',
    ncm: '',
    cfop: '5.102',
    codigo_emissao: '',
    aliquota_icms: 0,
    aliquota_ipi: 0,
  })

  // Carregar grupos e dados se for edição
  useEffect(() => {
    const init = async () => {
      try {
        const groupsRes = await pb.collection('product_groups').getFullList<ProductGroupModel>({
          sort: 'nome',
        })
        setGroups(groupsRes)

        if (id) {
          const rec = await pb.collection('products').getOne(id)
          setFormData({
            codigo: rec.codigo || '',
            nome: rec.nome || '',
            tipo: rec.tipo || 'Produto',
            grupo: rec.grupo || '',
            descricao: rec.descricao || '',
            unidade_medida: rec.unidade_medida || 'UN',
            preco_venda: rec.preco_venda || 0,
            custo_unitario: rec.custo_unitario || 0,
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
                <Label className="text-xs font-semibold text-slate-700">Grupo de Produtos</Label>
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

        {/* Seção 2: Preços e Margem */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              2. Preços e Formação de Margem
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Preço de Venda (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.preco_venda || ''}
                onChange={(e) =>
                  setFormData({ ...formData, preco_venda: parseFloat(e.target.value) || 0 })
                }
                placeholder="0,00"
                required
                className="h-9 text-xs font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Custo Unitário (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.custo_unitario || ''}
                onChange={(e) =>
                  setFormData({ ...formData, custo_unitario: parseFloat(e.target.value) || 0 })
                }
                placeholder="0,00"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-500">Margem Bruta Estimada</Label>
              <div className="h-9 flex items-center px-3 bg-slate-50 rounded-md border border-slate-200">
                <span
                  className={`text-xs font-bold ${
                    margemPercent >= 30
                      ? 'text-emerald-700'
                      : margemPercent > 0
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatPercent(margemPercent)}
                </span>
                <span className="text-[11px] text-slate-400 ml-2">
                  (R$ {(formData.preco_venda - formData.custo_unitario).toFixed(2)})
                </span>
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
                  <Label className="text-xs font-semibold text-slate-700">NCM (8 dígitos)</Label>
                  <Input
                    value={formData.ncm}
                    onChange={(e) => setFormData({ ...formData, ncm: formatNCM(e.target.value) })}
                    placeholder="0000.00.00"
                    maxLength={10}
                    className="h-9 text-xs font-mono"
                  />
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
                    {CFOPS.map((c) => (
                      <SelectItem key={c} value={c} className="font-mono">
                        {c}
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
