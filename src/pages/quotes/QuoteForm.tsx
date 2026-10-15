import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProductModel,
  ProductGroupModel,
  ClientAddressModel,
  getNextSequence,
} from '@/types/erp'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import { formatCurrency } from '@/lib/formatters'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Send,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Boxes,
  Loader2,
  Mail,
  Layers,
  Sparkles,
  Eye,
} from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { ProductCombobox } from '@/components/products/ProductCombobox'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'

interface FormItem {
  id?: string
  produtoId: string
  nome: string
  quantidade: number
  unidade: string
  preco: number
  desconto: number
  subtotal: number
  tipo: 'produto' | 'servico'
  foto_url?: string
}

interface FormGroup {
  grupoId: string
  grupoNome: string
  grupoCor: string
  items: FormItem[]
}

interface FormEnvironment {
  id: string
  nome: string
  collapsed: boolean
  groups: FormGroup[]
}

export default function QuoteForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [productGroups, setProductGroups] = useState<ProductGroupModel[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  // Header State
  const [clienteId, setClienteId] = useState('')
  const [enderecoExecucao, setEnderecoExecucao] = useState('')
  const [selectedEnderecoExecucaoObj, setSelectedEnderecoExecucaoObj] =
    useState<ClientAddressModel | null>(null)
  const [numero, setNumero] = useState('')
  const [ambienteGeral, setAmbienteGeral] = useState('')
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [validade, setValidade] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  )
  const [status, setStatus] = useState<
    'Rascunho' | 'Enviado' | 'Aprovado' | 'Recusado' | 'Convertido' | 'Expirado'
  >('Rascunho')
  const [observacoes, setObservacoes] = useState('')

  // Structured Environments / Systems
  const [environments, setEnvironments] = useState<FormEnvironment[]>([
    {
      id: 'env-1',
      nome: 'Ambiente Principal',
      collapsed: false,
      groups: [],
    },
  ])

  // Load Initial Options
  useEffect(() => {
    const loadDependencies = async () => {
      try {
        const [custRes, prodRes, grpRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
        ])
        setCustomers(custRes)
        setProducts(prodRes)
        setProductGroups(grpRes)

        if (!id) {
          const autoNum = await getNextSequence('quotes', 'ORC')
          setNumero(autoNum)
        }
      } catch (err) {
        console.error(err)
      }
    }
    loadDependencies()
  }, [id])

  // Load Existing Quote if editing
  useEffect(() => {
    if (!id) return
    const loadQuote = async () => {
      setLoading(true)
      try {
        const q = await pb.collection('quotes').getOne(id, { expand: 'cliente' })
        setNumero(q.numero)
        setClienteId(q.cliente)
        const loadedEnderecoId = (q as any).endereco_execucao || ''
        setEnderecoExecucao(loadedEnderecoId)
        if (loadedEnderecoId) {
          try {
            const addr = await pb
              .collection('client_addresses')
              .getOne<ClientAddressModel>(loadedEnderecoId)
            setSelectedEnderecoExecucaoObj(addr)
          } catch {
            /* intentionally ignored */
          }
        }
        setAmbienteGeral(q.ambiente || '')
        setDataEmissao(q.data_emissao ? q.data_emissao.slice(0, 10) : '')
        setValidade(q.validade ? q.validade.slice(0, 10) : '')
        setStatus(q.status || 'Rascunho')
        setObservacoes(q.observacoes || '')

        // Carregar itens do orçamento
        const items = await pb.collection('quote_items').getFullList({
          filter: `orcamento = "${id}"`,
          sort: 'created',
          expand: 'produto',
        })

        // Reconstruir árvore de ambientes e grupos
        const envMap: Record<string, FormEnvironment> = {}

        items.forEach((it: any) => {
          const envName = it.ambiente || 'Ambiente Principal'
          if (!envMap[envName]) {
            envMap[envName] = {
              id: 'env-' + Math.random().toString(36).substr(2, 9),
              nome: envName,
              collapsed: false,
              groups: [],
            }
          }

          const grpName = it.grupo_nome || 'Geral'
          let g = envMap[envName].groups.find((grp) => grp.grupoNome === grpName)
          if (!g) {
            g = {
              grupoId: it.expand?.produto?.grupo || '',
              grupoNome: grpName,
              grupoCor: '#0F766E',
              items: [],
            }
            envMap[envName].groups.push(g)
          }

          g.items.push({
            id: it.id,
            produtoId: it.produto || '',
            nome: it.nome_item || '',
            quantidade: it.quantidade || 1,
            unidade: it.expand?.produto?.unidade_medida || 'UN',
            preco: it.preco_unitario || 0,
            desconto: it.desconto_percentual || 0,
            subtotal: it.subtotal || 0,
            tipo: it.tipo_item || 'produto',
            foto_url: it.expand?.produto?.foto_url || '',
          })
        })

        const reconstructed = Object.values(envMap)
        if (reconstructed.length > 0) {
          setEnvironments(reconstructed)
        }
      } catch (err) {
        console.error(err)
        toast({ title: 'Erro ao carregar orçamento', variant: 'destructive' })
      } finally {
        setLoading(false)
      }
    }
    loadQuote()
  }, [id])

  // Carregar objeto do endereço caso mude externamente ou via selector
  useEffect(() => {
    if (!enderecoExecucao) {
      setSelectedEnderecoExecucaoObj(null)
      return
    }
    if (selectedEnderecoExecucaoObj?.id === enderecoExecucao) {
      return
    }

    let isMounted = true
    pb.collection('client_addresses')
      .getOne<ClientAddressModel>(enderecoExecucao)
      .then((addr) => {
        if (isMounted) setSelectedEnderecoExecucaoObj(addr)
      })
      .catch(() => {
        /* ignore */
      })

    return () => {
      isMounted = false
    }
  }, [enderecoExecucao, selectedEnderecoExecucaoObj?.id])

  // Achatamento de itens para alimentar a prévia do documento
  const previewItems = useMemo(() => {
    const list: any[] = []
    environments.forEach((env) => {
      env.groups.forEach((grp) => {
        grp.items.forEach((it) => {
          list.push({
            id: it.id || it.produtoId || Math.random().toString(),
            nome_item: it.nome,
            ambiente: env.nome,
            grupo_nome: grp.grupoNome,
            quantidade: it.quantidade,
            preco_unitario: it.preco,
            desconto_percentual: it.desconto,
            subtotal: it.subtotal,
            tipo_item: it.tipo,
            expand: {
              produto: {
                foto_url: it.foto_url,
                unidade_medida: it.unidade,
              },
            },
          })
        })
      })
    })
    return list
  }, [environments])

  // Environment operations
  const addEnvironment = () => {
    setEnvironments((prev) => [
      ...prev,
      {
        id: 'env-' + Date.now(),
        nome: `Ambiente ${prev.length + 1}`,
        collapsed: false,
        groups: [],
      },
    ])
  }

  const removeEnvironment = (envIndex: number) => {
    setEnvironments((prev) => prev.filter((_, i) => i !== envIndex))
  }

  const toggleCollapse = (envIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => (i === envIndex ? { ...e, collapsed: !e.collapsed } : e)),
    )
  }

  const updateEnvironmentName = (envIndex: number, newName: string) => {
    setEnvironments((prev) => prev.map((e, i) => (i === envIndex ? { ...e, nome: newName } : e)))
  }

  // Group operations within Environment
  const addGroupToEnv = (envIndex: number, grupoId: string) => {
    const grpObj = productGroups.find((g) => g.id === grupoId)
    const grpNome = grpObj ? grpObj.nome : 'Grupo de Produtos'
    const grpCor = grpObj ? grpObj.cor || '#0F766E' : '#0F766E'

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: [
            ...e.groups,
            {
              grupoId,
              grupoNome: grpNome,
              grupoCor: grpCor,
              items: [],
            },
          ],
        }
      }),
    )
  }

  const removeGroupFromEnv = (envIndex: number, grpIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: e.groups.filter((_, gIdx) => gIdx !== grpIndex),
        }
      }),
    )
  }

  // Item operations within Group
  const addItemToGroup = (envIndex: number, grpIndex: number, produtoId: string) => {
    const prod = products.find((p) => p.id === produtoId)
    if (!prod) return

    const newItem: FormItem = {
      produtoId: prod.id,
      nome: prod.nome,
      quantidade: 1,
      unidade: prod.unidade_medida || 'UN',
      preco: prod.preco_venda || 0,
      desconto: 0,
      subtotal: prod.preco_venda || 0,
      tipo: prod.tipo === 'Produto' ? 'produto' : 'servico',
      foto_url: prod.foto_url || '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: e.groups.map((g, gIdx) => {
            if (gIdx !== grpIndex) return g
            return {
              ...g,
              items: [...g.items, newItem],
            }
          }),
        }
      }),
    )
  }

  // Inserção de item manual/avulso dentro do grupo
  const addManualItemToGroup = (envIndex: number, grpIndex: number) => {
    const manualItem: FormItem = {
      produtoId: '',
      nome: 'Item Avulso / Manual',
      quantidade: 1,
      unidade: 'UN',
      preco: 0,
      desconto: 0,
      subtotal: 0,
      tipo: 'produto',
      foto_url: '',
    }

    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: e.groups.map((g, gIdx) => {
            if (gIdx !== grpIndex) return g
            return {
              ...g,
              items: [...g.items, manualItem],
            }
          }),
        }
      }),
    )
  }

  const updateItem = (
    envIndex: number,
    grpIndex: number,
    itemIndex: number,
    fields: Partial<FormItem>,
  ) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: e.groups.map((g, gIdx) => {
            if (gIdx !== grpIndex) return g
            return {
              ...g,
              items: g.items.map((it, itIdx) => {
                if (itIdx !== itemIndex) return it
                const updated = { ...it, ...fields }
                const bruto = updated.quantidade * updated.preco
                const desc = (bruto * (updated.desconto || 0)) / 100
                updated.subtotal = bruto - desc
                return updated
              }),
            }
          }),
        }
      }),
    )
  }

  const removeItem = (envIndex: number, grpIndex: number, itemIndex: number) => {
    setEnvironments((prev) =>
      prev.map((e, i) => {
        if (i !== envIndex) return e
        return {
          ...e,
          groups: e.groups.map((g, gIdx) => {
            if (gIdx !== grpIndex) return g
            return {
              ...g,
              items: g.items.filter((_, itIdx) => itIdx !== itemIndex),
            }
          }),
        }
      }),
    )
  }

  // Live Summary Computations
  const summary = useMemo(() => {
    let totalProdutos = 0
    let totalServicos = 0
    let totalDescontos = 0

    environments.forEach((env) => {
      env.groups.forEach((grp) => {
        grp.items.forEach((it) => {
          const bruto = it.quantidade * it.preco
          const desc = (bruto * (it.desconto || 0)) / 100
          totalDescontos += desc

          if (it.tipo === 'produto') {
            totalProdutos += bruto
          } else {
            totalServicos += bruto
          }
        })
      })
    })

    const totalGeral = totalProdutos + totalServicos - totalDescontos

    return { totalProdutos, totalServicos, totalDescontos, totalGeral }
  }, [environments])

  // Save Logic
  const handleSave = async (novoStatus?: 'Rascunho' | 'Enviado') => {
    if (!clienteId) {
      toast({
        title: 'Atenção',
        description: 'Selecione um cliente para o orçamento.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const targetStatus = novoStatus || status

      const quoteData = {
        numero,
        cliente: clienteId,
        endereco_execucao: enderecoExecucao || null,
        ambiente: ambienteGeral || (environments[0] ? environments[0].nome : 'Ambiente'),
        data_emissao: dataEmissao,
        validade,
        status: targetStatus,
        observacoes,
      }

      let quoteRecordId = id

      if (isEditing && id) {
        await pb.collection('quotes').update(id, quoteData)
      } else {
        const created = await pb.collection('quotes').create(quoteData)
        quoteRecordId = created.id
      }

      // Deletar itens antigos se for edição
      if (isEditing && id) {
        const oldItems = await pb.collection('quote_items').getFullList({
          filter: `orcamento = "${id}"`,
        })
        for (const it of oldItems) {
          await pb.collection('quote_items').delete(it.id)
        }
      }

      // Gravar todos os itens dos ambientes
      for (const env of environments) {
        for (const grp of env.groups) {
          for (const it of grp.items) {
            await pb.collection('quote_items').create({
              orcamento: quoteRecordId,
              ambiente: env.nome,
              grupo_nome: grp.grupoNome,
              sistema_id: (it as any).sistema_id || null,
              sistema_nome: (it as any).sistema_nome || grp.grupoNome || '',
              produto: it.produtoId || null,
              nome_item: it.nome,
              quantidade: it.quantidade,
              preco_unitario: it.preco,
              desconto_percentual: it.desconto,
              subtotal: it.subtotal,
              tipo_item: it.tipo,
            })
          }
        }
      }

      toast({
        title: 'Orçamento salvo!',
        description: `Orçamento ${numero} gravado com sucesso.`,
      })
      navigate('/orcamentos')
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao salvar itens do orçamento.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedCustomer = customers.find((c) => c.id === clienteId)

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/orcamentos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {isEditing ? `Editar Orçamento ${numero}` : 'Novo Orçamento por Ambiente'}
            </h2>
            <p className="text-xs text-slate-500">
              Adicione múltiplos ambientes e sistemas associando produtos aos grupos cadastrados.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
            className="text-xs border-slate-300 bg-white shadow-2xs font-medium text-slate-800"
          >
            <Eye className="mr-1.5 h-3.5 w-3.5 text-slate-700" /> Prévia / Imprimir PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => handleSave('Rascunho')}
            className="text-xs border-slate-300"
          >
            <Save className="mr-1.5 h-3.5 w-3.5" /> Salvar Rascunho
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => setEmailModalOpen(true)}
            className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
          >
            <Send className="mr-1.5 h-3.5 w-3.5" /> Enviar Proposta
          </Button>
        </div>{' '}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Form & Environment Blocks (2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Header Dados Gerais */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                1. Dados do Cliente e Identificação
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
                <CustomerCombobox
                  customers={customers}
                  value={clienteId}
                  onChange={(val) => {
                    setClienteId(val)
                    setEnderecoExecucao('')
                    setSelectedEnderecoExecucaoObj(null)
                  }}
                  placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                  required
                />
                {selectedCustomer && (
                  <span className="text-[11px] text-teal-700 block">
                    {selectedCustomer.cidade
                      ? `${selectedCustomer.cidade} - ${selectedCustomer.uf}`
                      : ''}{' '}
                    {selectedCustomer.email ? `| ${selectedCustomer.email}` : ''}
                  </span>
                )}
              </div>

              {/* SELETOR DE UNIDADE/ENDEREÇO DO CLIENTE */}
              <div className="sm:col-span-3">
                <ClientAddressSelector
                  clienteId={clienteId}
                  value={enderecoExecucao}
                  onChange={(addressId, addrObj) => {
                    setEnderecoExecucao(addressId)
                    setSelectedEnderecoExecucaoObj(addrObj || null)
                  }}
                  helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Número Orçamento</Label>
                <Input
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  className="h-9 text-xs font-mono font-semibold"
                />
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
                <Label className="text-xs font-semibold text-slate-700">Validade da Proposta</Label>
                <Input
                  type="date"
                  value={validade}
                  onChange={(e) => setValidade(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Rascunho">Rascunho</SelectItem>
                    <SelectItem value="Enviado">Enviado</SelectItem>
                    <SelectItem value="Aprovado">Aprovado</SelectItem>
                    <SelectItem value="Recusado">Recusado</SelectItem>
                    <SelectItem value="Convertido">Convertido</SelectItem>
                    <SelectItem value="Expirado">Expirado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Ambiente Geral / Descritivo Curto
                </Label>
                <Input
                  value={ambienteGeral}
                  onChange={(e) => setAmbienteGeral(e.target.value)}
                  placeholder="Ex: Reforma do Prédio Administrativo & Climatização Geral"
                  className="h-9 text-xs"
                />
              </div>
            </CardContent>
          </Card>

          {/* AMBIENTES & SISTEMAS (Container repetível) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Ambientes & Sistemas ({environments.length})
                </h3>
              </div>
              <Button
                type="button"
                onClick={addEnvironment}
                size="sm"
                variant="outline"
                className="text-xs border-teal-300 text-teal-800 hover:bg-teal-50"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Ambiente/Sistema
              </Button>
            </div>

            {environments.map((env, envIdx) => (
              <Card key={env.id} className="border-slate-300 shadow-sm">
                {/* Environment Block Header */}
                <div className="bg-slate-100/90 px-4 py-3 border-b border-slate-200 flex items-center justify-between rounded-t-lg">
                  <div className="flex items-center gap-3 flex-1 max-w-md">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(envIdx)}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      {env.collapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </button>
                    <Input
                      value={env.nome}
                      onChange={(e) => updateEnvironmentName(envIdx, e.target.value)}
                      placeholder="Nome do Ambiente (ex: Sala de Máquinas)"
                      className="h-8 text-xs font-bold bg-white max-w-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Add Group selector */}
                    <Select onValueChange={(val) => addGroupToEnv(envIdx, val)}>
                      <SelectTrigger className="h-8 text-xs w-48 bg-white border-slate-300">
                        <SelectValue placeholder="+ Adicionar Grupo..." />
                      </SelectTrigger>
                      <SelectContent>
                        {productGroups.map((g) => (
                          <SelectItem key={g.id} value={g.id}>
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full inline-block"
                                style={{ backgroundColor: g.cor || '#0F766E' }}
                              />
                              <span>{g.nome}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {environments.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeEnvironment(envIdx)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Environment Content (if not collapsed) */}
                {!env.collapsed && (
                  <CardContent className="p-4 space-y-4">
                    {env.groups.length === 0 ? (
                      <div className="py-6 text-center border-2 border-dashed border-slate-200 rounded-lg text-slate-400 text-xs">
                        Nenhum grupo incluído neste ambiente ainda. Clique em "+ Adicionar Grupo..."
                        acima.
                      </div>
                    ) : (
                      env.groups.map((grp, grpIdx) => {
                        const grpSubtotal = grp.items.reduce((acc, it) => acc + it.subtotal, 0)
                        const prodsInGroup = products.filter(
                          (p) =>
                            !grp.grupoId ||
                            p.grupo === grp.grupoId ||
                            (Array.isArray(p.grupos_secundarios) &&
                              p.grupos_secundarios.includes(grp.grupoId)) ||
                            p.tipo === 'Serviço',
                        )

                        return (
                          <div key={grpIdx} className="border rounded-lg border-slate-200 bg-white">
                            {/* Group Header */}
                            <div
                              className="px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-white rounded-t-lg"
                              style={{ backgroundColor: grp.grupoCor || '#0F766E' }}
                            >
                              <div className="flex items-center gap-2">
                                <Boxes className="h-3.5 w-3.5" />
                                <span>Grupo: {grp.grupoNome}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span>Subtotal: {formatCurrency(grpSubtotal)}</span>
                                <button
                                  type="button"
                                  onClick={() => removeGroupFromEnv(envIdx, grpIdx)}
                                  className="text-white/80 hover:text-white"
                                  title="Remover Grupo"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Items Table */}
                            <div className="p-3 space-y-3">
                              {grp.items.map((it, itIdx) => (
                                <div
                                  key={itIdx}
                                  className="grid grid-cols-12 gap-2 items-center text-xs bg-slate-50/70 p-2 rounded border border-slate-100"
                                >
                                  <div className="col-span-12 sm:col-span-4 flex items-center gap-2">
                                    <SafeProductImage
                                      src={it.foto_url}
                                      alt={it.nome}
                                      className="h-8 w-8 rounded border border-slate-200 object-cover shrink-0"
                                      fallbackClassName="h-8 w-8 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"
                                      iconSize="sm"
                                    />
                                    <Input
                                      value={it.nome}
                                      onChange={(e) =>
                                        updateItem(envIdx, grpIdx, itIdx, { nome: e.target.value })
                                      }
                                      placeholder="Descrição do item..."
                                      className="h-8 text-xs bg-white font-medium flex-1"
                                    />
                                  </div>
                                  <div className="col-span-3 sm:col-span-2">
                                    <Input
                                      type="number"
                                      min="0.1"
                                      step="any"
                                      value={it.quantidade}
                                      onChange={(e) =>
                                        updateItem(envIdx, grpIdx, itIdx, {
                                          quantidade: parseFloat(e.target.value) || 0,
                                        })
                                      }
                                      placeholder="Qtd"
                                      className="h-8 text-xs bg-white text-center"
                                    />
                                  </div>
                                  <div className="col-span-3 sm:col-span-2">
                                    <Input
                                      type="number"
                                      step="0.01"
                                      value={it.preco}
                                      onChange={(e) =>
                                        updateItem(envIdx, grpIdx, itIdx, {
                                          preco: parseFloat(e.target.value) || 0,
                                        })
                                      }
                                      placeholder="Preço R$"
                                      className="h-8 text-xs bg-white text-right"
                                    />
                                  </div>
                                  <div className="col-span-3 sm:col-span-1">
                                    <Input
                                      type="number"
                                      min="0"
                                      max="100"
                                      value={it.desconto}
                                      onChange={(e) =>
                                        updateItem(envIdx, grpIdx, itIdx, {
                                          desconto: parseFloat(e.target.value) || 0,
                                        })
                                      }
                                      placeholder="Desc %"
                                      className="h-8 text-xs bg-white text-center"
                                      title="Desconto percentual"
                                    />
                                  </div>
                                  <div className="col-span-2 sm:col-span-2 text-right font-bold text-slate-800">
                                    {formatCurrency(it.subtotal)}
                                  </div>
                                  <div className="col-span-1 text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => removeItem(envIdx, grpIdx, itIdx)}
                                      className="h-7 w-7 text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                </div>
                              ))}

                              {/* Add Product to this Group Dropdown */}
                              <div className="flex items-center gap-2 pt-1">
                                <ProductCombobox
                                  products={prodsInGroup}
                                  allProducts={products}
                                  onSelectProduct={(pId) => addItemToGroup(envIdx, grpIdx, pId)}
                                  placeholder="+ Incluir item deste grupo ou serviço..."
                                  className="max-w-md"
                                  extraAction={{
                                    label: '+ Inserir Item Avulso / Manual...',
                                    onSelect: () => addManualItemToGroup(envIdx, grpIdx),
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </CardContent>
                )}
              </Card>
            ))}
          </div>

          {/* Observações */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                Condições Comerciais & Observações
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <Textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Condições de pagamento (ex: 50% entrada + 50% entrega), prazo de execução, garantia dos equipamentos..."
                className="text-xs min-h-[90px]"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Resumo Financeiro ao Vivo (1 col) */}
        <div className="space-y-6 sticky top-20">
          <Card className="border-teal-200 shadow-md bg-white">
            <CardHeader className="bg-teal-50/70 border-b border-teal-100 pb-3">
              <CardTitle className="text-sm font-bold text-teal-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Resumo do Orçamento
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Produtos Físicos:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalProdutos)}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>Serviços & Instalações:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalServicos)}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>Descontos Concedidos:</span>
                <span className="font-semibold text-rose-600 font-mono">
                  - {formatCurrency(summary.totalDescontos)}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Total Geral:</span>
                <span className="text-xl font-extrabold text-teal-700 font-mono">
                  {formatCurrency(summary.totalGeral)}
                </span>
              </div>

              <div className="pt-4 space-y-2">
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => setEmailModalOpen(true)}
                  className="w-full bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs h-10 shadow"
                >
                  <Send className="mr-2 h-4 w-4" /> Enviar Proposta ao Cliente
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => handleSave('Rascunho')}
                  className="w-full text-xs h-9 border-slate-300"
                >
                  <Save className="mr-2 h-3.5 w-3.5" /> Salvar como Rascunho
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Prévia / Impressão */}
      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        type="orcamento"
        documentNumber={numero}
        title={ambienteGeral || (environments[0] ? environments[0].nome : 'Orçamento Comercial')}
        client={selectedCustomer || null}
        items={previewItems}
        quote={
          {
            id: id || 'temp-quote',
            numero,
            cliente: clienteId,
            ambiente: ambienteGeral,
            data_emissao: dataEmissao,
            validade,
            status,
            observacoes,
            endereco_execucao: enderecoExecucao || null,
            expand: {
              cliente: selectedCustomer || undefined,
              endereco_execucao: selectedEnderecoExecucaoObj || undefined,
            },
          } as any
        }
        enderecoExecucao={selectedEnderecoExecucaoObj}
      />

      {/* Email Preview Modal */}
      <Dialog open={emailModalOpen} onOpenChange={setEmailModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-teal-700" />
              Enviar Orçamento por E-mail
            </DialogTitle>
            <DialogDescription>
              Confira a mensagem antes de disparar para o cliente. O status passará para "Enviado".
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div>
                <strong>Para:</strong> {selectedCustomer?.email || 'email@cliente.com.br'}
              </div>
              <div>
                <strong>Assunto:</strong> Orçamento Comercial {numero} - SGE Gestão Empresarial
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded border border-slate-200 space-y-2 font-mono text-[11px]">
              <p>Prezado(a) {selectedCustomer?.nome_razao || 'Cliente'},</p>
              <p>
                Apresentamos nossa proposta técnica e comercial referente a:{' '}
                <strong>{ambienteGeral || 'Serviços e Equipamentos'}</strong>.
              </p>
              <p>
                <strong>Valor Total:</strong> {formatCurrency(summary.totalGeral)}
                <br />
                <strong>Validade:</strong> {validade}
              </p>
              <p>Estamos à disposição para esclarecimentos técnicos e aprovação.</p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEmailModalOpen(false)}>
              Voltar
            </Button>
            <Button
              disabled={saving}
              onClick={() => {
                setEmailModalOpen(false)
                handleSave('Enviado')
              }}
              className="bg-teal-700 hover:bg-teal-800 text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar e Enviar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
