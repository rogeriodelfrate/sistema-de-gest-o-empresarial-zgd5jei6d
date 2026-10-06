import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProductModel,
  ProductGroupModel,
  CompanySettingsModel,
  ProposalStatus,
  ProposalModel,
  getNextSequence,
  calculateLocacaoPricing,
} from '@/types/erp'
import {
  getNextProposalNumber,
  incrementVersion,
  checkProposalNumberConflict,
} from '@/services/proposalNumberService'
import { SaveVersionConfirmDialog } from '@/components/proposals/SaveVersionConfirmDialog'
import { DuplicateProposalDialog } from '@/components/proposals/DuplicateProposalDialog'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { formatCurrency } from '@/lib/formatters'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Loader2,
  Eye,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Boxes,
  Layers,
  Sparkles,
  CreditCard,
  ShieldCheck,
  FileText,
  Building2,
  Calendar,
  Copy,
  GitBranch,
  AlertCircle,
} from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { ProductCombobox } from '@/components/products/ProductCombobox'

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

const DEFAULT_MEIOS = [
  'Transferência Bancária',
  'Boleto',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Pix',
  'Dinheiro',
  'Link de Pagamento',
]

export default function ProposalForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [productGroups, setProductGroups] = useState<ProductGroupModel[]>([])
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  // Meios disponíveis (configuráveis)
  const [availableMeios, setAvailableMeios] = useState<string[]>(DEFAULT_MEIOS)

  // Form Header State
  const [formData, setFormData] = useState({
    numero: '',
    versao: '1.0',
    cliente: '',
    descricao: '',
    data: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho' as ProposalStatus,
    contato_aos_cuidados: '',
    // Meios de Pagamento (Múltipla seleção)
    meios_pagamento: ['Boleto', 'Transferência Bancária'] as string[],
    // Forma de Pagamento (Única opção)
    forma_pagamento_tipo: '50% Sinal + 50% ao Término',
    // Detalhe da forma (dias de faturamento, parcelas, etc.)
    forma_pagamento_detalhe: '',
    condicoes_garantia_texto: '',
    observacoes_padrao_texto: '',
    prazo_execucao: '',
    ocultar_valores_servicos: false,
    // Se veio de um orçamento legado
    orcamento_origem: '',
  })

  // Snapshot inicial para detectar se houve alteração ao salvar edição
  const [initialSnapshot, setInitialSnapshot] = useState<string>('')
  const [loadedProposal, setLoadedProposal] = useState<ProposalModel | null>(null)
  const [versionConfirmOpen, setVersionConfirmOpen] = useState(false)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [numberConflict, setNumberConflict] = useState(false)

  // Ambientes / Sistemas estruturados (funcionalidade completa de Orçamento)
  const [environments, setEnvironments] = useState<FormEnvironment[]>([
    {
      id: 'env-1',
      nome: 'Geral',
      collapsed: false,
      groups: [],
    },
  ])

  // Carregar dependências
  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, prodRes, grpRes, compRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
          pb.collection('company_settings').getFullList<CompanySettingsModel>({
            filter: 'singleton_key = "only"',
          }),
        ])

        setCustomers(custRes)
        setProducts(prodRes)
        setProductGroups(grpRes)

        if (compRes.length > 0) {
          setCompanySettings(compRes[0])
          if (
            Array.isArray(compRes[0].meios_pagamento_disponiveis) &&
            compRes[0].meios_pagamento_disponiveis.length > 0
          ) {
            setAvailableMeios(compRes[0].meios_pagamento_disponiveis)
          }
        }

        if (id) {
          // Pode ser ID de proposal ou de quote (se migrado)
          try {
            const rec = await pb.collection('proposals').getOne<ProposalModel>(id)
            setLoadedProposal(rec)
            const initialForm = {
              numero: rec.numero,
              versao: rec.versao || '1.0',
              cliente: rec.cliente || '',
              descricao: rec.descricao || '',
              data: rec.data ? rec.data.slice(0, 10) : new Date().toISOString().slice(0, 10),
              validade: rec.validade
                ? rec.validade.slice(0, 10)
                : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              status: rec.status || 'Rascunho',
              contato_aos_cuidados: rec.contato_aos_cuidados || '',
              meios_pagamento:
                Array.isArray(rec.meios_pagamento) && rec.meios_pagamento.length > 0
                  ? rec.meios_pagamento
                  : ['Boleto', 'Transferência Bancária'],
              forma_pagamento_tipo: rec.forma_pagamento_tipo || '50% Sinal + 50% ao Término',
              forma_pagamento_detalhe: rec.forma_pagamento_detalhe || '',
              condicoes_garantia_texto: rec.condicoes_garantia_texto || '',
              observacoes_padrao_texto: rec.observacoes_padrao_texto || '',
              prazo_execucao: rec.prazo_execucao || '',
              ocultar_valores_servicos: rec.ocultar_valores_servicos ?? false,
              orcamento_origem: rec.orcamento_origem || '',
            }
            setFormData(initialForm)

            // Carregar itens do orçamento vinculado se houver
            let loadedEnvs: FormEnvironment[] = []
            if (rec.orcamento_origem) {
              loadedEnvs = await loadQuoteItems(rec.orcamento_origem)
            }
            setInitialSnapshot(JSON.stringify({ form: initialForm, envs: loadedEnvs }))
          } catch (_) {
            // Se não encontrou em proposals, tentar carregar de quotes
            const q = await pb.collection('quotes').getOne(id)
            const fallbackForm = {
              numero: q.numero.replace('ORC-', 'PRP-'),
              versao: (q as any).versao || '1.0',
              cliente: q.cliente || '',
              descricao: q.ambiente || '',
              data: q.data_emissao
                ? q.data_emissao.slice(0, 10)
                : new Date().toISOString().slice(0, 10),
              validade: q.validade
                ? q.validade.slice(0, 10)
                : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              status: 'Rascunho' as ProposalStatus,
              observacoes_padrao_texto: q.observacoes || '',
              prazo_execucao: (q as any).prazo_execucao || '',
              orcamento_origem: q.id,
              meios_pagamento:
                Array.isArray(q.meios_pagamento) && q.meios_pagamento.length > 0
                  ? q.meios_pagamento
                  : ['Boleto', 'Transferência Bancária'],
              forma_pagamento_tipo: q.forma_pagamento_tipo || '50% Sinal + 50% ao Término',
              forma_pagamento_detalhe: q.forma_pagamento_detalhe || '',
              contato_aos_cuidados: q.contato_aos_cuidados || '',
              condicoes_garantia_texto: '',
              ocultar_valores_servicos: (q as any).ocultar_valores_servicos ?? false,
            }
            setFormData(fallbackForm)
            const loadedEnvs = await loadQuoteItems(q.id)
            setInitialSnapshot(JSON.stringify({ form: fallbackForm, envs: loadedEnvs }))
          }
        } else {
          // Sequência automática pelo maior número já usado
          const autoNum = await getNextProposalNumber('PRP')
          setFormData((prev) => ({ ...prev, numero: autoNum, versao: '1.0' }))
        }
      } catch (err) {
        console.error('Erro na inicialização:', err)
      }
    }

    init()
  }, [id])

  // Reconstruir árvore de ambientes e grupos a partir dos itens do orçamento
  const loadQuoteItems = async (quoteId: string): Promise<FormEnvironment[]> => {
    try {
      const items = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteId}"`,
        sort: 'created',
        expand: 'produto',
      })

      if (items.length === 0) return []

      const envMap: Record<string, FormEnvironment> = {}
      items.forEach((it: any) => {
        const envName = it.ambiente || 'Geral'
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
          unidade: it.expand?.produto?.unidade_medida || 'un',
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
        return reconstructed
      }
      return []
    } catch (err) {
      console.error(err)
      return []
    }
  }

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
      unidade: prod.unidade_medida || 'un',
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

  // Live Summary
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

  // Flatten items for preview layout
  const flatItemsForPreview = useMemo(() => {
    const list: any[] = []
    environments.forEach((env) => {
      env.groups.forEach((grp) => {
        grp.items.forEach((it) => {
          const prodObj = products.find((p) => p.id === it.produtoId)
          list.push({
            id: it.id || Math.random().toString(),
            ambiente: env.nome,
            grupo_nome: grp.grupoNome,
            produto: it.produtoId,
            nome_item: it.nome,
            quantidade: it.quantidade,
            preco_unitario: it.preco,
            subtotal: it.subtotal,
            tipo_item: it.tipo,
            expand: {
              produto: prodObj,
            },
          })
        })
      })
    })
    return list
  }, [environments, products])

  // Alternar meio de pagamento
  const toggleMeioPagamento = (meio: string) => {
    setFormData((prev) => {
      const exists = prev.meios_pagamento.includes(meio)
      if (exists) {
        return {
          ...prev,
          meios_pagamento: prev.meios_pagamento.filter((m) => m !== meio),
        }
      } else {
        return {
          ...prev,
          meios_pagamento: [...prev.meios_pagamento, meio],
        }
      }
    })
  }

  // Preencher contato "Aos cuidados de" automaticamente ao selecionar cliente
  const handleClientChange = (clientId: string) => {
    const c = customers.find((cust) => cust.id === clientId)
    setFormData((prev) => ({
      ...prev,
      cliente: clientId,
      contato_aos_cuidados: prev.contato_aos_cuidados || c?.contato_nome || '',
    }))
  }

  // Próxima versão calculada
  const nextCalculatedVersion = useMemo(() => {
    return incrementVersion(formData.versao || '1.0')
  }, [formData.versao])

  // Checagem de alteração em relação ao estado inicial
  const hasChanges = useMemo(() => {
    if (!isEditing || !initialSnapshot) return false
    const current = JSON.stringify({ form: formData, envs: environments })
    return current !== initialSnapshot
  }, [isEditing, initialSnapshot, formData, environments])

  // Checar conflito ao editar o número da proposta manualmente
  const handleProposalNumberChange = async (val: string) => {
    setFormData((prev) => ({ ...prev, numero: val }))
    if (!val.trim()) {
      setNumberConflict(false)
      return
    }
    const conflict = await checkProposalNumberConflict(val, id)
    setNumberConflict(conflict)
  }

  // Ponto de entrada do clique em Salvar:
  // Se for edição e houver alterações, exibe o modal de confirmação de versão
  const initiateSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!formData.cliente) {
      toast({
        title: 'Atenção',
        description: 'Selecione um cliente para a proposta comercial.',
        variant: 'destructive',
      })
      return
    }

    if (numberConflict) {
      toast({
        title: 'Número em conflito',
        description: `O número ${formData.numero} já está em uso por outra proposta.`,
        variant: 'destructive',
      })
      return
    }

    // Regra: "Ao salvar uma alteração, o sistema deve perguntar se o documento será:
    // Salvo ou Mantido e gerada uma nova versão."
    // Apenas quando for edição e houver modificações. Criar proposta nova não pergunta.
    if (isEditing && hasChanges) {
      setVersionConfirmOpen(true)
      return
    }

    // Criação nova ou edição sem alterações: salvar diretamente com versão atual
    await executeSave(formData.versao || '1.0', false)
  }

  // Execução real do salvamento no backend
  const executeSave = async (targetVersion: string, isNewVersion: boolean) => {
    setSaving(true)
    setVersionConfirmOpen(false)
    try {
      // 1. Criar ou atualizar o registro de quotes correspondente (para manter retrocompatibilidade e itens)
      let quoteId = formData.orcamento_origem
      const quotePayload: any = {
        numero: formData.numero,
        versao: targetVersion,
        cliente: formData.cliente,
        ambiente: formData.descricao || 'Geral',
        data_emissao: formData.data,
        validade: formData.validade,
        status: formData.status === 'Aceita' ? 'Aprovado' : 'Rascunho',
        observacoes: formData.observacoes_padrao_texto,
        meios_pagamento: formData.meios_pagamento,
        forma_pagamento_tipo: formData.forma_pagamento_tipo,
        forma_pagamento_detalhe: formData.forma_pagamento_detalhe,
        contato_aos_cuidados: formData.contato_aos_cuidados,
        prazo_execucao: formData.prazo_execucao,
      }

      if (quoteId) {
        try {
          await pb.collection('quotes').update(quoteId, quotePayload)
        } catch (_) {
          const newQ = await pb.collection('quotes').create(quotePayload)
          quoteId = newQ.id
        }
      } else {
        const newQ = await pb.collection('quotes').create(quotePayload)
        quoteId = newQ.id
      }

      // 2. Atualizar itens do quote_items
      const oldItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteId}"`,
      })
      for (const oldIt of oldItems) {
        await pb.collection('quote_items').delete(oldIt.id)
      }

      for (const env of environments) {
        for (const grp of env.groups) {
          for (const it of grp.items) {
            await pb.collection('quote_items').create({
              orcamento: quoteId,
              ambiente: env.nome,
              grupo_nome: grp.grupoNome,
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

      // 3. Montar histórico de versões
      const existingHistory = Array.isArray(loadedProposal?.historico_versoes)
        ? [...loadedProposal.historico_versoes]
        : []

      if (isNewVersion) {
        existingHistory.unshift({
          versao: targetVersion,
          data_alteracao: new Date().toISOString(),
          descricao_resumo: `Versão ${targetVersion} gerada em ${new Date().toLocaleDateString('pt-BR')}`,
          valor: summary.totalGeral,
          numero: formData.numero,
        })
      } else if (existingHistory.length === 0) {
        existingHistory.push({
          versao: targetVersion,
          data_alteracao: new Date().toISOString(),
          descricao_resumo: 'Versão inicial',
          valor: summary.totalGeral,
          numero: formData.numero,
        })
      }

      // 4. Salvar registro na coleção proposals
      const proposalPayload: any = {
        numero: formData.numero,
        versao: targetVersion,
        historico_versoes: existingHistory,
        cliente: formData.cliente,
        descricao: formData.descricao,
        valor: summary.totalGeral,
        data: formData.data,
        validade: formData.validade,
        status: formData.status,
        orcamento_origem: quoteId,
        contato_aos_cuidados: formData.contato_aos_cuidados,
        meios_pagamento: formData.meios_pagamento,
        forma_pagamento_tipo: formData.forma_pagamento_tipo,
        forma_pagamento_detalhe: formData.forma_pagamento_detalhe,
        condicoes_garantia_texto: formData.condicoes_garantia_texto,
        observacoes_padrao_texto: formData.observacoes_padrao_texto,
        prazo_execucao: formData.prazo_execucao,
        ocultar_valores_servicos: formData.ocultar_valores_servicos,
      }

      let savedProposal: ProposalModel

      if (isEditing && id) {
        try {
          savedProposal = await pb
            .collection('proposals')
            .update<ProposalModel>(id, proposalPayload)
        } catch (_) {
          // Se o id pertencia a quote, cria em proposal
          savedProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload)
        }
        if (isNewVersion) {
          toast({
            title: `Nova versão ${targetVersion} gerada!`,
            description: `A proposta ${formData.numero} foi atualizada para a versão ${targetVersion}.`,
          })
        } else {
          toast({ title: 'Proposta comercial atualizada com sucesso!' })
        }
      } else {
        savedProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload)
        toast({ title: 'Proposta comercial salva com sucesso!' })
      }

      // Se o status da proposta salva for 'Aceita', gerar automaticamente o financeiro a receber (Item 2)
      if (formData.status === 'Aceita') {
        try {
          const finResult = await generateReceivablesForProposal(savedProposal, {
            customTotal: summary.totalGeral,
            custoMateriais: summary.totalProdutos,
            valorServicos: summary.totalServicos,
          })

          if (finResult.generated) {
            toast({
              title: 'Financeiro a Receber Gerado!',
              description: finResult.message,
            })
          } else if (finResult.alreadyExisted) {
            toast({
              title: 'Lançamentos já existentes',
              description: finResult.message,
            })
          }
        } catch (finErr: any) {
          console.error('Erro ao gerar financeiro:', finErr)
          toast({
            title: 'Aviso sobre o financeiro',
            description: finErr?.message || 'Não foi possível gerar as parcelas automaticamente.',
            variant: 'destructive',
          })
        }
      }

      navigate('/propostas-contratos')
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao salvar a proposta.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedCustomer = customers.find((c) => c.id === formData.cliente) || null

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/propostas-contratos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <span>
                {isEditing ? `Editar Proposta ${formData.numero}` : 'Nova Proposta Comercial'}
              </span>
              <span className="bg-teal-100 border border-teal-300 text-teal-900 font-mono text-xs px-2 py-0.5 rounded font-bold">
                ver {formData.versao || '1.0'}
              </span>
              <Badge variant="outline" className="text-slate-600 bg-slate-100 text-xs">
                Orçamento Integrado
              </Badge>
            </h2>
            <p className="text-xs text-slate-500">
              Documento único com produtos, serviços, ambientes, meios e formas de pagamento fiéis
              ao modelo impresso.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isEditing && loadedProposal && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDuplicateOpen(true)}
              className="text-xs border-slate-300 bg-white shadow-2xs font-medium text-slate-800"
              title="Duplicar proposta com novo número e opção de alterar cliente"
            >
              <Copy className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Duplicar Documento
            </Button>
          )}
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
            disabled={saving || numberConflict}
            onClick={() => initiateSave()}
            className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-xs"
          >
            {saving ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-1.5 h-3.5 w-3.5" /> Salvar Proposta
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Coluna Principal do Formulário (2 colunas) */}
        <div className="lg:col-span-2 space-y-6">
          {/* BLOCO 1: DADOS DA PROPOSTA & CLIENTE */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-slate-700" />
                1. Identificação da Proposta & Dados do Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Número da Proposta</Label>
                  <span className="text-[10px] text-slate-500 font-mono font-semibold bg-slate-100 px-1.5 py-0.2 rounded">
                    ver {formData.versao || '1.0'}
                  </span>
                </div>
                <Input
                  value={formData.numero}
                  onChange={(e) => handleProposalNumberChange(e.target.value)}
                  className={`h-9 text-xs font-mono font-bold ${
                    numberConflict ? 'border-rose-500 bg-rose-50/50 text-rose-900' : ''
                  }`}
                  placeholder="PRP-001"
                />
                {numberConflict ? (
                  <p className="text-[10px] text-rose-600 flex items-center gap-1 font-medium">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    Número já em uso por outra proposta.
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400">
                    Sequencial automático editável. Próximas continuam após o maior número.
                  </p>
                )}
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Cliente Destinatário *
                </Label>
                <Select value={formData.cliente} onValueChange={handleClientChange}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o cliente..." />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome_razao} {c.documento ? `(${c.documento})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* AOS CUIDADOS DE */}
              <div className="sm:col-span-3 space-y-1.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <Label className="text-xs font-bold text-slate-800">
                  Aos cuidados de (Nome do Contato)
                </Label>
                <Input
                  value={formData.contato_aos_cuidados}
                  onChange={(e) =>
                    setFormData({ ...formData, contato_aos_cuidados: e.target.value })
                  }
                  placeholder="Ex: Eduardo de Vasconcelos Correia Annunciato"
                  className="h-9 text-xs bg-white font-medium"
                />
                <p className="text-[10px] text-slate-500">
                  No documento impresso constará apenas: <strong>Aos cuidados de: [Nome]</strong>.
                </p>
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Assunto / Título da Proposta
                </Label>
                <Input
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  placeholder="Ex: Ampliação do sistema de CFTV (rev6)"
                  className="h-9 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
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

              <div className="space-y-1.5">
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
                    <SelectItem value="Em Andamento">Em Andamento</SelectItem>
                    <SelectItem value="Concluída">Concluída</SelectItem>
                    <SelectItem value="Rejeitada">Rejeitada</SelectItem>
                    <SelectItem value="Contrato Gerado">Contrato Gerado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* BLOCO 2: DESCRIÇÃO DO PROJETO / INFORMAÇÕES BÁSICAS / OBSERVAÇÕES */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-slate-700" />
                2. Descrição do Projeto / Informações Básicas
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Aparece logo abaixo dos dados do cliente no modelo impresso oficial.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Observações / Escopo</Label>
              <Textarea
                value={formData.observacoes_padrao_texto}
                onChange={(e) =>
                  setFormData({ ...formData, observacoes_padrao_texto: e.target.value })
                }
                placeholder="Ex: Câmeras no perímetro e pontos cegos&#10;Atualização de valores&#10;Substituição de DVRs..."
                className="text-xs min-h-[90px] font-mono leading-relaxed"
              />
            </CardContent>
          </Card>

          {/* BLOCO 3: AMBIENTES, SISTEMAS E PRODUTOS/SERVIÇOS (TABELAS DE VALORES) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-slate-800" />
                <h3 className="text-sm font-bold text-slate-900">
                  3. Itens, Serviços & Materiais ({environments.length}{' '}
                  {environments.length === 1 ? 'ambiente' : 'ambientes'})
                </h3>
              </div>
              <Button
                type="button"
                onClick={addEnvironment}
                size="sm"
                variant="outline"
                className="text-xs border-slate-300 text-slate-800 bg-white"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Ambiente/Sistema
              </Button>
            </div>

            {environments.map((env, envIdx) => (
              <Card key={env.id} className="border-slate-300 shadow-sm">
                <div className="bg-slate-100/90 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between rounded-t-lg">
                  <div className="flex items-center gap-2 flex-1 max-w-md">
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
                      placeholder="Nome do Ambiente / Sistema"
                      className="h-8 text-xs font-bold bg-white max-w-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2">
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
                            <div className="px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-white bg-slate-800 rounded-t-lg">
                              <div className="flex items-center gap-2">
                                <Boxes className="h-3.5 w-3.5" />
                                <span>Grupo: {grp.grupoNome}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono">
                                  Subtotal: {formatCurrency(grpSubtotal)}
                                </span>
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

                            <div className="p-3 space-y-2">
                              {grp.items.map((it, itIdx) => (
                                <div
                                  key={itIdx}
                                  className="grid grid-cols-12 gap-2 items-center text-xs bg-slate-50 p-2 rounded border border-slate-100"
                                >
                                  <div className="col-span-12 sm:col-span-5 flex items-center gap-2">
                                    <SafeProductImage
                                      src={it.foto_url}
                                      alt={it.nome}
                                      className="h-7 w-7 rounded border border-slate-200 object-cover shrink-0"
                                      fallbackClassName="h-7 w-7 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"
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
                                      className="h-8 text-xs bg-white text-right font-mono"
                                    />
                                  </div>

                                  <div className="col-span-4 sm:col-span-2 text-right font-mono font-bold text-slate-900">
                                    {formatCurrency(it.subtotal)}
                                  </div>

                                  <div className="col-span-2 sm:col-span-1 text-right">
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

          {/* BLOCO 3.5: PRAZO DE EXECUÇÃO (POSICIONADO IMEDIATAMENTE ACIMA DAS CONDIÇÕES COMERCIAIS) */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-700" />
                4. Prazo de Execução & Cronograma
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Aparece no documento oficial posicionado imediatamente acima das Condições
                Comerciais, acompanhado do texto fixo &quot;Início: A combinar&quot;.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Prazo de Execução (Editável)
                  </Label>
                  <Input
                    value={formData.prazo_execucao}
                    onChange={(e) => setFormData({ ...formData, prazo_execucao: e.target.value })}
                    placeholder="Ex: 30 dias corridos após a aprovação"
                    className="h-9 text-xs font-medium"
                  />
                  <p className="text-[10px] text-slate-500">
                    Se preenchido, renderiza o bloco executivo RD no documento e PDF.
                  </p>
                </div>

                <div className="space-y-1.5 bg-amber-50/70 border border-amber-200 p-3 rounded-md">
                  <Label className="text-xs font-semibold text-amber-950 block">
                    Previsão de Início (Texto Fixo Oficial)
                  </Label>
                  <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
                    Início: A combinar
                  </div>
                  <p className="text-[10px] text-amber-800/80">
                    Este texto é exibido automaticamente ao lado do prazo no documento oficial.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* BLOCO 5: CONDIÇÕES COMERCIAIS (MEIOS E FORMAS DE PAGAMENTO) */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-slate-700" />
                5. Condições Comerciais (Meios e Formas de Pagamento)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Dois espaços distintos: selecione múltiplos meios de pagamento e uma opção de forma
                de pagamento.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-5">
              {/* ESPAÇO 1: MEIOS DE PAGAMENTO (SELEÇÃO MÚLTIPLA) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                    Meios de Pagamento (Seleção Múltipla)
                  </Label>
                  <Link
                    to="/configuracoes"
                    className="text-[11px] text-teal-700 hover:text-teal-900 underline"
                  >
                    Gerenciar meios em Configurações
                  </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 bg-slate-50 rounded-lg border border-slate-200">
                  {availableMeios.map((meio) => {
                    const isChecked = formData.meios_pagamento.includes(meio)
                    return (
                      <label
                        key={meio}
                        className={`flex items-center gap-2 p-2 rounded border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-blue-50 border-blue-300 text-blue-950 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                        }`}
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleMeioPagamento(meio)}
                        />
                        <span className="truncate">{meio}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* ESPAÇO 2: FORMAS DE PAGAMENTO (UMA OPÇÃO) */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <Label className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                  Formas de Pagamento (Uma Opção)
                </Label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-slate-700">Opção Selecionada</Label>
                    <Select
                      value={formData.forma_pagamento_tipo}
                      onValueChange={(val) =>
                        setFormData({
                          ...formData,
                          forma_pagamento_tipo: val,
                          forma_pagamento_detalhe: '',
                        })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="À Vista">À Vista</SelectItem>
                        <SelectItem value="Faturado _____ dias">Faturado _____ dias</SelectItem>
                        <SelectItem value="Parcelas _____">
                          Parcelas _____ (2x, 3x, 4x, 5x - cada 30 dias)
                        </SelectItem>
                        <SelectItem value="50% Sinal + 50% ao Término">
                          50% Sinal + 50% ao Término
                        </SelectItem>
                        <SelectItem value="Sinal (30% a 50%) + Parcelas (2 a 5)">
                          Sinal (30% a 50%) + Parcelas (2 a 5)
                        </SelectItem>
                        <SelectItem value="Locação (12, 24, 36, 48, 60 meses)">
                          Locação ______ meses (CFTV)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Campos Dinâmicos da Forma de Pagamento */}
                  <div className="space-y-1.5">
                    {formData.forma_pagamento_tipo === 'Faturado _____ dias' && (
                      <>
                        <Label className="text-xs font-medium text-slate-700">
                          Prazo de Faturamento (dias)
                        </Label>
                        <Input
                          type="number"
                          value={formData.forma_pagamento_detalhe}
                          onChange={(e) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: e.target.value })
                          }
                          placeholder="Ex: 30 (dias)"
                          className="h-9 text-xs"
                        />
                      </>
                    )}

                    {formData.forma_pagamento_tipo === 'Parcelas _____' && (
                      <>
                        <Label className="text-xs font-medium text-slate-700">
                          Quantidade de Parcelas
                        </Label>
                        <Select
                          value={formData.forma_pagamento_detalhe || '3x'}
                          onValueChange={(val) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: val })
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="2x">2x (a cada 30 dias)</SelectItem>
                            <SelectItem value="3x">3x (a cada 30 dias)</SelectItem>
                            <SelectItem value="4x">4x (a cada 30 dias)</SelectItem>
                            <SelectItem value="5x">5x (a cada 30 dias)</SelectItem>
                          </SelectContent>
                        </Select>
                      </>
                    )}

                    {formData.forma_pagamento_tipo === 'Sinal (30% a 50%) + Parcelas (2 a 5)' && (
                      <div className="space-y-2">
                        <Label className="text-xs font-medium text-slate-700">
                          Configuração de Sinal e Parcelas
                        </Label>
                        <Input
                          value={formData.forma_pagamento_detalhe}
                          onChange={(e) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: e.target.value })
                          }
                          placeholder="Ex: Sinal de 40% e o valor restante em 3 parcelas"
                          className="h-9 text-xs"
                        />
                      </div>
                    )}

                    {formData.forma_pagamento_tipo.startsWith('Locação') && (
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-slate-700">
                          Prazo de Locação (Meses)
                        </Label>
                        <Select
                          value={formData.forma_pagamento_detalhe || '36'}
                          onValueChange={(val) =>
                            setFormData({ ...formData, forma_pagamento_detalhe: val })
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="12">12 meses</SelectItem>
                            <SelectItem value="24">24 meses</SelectItem>
                            <SelectItem value="36">36 meses</SelectItem>
                            <SelectItem value="48">48 meses</SelectItem>
                            <SelectItem value="60">60 meses</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === '50% Sinal + 50% ao Término' && (
                      <div className="pt-5 text-xs text-slate-500 italic">
                        50% de entrada no aceite e 50% na conclusão da obra.
                      </div>
                    )}

                    {formData.forma_pagamento_tipo === 'À Vista' && (
                      <div className="pt-5 text-xs text-slate-500 italic">
                        Pagamento à vista na entrega do serviço.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* BLOCO 6: GARANTIA */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-slate-700" />
                6. Condições de Garantia
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              <Input
                value={formData.condicoes_garantia_texto}
                onChange={(e) =>
                  setFormData({ ...formData, condicoes_garantia_texto: e.target.value })
                }
                placeholder="Deixe em branco para usar o padrão oficial (12 meses para equipamentos e 90 dias serviços)"
                className="h-9 text-xs"
              />
            </CardContent>
          </Card>
        </div>

        {/* Coluna Lateral: Resumo de Valores e Ações (1 coluna) */}
        <div className="space-y-6 sticky top-20">
          <Card className="border-slate-300 shadow-md bg-white">
            <CardHeader className="bg-slate-100 border-b border-slate-200 pb-3">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Resumo da Proposta
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Serviços / Mão de Obra:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalServicos)}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>Produtos & Materiais:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {formatCurrency(summary.totalProdutos)}
                </span>
              </div>

              {summary.totalDescontos > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Descontos:</span>
                  <span className="font-semibold text-rose-600 font-mono">
                    - {formatCurrency(summary.totalDescontos)}
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Total:</span>
                <span className="text-xl font-black text-slate-900 font-mono">
                  {formatCurrency(summary.totalGeral)}
                </span>
              </div>

              {/* Opção do Item 3: Ocultar valores individuais dos serviços no documento impresso/PDF */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5 bg-slate-50 p-2.5 rounded-md border">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="toggle-hide-service-values"
                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Ocultar valores dos serviços no documento
                  </Label>
                  <Switch
                    id="toggle-hide-service-values"
                    checked={formData.ocultar_valores_servicos}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, ocultar_valores_servicos: checked }))
                    }
                  />
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  Exibe apenas quantidades no documento/impressão, mantendo somente o valor total
                  final dos serviços. Todos os valores continuam visíveis na tela de edição.
                </p>
              </div>

              <div className="pt-4 space-y-2">
                <Button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  variant="outline"
                  className="w-full text-xs h-9 border-slate-300 bg-white"
                >
                  <Eye className="mr-2 h-3.5 w-3.5" /> Ver Documento / Imprimir
                </Button>
                <Button
                  type="button"
                  disabled={saving || numberConflict}
                  onClick={() => initiateSave()}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs h-10 shadow"
                >
                  <Save className="mr-2 h-4 w-4" /> Salvar Proposta Comercial
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Confirmação de Versão ao Salvar Alteração */}
      <SaveVersionConfirmDialog
        open={versionConfirmOpen}
        onOpenChange={setVersionConfirmOpen}
        currentVersion={formData.versao || '1.0'}
        nextVersion={nextCalculatedVersion}
        proposalNumber={formData.numero}
        saving={saving}
        onSaveKeepVersion={() => executeSave(formData.versao || '1.0', false)}
        onSaveNewVersion={() => executeSave(nextCalculatedVersion, true)}
      />

      {/* Modal de Duplicação a partir do Formulário */}
      {loadedProposal && (
        <DuplicateProposalDialog
          open={duplicateOpen}
          onOpenChange={setDuplicateOpen}
          proposal={loadedProposal}
          customers={customers}
          onSuccess={(duplicated) => {
            navigate(`/propostas-contratos/${duplicated.id}/editar`)
          }}
        />
      )}

      {/* Modal de Prévia / Impressão */}
      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        type="proposta"
        documentNumber={formData.numero}
        title={formData.descricao || 'Proposta Comercial'}
        client={selectedCustomer}
        items={flatItemsForPreview}
        proposal={
          {
            ...formData,
            valor: summary.totalGeral,
          } as any
        }
        customPayment=""
        customWarranty={formData.condicoes_garantia_texto}
        customNotes={formData.observacoes_padrao_texto}
        selectedMeiosPagamento={formData.meios_pagamento}
        formaPagamentoTipo={formData.forma_pagamento_tipo}
        formaPagamentoDetalhe={formData.forma_pagamento_detalhe}
        contatoAosCuidados={formData.contato_aos_cuidados}
        prazoExecucao={formData.prazo_execucao}
        ocultarValoresServicos={formData.ocultar_valores_servicos}
      />
    </div>
  )
}
