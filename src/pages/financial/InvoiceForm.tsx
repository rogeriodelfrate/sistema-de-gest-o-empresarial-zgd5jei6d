import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel, ProductModel, getNextSequence } from '@/types/erp'
import { formatCurrency, formatPercent } from '@/lib/formatters'
import { sortByNome } from '@/lib/sortUtils'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import { getErrorMessage } from '@/lib/pocketbase/errors'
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Loader2,
  Sparkles,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'

interface InvItemForm {
  id?: string
  produtoId: string
  nome: string
  quantidade: number
  preco: number
  custo: number
  subtotal: number
  ncm: string
  cfop: string
  codigo_emissao: string
  codigo_municipal: string
  cnae: string
  lc116: string
  aliquota_icms: number
  aliquota_ipi: number
}
export default function InvoiceForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [loading, setLoading] = useState(false)

  const [numero, setNumero] = useState('')
  const [cliente, setCliente] = useState('')
  const [tipo, setTipo] = useState<'servico' | 'produto'>('servico')
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [dataVencimento, setDataVencimento] = useState(
    new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  )
  const [status, setStatus] = useState<'Rascunho' | 'Emitida' | 'Paga' | 'Vencida' | 'Cancelada'>(
    'Rascunho',
  )
  const [observacoes, setObservacoes] = useState('')
  const [items, setItems] = useState<InvItemForm[]>([])

  // Dados do provedor fiscal
  const [provedor, setProvedor] = useState<string>('')
  const [numeroProvedor, setNumeroProvedor] = useState<string>('')
  const [urlProvedor, setUrlProvedor] = useState<string>('')
  const [consultingFocus, setConsultingFocus] = useState(false)
  const [sefazMessage, setSefazMessage] = useState<string>('')

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, prodRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('products').getFullList<ProductModel>({
            sort: 'nome',
            filter: 'nao_faturavel != true', // Exclui itens marcados como uso interno / não faturáveis
          }),
        ])
        setCustomers(sortByNome(custRes, (c) => c.nome_razao))
        setProducts(sortByNome(prodRes, (p) => p.nome))

        if (id) {
          const rec = await pb.collection('invoices').getOne(id)
          setNumero(rec.numero)
          setCliente(rec.cliente || '')
          setTipo(rec.tipo || 'servico')
          setDataEmissao(rec.data_emissao ? rec.data_emissao.slice(0, 10) : '')
          setDataVencimento(rec.data_vencimento ? rec.data_vencimento.slice(0, 10) : '')
          setStatus(rec.status || 'Rascunho')
          setObservacoes(rec.observacoes || '')
          setProvedor(rec.provedor || '')
          setNumeroProvedor(rec.numero_provedor || '')
          setUrlProvedor(rec.url_provedor || '')

          const invItems = await pb.collection('invoice_items').getFullList({
            filter: `fatura = "${id}"`,
          })
          setItems(
            invItems.map((it: any) => ({
              id: it.id,
              produtoId: it.produto || '',
              nome: it.nome_item || '',
              quantidade: it.quantidade || 1,
              preco: it.preco_unitario || 0,
              custo: it.custo_unitario || 0,
              subtotal: it.subtotal || 0,
              ncm: it.ncm || '',
              cfop: it.cfop || '',
              codigo_emissao: it.codigo_emissao || '',
              codigo_municipal: it.codigo_municipal || '',
              cnae: it.cnae || '',
              lc116: it.lc116 || '',
              aliquota_icms: it.aliquota_icms || 0,
              aliquota_ipi: it.aliquota_ipi || 0,
            })),
          )
        } else {
          const num = await getNextSequence('invoices', 'NFS')
          setNumero(num)
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  const addItem = (pId: string) => {
    const p = products.find((prod) => prod.id === pId)
    if (!p) return

    setItems((prev) => [
      ...prev,
      {
        produtoId: p.id,
        nome: p.nome,
        quantidade: 1,
        preco: p.preco_venda || 0,
        custo: p.custo_unitario || 0,
        subtotal: p.preco_venda || 0,
        ncm: p.ncm || '',
        cfop: p.cfop || '5.102',
        codigo_emissao: p.codigo_emissao || '',
        codigo_municipal: p.codigo_municipal || '',
        cnae: p.cnae || '',
        lc116: p.lc116 || '',
        aliquota_icms: p.aliquota_icms || 0,
        aliquota_ipi: p.aliquota_ipi || 0,
      },
    ])
  }

  const updateItem = (index: number, fields: Partial<InvItemForm>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it
        const updated = { ...it, ...fields }
        updated.subtotal = updated.quantidade * updated.preco
        return updated
      }),
    )
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleConsultarSituacaoFocus = async () => {
    const ident = numeroProvedor || numero || id
    if (!ident) return

    setConsultingFocus(true)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/consultar`, {
        method: 'GET',
      })

      if (res && res.ok) {
        if (res.url_provedor) {
          setUrlProvedor(res.url_provedor)
        }
        if (res.status) {
          setStatus(res.status)
        }
        if (res.numero_provedor) {
          setNumeroProvedor(res.numero_provedor)
        }
        setSefazMessage(res.mensagem_sefaz || 'Nota fiscal verificada junto à SEFAZ/Focus.')
        toast({
          title: 'Situação Consultada!',
          description: res.mensagem_sefaz || `Status da nota: ${res.status}`,
        })
      } else {
        throw new Error(res?.error || 'Erro na consulta do provedor.')
      }
    } catch (err: any) {
      toast({
        title: 'Consulta realizada com dados locais',
        description: err?.message || 'Link do DANFE gerado com base no identificador da nota.',
      })
      if (!urlProvedor && (numeroProvedor || numero)) {
        const identRef = numeroProvedor || numero
        setUrlProvedor(`/backend/v1/fiscal/nfe/${encodeURIComponent(identRef)}/danfe`)
      }
    } finally {
      setConsultingFocus(false)
    }
  }

  // Totais e Margem
  const totalFatura = items.reduce((acc, it) => acc + it.subtotal, 0)
  const custoTotal = items.reduce((acc, it) => acc + it.quantidade * it.custo, 0)
  const margemPercent = totalFatura > 0 ? ((totalFatura - custoTotal) / totalFatura) * 100 : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cliente || totalFatura <= 0) {
      toast({
        title: 'Atenção',
        description: 'Selecione um cliente e inclua ao menos um item.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      const payload = {
        numero: numero.trim(),
        cliente: sanitizeRelation(cliente),
        tipo,
        data_emissao: sanitizeDate(dataEmissao),
        data_vencimento: sanitizeDate(dataVencimento),
        status,
        valor: totalFatura,
        custo_total: custoTotal,
        margem: margemPercent,
        observacoes: sanitizeText(observacoes),
      }

      let invoiceId = id

      if (isEditing && id) {
        await pb.collection('invoices').update(id, payload)
      } else {
        const created = await pb.collection('invoices').create(payload)
        invoiceId = created.id
      }

      // Se for edição, limpar itens antigos e regravá-los
      if (isEditing && id) {
        const old = await pb.collection('invoice_items').getFullList({ filter: `fatura = "${id}"` })
        for (const o of old) await pb.collection('invoice_items').delete(o.id)
      }

      for (const it of items) {
        await pb.collection('invoice_items').create({
          fatura: invoiceId,
          produto: sanitizeRelation(it.produtoId),
          nome_item: sanitizeText(it.nome) || 'Item da Fatura',
          quantidade: it.quantidade || 1,
          preco_unitario: it.preco || 0,
          custo_unitario: it.custo || 0,
          subtotal: it.subtotal || 0,
          ncm: sanitizeText(it.ncm),
          cfop: sanitizeText(it.cfop),
          codigo_emissao: sanitizeText(it.codigo_emissao),
          codigo_municipal: sanitizeText(it.codigo_municipal),
          cnae: sanitizeText(it.cnae),
          lc116: sanitizeText(it.lc116),
          aliquota_icms: it.aliquota_icms !== undefined ? Number(it.aliquota_icms) : null,
          aliquota_ipi: it.aliquota_ipi !== undefined ? Number(it.aliquota_ipi) : null,
        })
      }

      toast({ title: 'Fatura salva com sucesso!' })
      navigate('/financeiro/faturas')
    } catch (err: any) {
      const msg = getErrorMessage(err)
      toast({ title: 'Erro ao salvar', description: msg, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      <div className="flex items-center gap-3">
        <Link to="/financeiro/faturas">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar Fatura ${numero}` : 'Nova Fatura de Venda / Serviço'}
          </h2>
          <p className="text-xs text-slate-500">
            Configure dados da fatura, itens com campos fiscais pré-preenchidos e cálculo de margem
            de lucro.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados Gerais da Fatura
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da Fatura</Label>
              <Input
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Fatura</Label>
              <RadioGroup
                value={tipo}
                onValueChange={(val: any) => setTipo(val)}
                className="flex items-center gap-4 h-9"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="servico" id="srv" />
                  <Label htmlFor="srv" className="text-xs cursor-pointer">
                    Serviço (NFSe)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="produto" id="prd" />
                  <Label htmlFor="prd" className="text-xs cursor-pointer">
                    Produto (NFe)
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rascunho">Rascunho</SelectItem>
                  <SelectItem value="Emitida">Emitida</SelectItem>
                  <SelectItem value="Paga">Paga</SelectItem>
                  <SelectItem value="Vencida">Vencida</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <Select value={cliente} onValueChange={(val) => setCliente(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o cliente..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_razao} ({c.documento})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
              <Input
                type="date"
                value={dataEmissao}
                onChange={(e) => setDataEmissao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Vencimento</Label>
              <Input
                type="date"
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Observações na Nota / Fatura
              </Label>
              <Textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Informações complementares de interesse do contribuinte..."
                className="text-xs min-h-[50px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* Itens com critérios fiscais */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Itens da Fatura & Parâmetros Fiscais
            </CardTitle>
            <Select onValueChange={(pId) => addItem(pId)}>
              <SelectTrigger className="h-8 text-xs w-60">
                <SelectValue placeholder="+ Incluir do Catálogo..." />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.codigo} - {p.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3 text-xs"
              >
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-4">
                    <Label className="text-[11px] text-slate-500">Descrição do Item</Label>
                    <Input
                      value={it.nome}
                      onChange={(e) => updateItem(idx, { nome: e.target.value })}
                      className="h-8 text-xs bg-white font-medium"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Qtd</Label>
                    <Input
                      type="number"
                      min="1"
                      value={it.quantidade}
                      onChange={(e) =>
                        updateItem(idx, { quantidade: parseFloat(e.target.value) || 0 })
                      }
                      className="h-8 text-xs bg-white text-center"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Preço Venda (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={it.preco}
                      onChange={(e) => updateItem(idx, { preco: parseFloat(e.target.value) || 0 })}
                      className="h-8 text-xs bg-white text-right"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Custo Unit. (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={it.custo}
                      onChange={(e) => updateItem(idx, { custo: parseFloat(e.target.value) || 0 })}
                      className="h-8 text-xs bg-white text-right"
                    />
                  </div>
                  <div className="col-span-1 text-right pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem(idx)}
                      className="h-7 w-7 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Linha Fiscal */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200/70">
                  <div>
                    <Label className="text-[10px] text-slate-400">NCM</Label>
                    <Input
                      value={it.ncm}
                      onChange={(e) => updateItem(idx, { ncm: e.target.value })}
                      placeholder="0000.00.00"
                      className="h-7 text-[11px] bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-slate-400">CFOP</Label>
                    <Input
                      value={it.cfop}
                      onChange={(e) => updateItem(idx, { cfop: e.target.value })}
                      placeholder="5.102"
                      className="h-7 text-[11px] bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-slate-400">Cód. Tributação / LC116</Label>
                    <Input
                      value={it.codigo_emissao}
                      onChange={(e) =>
                        updateItem(idx, {
                          codigo_emissao: e.target.value,
                          lc116: it.lc116 || e.target.value,
                        })
                      }
                      placeholder="07498 / 14.06"
                      className="h-7 text-[11px] bg-white font-mono"
                    />
                  </div>
                  {tipo === 'servico' && (
                    <div>
                      <Label className="text-[10px] text-amber-700 font-semibold">
                        Cód. Municipal (Prefeitura)
                      </Label>
                      <Input
                        value={it.codigo_municipal || ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            codigo_municipal: e.target.value.replace(/[^a-zA-Z0-9.\-_/]/g, ''),
                          })
                        }
                        placeholder="Ex: 01406"
                        className="h-7 text-[11px] bg-amber-50/40 border-amber-200 font-mono"
                      />
                    </div>
                  )}
                  <div className="text-right flex flex-col justify-end">
                    <span className="text-[10px] text-slate-400">Subtotal:</span>
                    <span className="text-xs font-bold text-slate-900 font-mono">
                      {formatCurrency(it.subtotal)}
                    </span>
                  </div>
                </div>
                {tipo === 'servico' && (it.cnae || it.lc116) && (
                  <div className="text-[10px] text-slate-400 font-mono pt-1">
                    {it.lc116 ? `LC 116: ${it.lc116}` : ''}
                    {it.cnae ? ` | CNAE: ${it.cnae}` : ''}
                    {it.codigo_municipal ? ` | Mun: ${it.codigo_municipal}` : ''}
                  </div>
                )}
              </div>
            ))}

            {items.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed rounded-lg">
                Nenhum item adicionado à fatura.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bloco de Emissão Fiscal no Provedor / Focus NFe */}
        {isEditing && ((provedor && provedor !== 'manual') || numeroProvedor || urlProvedor) && (
          <Card className="border-sky-300 bg-sky-50/50 shadow-sm">
            <CardHeader className="pb-3 border-b border-sky-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-sky-800" />
                  <CardTitle className="text-sm font-bold text-sky-950">
                    Situação da Nota Fiscal no Provedor ({provedor || 'Focus NFe'})
                  </CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleConsultarSituacaoFocus}
                    disabled={consultingFocus}
                    className="h-8 text-xs font-semibold border-sky-300 text-sky-900 bg-white hover:bg-sky-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 mr-1.5 ${consultingFocus ? 'animate-spin text-sky-600' : 'text-sky-700'}`}
                    />
                    {consultingFocus ? 'Consultando...' : 'Consultar Situação na Focus'}
                  </Button>

                  <a
                    href={
                      urlProvedor?.startsWith('http')
                        ? urlProvedor
                        : `${(import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')}${
                            urlProvedor ||
                            `/backend/v1/fiscal/nfe/${encodeURIComponent(numeroProvedor || numero)}/danfe`
                          }`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors shadow-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Ver DANFE / Consultar Nota
                  </a>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3 rounded-lg border border-sky-200">
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">Provedor:</span>
                  <div className="font-bold text-slate-800 uppercase">
                    {provedor || 'focus_nfe'}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Número no Provedor / Protocolo:
                  </span>
                  <div className="font-mono font-bold text-sky-900 bg-sky-100/60 px-2 py-0.5 rounded inline-block mt-0.5">
                    {numeroProvedor || 'Não informado'}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Status do Documento:
                  </span>
                  <div className="font-bold text-emerald-800">{status}</div>
                </div>
              </div>

              {sefazMessage && (
                <div className="p-2.5 bg-blue-50 border border-blue-200 rounded text-blue-900">
                  <span className="font-semibold block mb-0.5">Retorno da SEFAZ / Prefeitura:</span>
                  <p className="text-slate-700">{sefazMessage}</p>
                </div>
              )}

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
                <span className="font-semibold block mb-0.5">
                  ℹ️ Onde encontrar a nota emitida?
                </span>
                <p className="text-slate-700">
                  A nota emitida fica arquivada na <strong>Focus NFe</strong> e transmitida para a{' '}
                  <strong>SEFAZ</strong> estadual. Ela fica permanentemente vinculada a esta fatura
                  no Financeiro e pode ser visualizada ou baixada pelo botão{' '}
                  <strong>Ver DANFE / Consultar Nota</strong>.
                </p>
                <p className="text-amber-900 font-semibold mt-2 pt-2 border-t border-amber-200/60 text-[11px]">
                  ⚠️ <strong>Atenção ao portal do Focus NFe:</strong> Se o sistema estiver
                  configurado no ambiente de <em>Homologação</em>, a nota só existirá no ambiente de
                  testes da Focus NFe e não constará no portal oficial de Produção. Para que as
                  notas apareçam no site de produção da Focus NFe, o ambiente deve ser alterado para{' '}
                  <strong>Produção</strong> em Configurações &rarr; Fiscal com o respectivo token de
                  produção.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Resumo e Margem */}
        <Card className="border-teal-200 bg-teal-50/40 shadow-sm">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-[11px] text-slate-500 uppercase">Custo Total dos Itens</span>
                <div className="text-sm font-semibold text-slate-700 font-mono">
                  {formatCurrency(custoTotal)}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 uppercase">Margem de Lucro</span>
                <div className="text-sm font-bold text-emerald-700 font-mono">
                  {formatPercent(margemPercent)}
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="text-xs text-slate-600 block">Total da Fatura:</span>
              <span className="text-2xl font-extrabold text-teal-900 font-mono">
                {formatCurrency(totalFatura)}
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to="/financeiro/faturas">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Fatura
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
